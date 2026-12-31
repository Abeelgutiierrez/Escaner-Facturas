import fs from "node:fs";
import path from "node:path";
import { afterAll, describe, expect, test } from "vitest";
import { createCanvas, loadImage } from "@napi-rs/canvas";
import {
  importes,
  leerFecha,
  leerTexto,
  type Trozo,
} from "@/domain/texto-factura";
import { aCentimos } from "@/domain/dinero";
import { apagarOcr, leerLocal } from "@/server/lector-local";
import { tipoReal } from "@/server/facturas";
import type { Respuesta } from "@/server/lector";

const YO = { nombre: "Marina Soler Vidal", nif: "12345678Z" };
type Ejemplo = { archivo: string; datos: Respuesta };
const EJEMPLOS: Ejemplo[] = JSON.parse(
  fs.readFileSync("ejemplos/datos.json", "utf8"),
);
afterAll(apagarOcr);
const sinTildes = (o: object, quitar: boolean) =>
  JSON.parse(
    quitar
      ? JSON.stringify(o)
          .normalize("NFD")
          .replace(/[\u0300-\u036f]/g, "")
      : JSON.stringify(o),
  );

describe("lectura gratuita", () => {
  // Cada factura de ejemplo se lee de verdad, sin IA, y se compara con lo que pone.
  test.concurrent.each(EJEMPLOS)("$archivo", { timeout: 60_000 }, async (e) => {
    const contenido = fs.readFileSync(path.join("ejemplos", e.archivo));
    const { texto, otra_moneda, ...r } = await leerLocal(
      contenido,
      tipoReal(contenido)!,
      YO,
    );
    expect(texto).toBeTruthy();
    expect(otra_moneda).toBe(false);
    const d = e.datos;
    // En una foto se puede escapar una tilde o una cedilla.
    const foto = e.archivo.endsWith(".jpg");
    expect(sinTildes({ ...r, dudas: [] }, foto)).toEqual(
      sinTildes(
        {
          ...d,
          retencion: d.retencion && aCentimos(d.retencion),
          total: aCentimos(d.total!),
          lineas: d.lineas
            .map((l) => ({
              base: aCentimos(l.base),
              tipo: l.tipo * 100,
              cuota: aCentimos(l.cuota),
            }))
            .sort((a, b) => b.tipo - a.tipo),
        },
        foto,
      ),
    );
  });
});

test("fechas y números escritos de varias formas", () => {
  expect(leerFecha("Terrassa, 5 de marzo de 2026")).toBe("2026-03-05");
  expect(leerFecha("05-mar-2026")).toBe("2026-03-05");
  expect(leerFecha("5/3/26")).toBe("2026-03-05");
  expect(leerFecha("31/02/2026")).toBeNull();
  expect(importes("1.234,56 € y -20,00, 1,234.50, 12.5 y 21,00 %")).toEqual([
    123456, -2000, 123450,
  ]);
});

/** Texto con columnas separadas por «|», como si viniera de un PDF. */
const pagina = (texto: string): Trozo[] =>
  texto
    .trim()
    .split("\n")
    .flatMap((r, i) =>
      r.split("|").map((t, j) => ({
        texto: t.trim(),
        x: 40 + j * 260,
        y: 40 + i * 14,
        ancho: t.trim().length * 5,
        alto: 10,
        pagina: 1,
      })),
    )
    .filter((t) => t.texto);

