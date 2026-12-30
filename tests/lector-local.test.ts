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