describe("casos difíciles", () => {
  // Diseños vistos en facturas de otros, con datos inventados.
  test("recibo de la luz con IGIC, varias fechas y números que no son el suyo", () => {
    const r = leerTexto(
      [
        ...pagina(`Hoja número 1/2
IMPORTE FACTURA: 123,28 €
Nº factura: ZX5550001 emitida el 24 de noviembre de 2026
Periodo de consumo: 23/10/2026 a 22/11/2026
Fecha de cargo: 27 de noviembre de 2026
Fecha final del contrato: 22/11/2027
Titular del contrato: Ada Prueba NIF: 12345678Z
Nº de contrato: 99887766
Impuesto electricidad | 5,1127 % | 5,16 €
IGIC reducido | 7% s/ 105,00 | 7,35 €
IGIC normal | 15% s/ 9,50 | 1,43 €
TOTAL IMPORTE FACTURA | 123,28 €`),
        {
          texto:
            "LUZ INVENTADA SL. Inscrita en el Registro Mercantil, hoja número M-55555. CIF B12345674",
          x: 0,
          y: 0,
          ancho: 90,
          alto: 1,
          pagina: 101,
        },
      ],
      { nombre: "Ada Prueba", nif: "12345678Z" },
    );
    expect(r).toMatchObject({
      emisor: { nombre: "LUZ INVENTADA SL", nif: "B12345674" },
      numero: "ZX5550001",
      fecha: "2026-11-24",
      lineas: [
        { base: 950, tipo: 1500, cuota: 143 },
        { base: 10500, tipo: 700, cuota: 735 },
      ],
      total: 12328,
      dudas: [],
    });
  });
  test("importes sin céntimos y suma que no sale: respeta la base y avisa", () => {
    const con = (total: string) =>
      leerTexto(
        pagina(`Ada Inventada
NIF: 12345678Z
Factura nº: 7
Fecha: 17/04/2026
BASE IMPONIBLE: | 1.451 €
IVA (21 %): | 304,71 €
IRPF (- 15 %): | -217,65 €
TOTAL: | €${total}`),
        { nombre: "Otro", nif: "B00022152" },
      );
    expect(con("1.538,06")).toMatchObject({
      lineas: [{ base: 145100, tipo: 2100, cuota: 30471 }],
      retencion: 21765,
      total: 153806,
      // Una persona sin «SL» detrás: el nombre siempre se pide mirar.
      dudas: ["nombre"],
    });
    const mal = con("1.638,06");
    expect(mal.lineas).toEqual([{ base: 145100, tipo: 2100, cuota: 30471 }]);
    expect(mal.dudas).toEqual(expect.arrayContaining(["lineas", "total"]));
  });
  test("abono con el signo delante del símbolo", () => {
    expect(importes("-€1.234,56 y - € 10,00 y -1.451 €")).toEqual([
      -123456, -1000, -145100,
    ]);
    // Un precio por kilovatio o un número largo no son importes.
    expect(importes("12 €/mes, 145222 €, 0,1128 €")).toEqual([]);
  });
  test("fechas de fuera", () => {
    expect(leerFecha("03/20/2026")).toBe("2026-03-20");
    expect(leerFecha("August 3 , 2026")).toBe("2026-08-03");
    expect(leerFecha("7. Mai 2026")).toBe("2026-05-07");
    expect(leerFecha("02 Juillet 2026")).toBe("2026-07-02");
    expect(leerFecha("27/12/20XX")).toBeNull();
  });
  test("una proforma no es una factura", () => {
    const r = leerTexto(
      pagina(`Factura proforma
Ada Inventada
NIF: 12345678Z
TOTAL | 121,00 €`),
      { nombre: "Otro", nif: "B00022152" },
    );
    expect(r.es_factura).toBe(false);
  });
  test("ticket con «IVA incluido» y sin desglose: calcula la base y avisa", () => {
    const r = leerTexto(
      pagina(`Bar Pepe
C/ Sol 3, Lugo
NIF: 12345678Z
Factura simplificada: 001-4455
Fecha: 03/11/2026 14:22
2 x Menú | 24,20
Total | 24,20 €
IVA 10% incluido`),
      { nombre: "Otro", nif: "B00022152" },
    );
    expect(r).toMatchObject({
      emisor: { nombre: "Bar Pepe", nif: "12345678Z" },
      numero: "001-4455",
      fecha: "2026-11-03",
      lineas: [{ base: 2200, tipo: 1000, cuota: 220 }],
      total: 2420,
    });
    expect(r.dudas).toContain("lineas");
  });
  test("abono: conserva los importes negativos", () => {
    const r = leerTexto(
      pagina(`Impremta Sant Pere SL
CIF B00023333
Factura rectificativa nº R-12 | Fecha: 20/10/2026
Cliente: Marina Soler Vidal
NIF 12345678Z
Base imponible | -100,00 €
IVA 21% | -21,00 €
Total factura | -121,00 €`),
      YO,
    );
    expect(r).toMatchObject({
      numero: "R-12",
      lineas: [{ base: -10000, tipo: 2100, cuota: -2100 }],
      total: -12100,
    });
  });
  test("exenta de IVA", () => {
    const r = leerTexto(
      pagina(`Academia Norte SL
B00022152
Factura núm. 88 | Fecha 01/10/2026
Curso | 300,00
Operación exenta de IVA (art. 20 LIVA)
Total | 300,00 €`),
      YO,
    );
    expect(r).toMatchObject({
      numero: "88",
      lineas: [{ base: 30000, tipo: 0, cuota: 0 }],
      total: 30000,
    });
    expect(r.dudas).toContain("lineas");
  });
  test("recargo de equivalencia y dos tipos de IVA", () => {
    const r = leerTexto(
      pagina(`Distribuciones Mar SA
CIF A00020313 | Factura: 26/0091 | 12 de octubre de 2026
Cliente | Marina Soler Vidal
 | 12345678Z
Base 21% | 200,00
IVA 21% | 42,00
Base 10% | 50,00
IVA 10% | 5,00
Recargo equivalencia 5,2% | 10,40
TOTAL A PAGAR | 307,40`),
      YO,
    );
    expect(r).toMatchObject({
      fecha: "2026-10-12",
      recargo: 1040,
      total: 30740,
      lineas: [
        { base: 20000, tipo: 2100, cuota: 4200 },
        { base: 5000, tipo: 1000, cuota: 500 },
      ],
    });
  });
  test("un proveedor ya conocido se nombra como la última vez", () => {
    const r = leerTexto(
      pagina(`xx?? ilegible\nCIF B00022152\nTotal | 10,00`),
      YO,
      [{ nombre: "Coworking La Nau SL", nif: "B00022152" }],
    );
    expect(r.emisor.nombre).toBe("Coworking La Nau SL");
  });
  test("lo que no es una factura no se hace pasar por una", () => {
    expect(
      leerTexto(pagina("Lista de la compra\npan\nleche"), YO),
    ).toMatchObject({ es_factura: false, total: null, numero: null });
  });
  test.each([
    ["tumbada", 90, 0],
    ["del revés", 180, 0],
    ["con una sombra fuerte", 0, 0.6],
  ])("foto %s", { timeout: 60_000 }, async (_, grados, sombra) => {
    const foto = await loadImage("ejemplos/recibida-restaurante.jpg");
    const { width: w, height: h } = foto;
    const c = grados === 90 ? createCanvas(h, w) : createCanvas(w, h);
    const x = c.getContext("2d");
    x.translate(c.width / 2, c.height / 2);
    x.rotate((grados * Math.PI) / 180);
    x.drawImage(foto, -w / 2, -h / 2);
    const g = x.createLinearGradient(-w / 2, -h / 2, 0, h / 2);
    g.addColorStop(0, `rgba(0,0,0,${sombra})`);
    g.addColorStop(1, "rgba(0,0,0,0)");
    x.fillStyle = g;
    x.fillRect(-w / 2, -h / 2, w, h);
    const r = await leerLocal(await c.encode("jpeg"), "image/jpeg", YO);
    expect(r).toMatchObject({
      emisor: { nif: "J61234563" },
      fecha: "2026-03-05",
      lineas: [{ base: 3182, tipo: 1000, cuota: 318 }],
      total: 3500,
    });
  });
});
