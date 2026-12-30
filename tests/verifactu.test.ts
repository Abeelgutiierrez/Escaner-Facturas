import fs from "node:fs";
import https from "node:https";
import type { AddressInfo } from "node:net";
import os from "node:os";
import path from "node:path";
import { createCanvas, loadImage } from "@napi-rs/canvas";
import Database from "better-sqlite3";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import type { Pedido } from "@/domain/emision";
import { totales } from "@/domain/libro";
import { hoyEnMadrid } from "@/domain/trimestre";
import {
  abrirP12,
  certificado,
  guardarCertificado,
  leerCertificado,
} from "@/server/certificado";
import { copiaCompleta } from "@/server/copias";
import { cerrarDb, db, guardarAjuste, rutaDb } from "@/server/db";
import { emitirFactura, numeracionActual } from "@/server/emitir";
import { factura, facturasDe } from "@/server/facturas";
import {
  anularFactura,
  avisosVerifactu,
  comprobarCadena,
  enviarPendientes,
  exportarRegistros,
  modo,
  porHttps,
  productor,
  reenviarFactura,
  registrosDe,
  situacionDe,
  type Transporte,
} from "@/server/verifactu";
import {
  horaConHuso,
  huellaAlta,
  huellaAnulacion,
  importe,
  leerRespuesta,
  numeroAdmitido,
  urlQr,
} from "@/server/verifactu-xml";
import {
  certificadoDePrueba,
  contestar,
  nuevaHacienda,
  servidor,
  type Hacienda,
} from "../scripts/hacienda-simulada";

const PRUEBA = certificadoDePrueba();
const HOY = hoyEnMadrid();
const pedido: Pedido = {
  cliente: {
    nombre: "Cafetería El Molino & Hijos SL",
    nif: "B12345674",
    domicilio: "Calle Mayor 1, 28001 Madrid",
    origen: "es",
  },
  fecha: HOY,
  conceptos: [
    { texto: "Diseño <carta>", cantidad: 100, precio: 50000, tipo: 2100 },
  ],
  retencion: 1500,
};

let dir: string;
let hacienda: Hacienda;
let reloj: number;
let volcados = 0;
beforeEach(() => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), "anax-"));
  vi.stubEnv("DATA_DIR", dir);
  vi.stubEnv("LECTOR", "local");
  vi.stubEnv("VERIFACTU", "pruebas");
  vi.stubEnv("PRODUCTOR_NOMBRE", "Programas de Prueba SL");
  vi.stubEnv("PRODUCTOR_NIF", "B76543214");
  guardarAjuste("negocio_nombre", "Marina Soler Vidal");
  guardarAjuste("negocio_nif", "12345678Z");
  guardarAjuste("negocio_domicilio", "Carrer de la Font 12, 08221 Terrassa");
  guardarCertificado(PRUEBA.p12, PRUEBA.contrasena);
  hacienda = nuevaHacienda();
  reloj = Date.now();
});
afterEach(() => {
  cerrarDb();
  // VOLCAR=carpeta guarda los mensajes, para validarlos con los esquemas oficiales.
  if (process.env.VOLCAR)
    hacienda.envios.forEach((x) =>
      fs.writeFileSync(
        path.join(
          process.env.VOLCAR!,
          `${path.basename(dir)}-${volcados++}.xml`,
        ),
        x,
      ),
    );
  vi.unstubAllEnvs();
  fs.rmSync(dir, { recursive: true, force: true });
});

const directo: Transporte = async (_, cuerpo) => ({
  estado: 200,
  texto: contestar(hacienda, cuerpo),
});
/** Envía y adelanta el reloj lo que Hacienda pide esperar. */
const enviar = async (transporte = directo) => {
  await enviarPendientes({ transporte, ahora: () => new Date(reloj) });
  reloj += 61_000;
};
const hacer = (x: Partial<Pedido> = {}) => emitirFactura({ ...pedido, ...x });
const estado = (id: string) => situacionDe(factura(id))?.estado;

describe("huella y formatos oficiales", () => {
  const una = {
    IDEmisorFactura: "89890001K",
    NumSerieFactura: "12345678/G33",
    FechaExpedicionFactura: "01-01-2024",
    TipoFactura: "F1",
    CuotaTotal: "12.35",
    ImporteTotal: "123.45",
    Huella: "",
    FechaHoraHusoGenRegistro: "2024-01-01T19:20:30+01:00",
  };
  const H1 = "3C464DAF61ACB827C65FDA19F352A4E3BDC2C640E9E9FC4CC058073F38F12F60";
  const H2 = "F7B94CFD8924EDFF273501B01EE5153E4CE8F259766F88CF6ACB8935802A2B97";
  test("los tres ejemplos de la Agencia Tributaria", () => {
    expect(huellaAlta(una)).toBe(H1);
    expect(
      huellaAlta({
        ...una,
        NumSerieFactura: "12345679/G34",
        Huella: H1,
        FechaHoraHusoGenRegistro: "2024-01-01T19:20:35+01:00",
      }),
    ).toBe(H2);
    expect(
      huellaAnulacion({
        IDEmisorFacturaAnulada: "89890001K",
        NumSerieFacturaAnulada: "12345679/G34",
        FechaExpedicionFacturaAnulada: "01-01-2024",
        Huella: H2,
        FechaHoraHusoGenRegistro: "2024-01-01T19:20:40+01:00",
      }),
    ).toBe("177547C0D57AC74748561D054A9CEC14B4C4EA23D1BEFD6F2E69E3A388F90C68");
  });
  test("importes, horas y dirección del QR", () => {
    expect([importe(12345), importe(-5), importe(0)]).toEqual([
      "123.45",
      "-0.05",
      "0.00",
    ]);
    expect(horaConHuso(new Date("2026-07-01T10:00:00Z"))).toBe(
      "2026-07-01T12:00:00+02:00",
    );
    expect(horaConHuso(new Date("2026-12-31T23:30:05Z"))).toBe(
      "2027-01-01T00:30:05+01:00",
    );
    expect(
      urlQr("pruebas", {
        nif: "89890001K",
        numero: "12345678&G33",
        fecha: "2024-09-01",
        total: 24140,
      }),
    ).toBe(
      "https://prewww2.aeat.es/wlpl/TIKE-CONT/ValidarQR?nif=89890001K&numserie=12345678%26G33&fecha=01-09-2024&importe=241.40",
    );
    expect(
      ["2026-001", "A/1", "AÑO-1", 'A"1', "A=1"].map(numeroAdmitido),
    ).toEqual([true, true, false, false, false]);
  });
});

describe("certificado", () => {
  test("se lee, se guarda cifrado y no viaja en la copia", async () => {
    expect(certificado()).toMatchObject({
      nif: "12345678Z",
      titular: "SOLER VIDAL MARINA - 12345678Z",
    });
    const enDisco = fs.readFileSync(path.join(dir, "certificado.bin"));
    expect(enDisco.includes("PRIVATE KEY")).toBe(false);
    expect(leerCertificado()!.clave).toContain("PRIVATE KEY");
    const nombres = (await copiaCompleta()).map((e) => e.nombre);
    expect(nombres).toContain("facturas.db");
    expect(nombres.join()).not.toContain("certificado");
  });
  test("el de una empresa, con cifrado moderno, dice la empresa", () => {
    const c = certificadoDePrueba({
      empresa: { nombre: "Estudio Ñandú SL", nif: "B12345674" },
      algoritmo: "aes256",
    });
    expect(abrirP12(c.p12, c.contrasena)).toMatchObject({
      nif: "B12345674",
    });
  });
  test("explica qué falla", () => {
    expect(() => abrirP12(PRUEBA.p12, "otra")).toThrow("contraseña");
    expect(() => abrirP12(Buffer.from("hola"), "x")).toThrow(".p12");
    const viejo = certificadoDePrueba({ dias: -1 });
    expect(() => abrirP12(viejo.p12, viejo.contrasena)).toThrow("caducado");
  });
});

describe("hacer facturas", () => {
  test("cada factura crea su registro, encadenado con el anterior", async () => {
    const a = hacer();
    const b = hacer({
      rectifica: a.id,
      motivo: "Devolución",
      clase: "R1",
      conceptos: [{ ...pedido.conceptos[0], cantidad: -100 }],
    });
    const [ra] = registrosDe(a.id);
    const [rb] = registrosDe(b.id);
    expect(ra.xml).toContain("<sf:PrimerRegistro>S</sf:PrimerRegistro>");
    expect(ra.xml).toContain("Molino &amp; Hijos");
    // La retención no se resta: 500 + 105.
    expect(ra.xml).toContain("<sf:ImporteTotal>605.00</sf:ImporteTotal>");
    expect(a.emision!.verifactu!.url).toContain("importe=605.00");
    expect(rb.xml).toContain(`<sf:Huella>${ra.huella}</sf:Huella>`);
    expect(rb.xml).toContain(
      "<sf:TipoFactura>R1</sf:TipoFactura><sf:TipoRectificativa>I</sf:TipoRectificativa>",
    );
    expect(rb.xml).toContain("<sf:ImporteTotal>-605.00</sf:ImporteTotal>");
    expect(comprobarCadena("pruebas")).toEqual({ total: 2, malos: [] });
    await enviar();
  });
  test("clientes de fuera y facturas sin IVA", async () => {
    const sinIva = [{ ...pedido.conceptos[0], tipo: 0 as const }];
    const xml = (cliente: Partial<Pedido["cliente"]>) =>
      registrosDe(
        hacer({
          cliente: { ...pedido.cliente, ...cliente },
          conceptos: sinIva,
          retencion: 0,
        }).id,
      )[0].xml;
    expect(xml({})).toContain("<sf:OperacionExenta>E1</sf:OperacionExenta>");
    const ue = xml({ nif: "FR12345678901", origen: "ue" });
    expect(ue).toContain(
      "<sf:IDType>02</sf:IDType><sf:ID>FR12345678901</sf:ID>",
    );
    expect(ue).toContain("<sf:CalificacionOperacion>N2");
    expect(xml({ nif: "US123456", origen: "fuera", pais: "US" })).toContain(
      "<sf:CodigoPais>US</sf:CodigoPais><sf:IDType>04</sf:IDType>",
    );
    expect(() => xml({ nif: "GB99", origen: "fuera" })).toThrow("país");
    expect(() => xml({ nif: "12345", origen: "ue" })).toThrow("NIF-IVA");
    await enviar();
    expect(comprobarCadena("pruebas").total).toBe(3);
  });
  test("si algo falta no se gasta el número", () => {
    const antes = numeracionActual(Number(HOY.slice(0, 4))).siguiente;
    fs.rmSync(path.join(dir, "certificado.bin"));
    expect(() => hacer()).toThrow("certificado");
    guardarCertificado(PRUEBA.p12, PRUEBA.contrasena);
    vi.stubEnv("PRODUCTOR_NIF", "");
    expect(() => hacer()).toThrow("fabricante");
    vi.stubEnv("PRODUCTOR_NIF", "B76543214");
    expect(() => hacer({ numero: "AÑO-1" })).toThrow("no admite ese número");
    expect(numeracionActual(Number(HOY.slice(0, 4))).siguiente).toBe(antes);
    expect(db().prepare("SELECT count(*) n FROM registros").get()).toEqual({
      n: 0,
    });
  });
  test("la fecha del trabajo va en el registro, también al corregirlo", async () => {
    const anio = Number(HOY.slice(0, 4)) - 1;
    const f = hacer({
      trabajo: `${anio}-12-28`,
      cliente: { ...pedido.cliente, nif: "B99999997" },
    });
    hacer();
    await enviar();
    await enviar();
    reenviarFactura(f.id, true);
    await enviar();
    const [alta, otra] = registrosDe(f.id);
    for (const r of [alta, otra])
      expect(r.xml).toContain(
        `</sf:TipoFactura><sf:FechaOperacion>28-12-${anio}</sf:FechaOperacion><sf:DescripcionOperacion>`,
      );
    expect(alta.fecha).toBe(HOY);
    expect(hacienda.envios.join().match(/FechaOperacion>\d/g)).toHaveLength(2);
    expect(comprobarCadena("pruebas").malos).toEqual([]);
  });

  test("con fecha de otro día no se puede", () => {
    const ayer = hoyEnMadrid(new Date(Date.now() - 86_400_000));
    expect(() => hacer({ fecha: ayer })).toThrow("fecha de hoy");
  });
  test("apagado, todo sigue como antes", () => {
    vi.stubEnv("VERIFACTU", "");
    const f = hacer();
    expect(f.emision!.verifactu).toBeUndefined();
    expect(registrosDe(f.id)).toEqual([]);
    expect(avisosVerifactu()).toEqual([]);
  });
  test("de real no se vuelve atrás y las pruebas no se mezclan", () => {
    vi.stubEnv("VERIFACTU", "real");
    expect(() => hacer()).toThrow("declaración responsable");
    vi.stubEnv("PRODUCTOR_DOMICILIO", "Calle Inventada 1, 28001 Madrid");
    vi.stubEnv("PRODUCTOR_FIRMA", "1 de enero de 2027, Madrid");
    const f = hacer();
    expect(f.emision!.verifactu!.url).toContain(
      "https://www2.agenciatributaria.gob.es/",
    );
    vi.stubEnv("VERIFACTU", "no");
    expect(modo()).toBe("real");
  });
  test("con facturas de prueba no se puede pasar a real", () => {
    hacer();
    vi.stubEnv("VERIFACTU", "real");
    vi.stubEnv("PRODUCTOR_DOMICILIO", "Calle Inventada 1, 28001 Madrid");
    vi.stubEnv("PRODUCTOR_FIRMA", "1 de enero de 2027, Madrid");
    expect(() => hacer()).toThrow("instalación nueva");
  });
});

describe("el QR del PDF", () => {
  test("mide lo que toca y está arriba y centrado", async () => {
    const f = hacer();
    const pdf = fs.readFileSync(path.join(dir, "documentos", f.archivo!));
    const pdfjs = await import("pdfjs-dist/legacy/build/pdf.mjs");
    const doc = await pdfjs.getDocument({ data: new Uint8Array(pdf) }).promise;
    const pagina = await doc.getPage(1);
    const texto = (await pagina.getTextContent()).items
      .map((i) => ("str" in i ? i.str : ""))
      .join(" ");
    for (const t of [
      "QR tributario:",
      "VERI*FACTU",
      "Factura de prueba",
      "sin restar la retención: 605,00",
    ])
      expect(texto).toContain(t);
    const escala = 4;
    const vista = pagina.getViewport({ scale: escala });
    const lienzo = createCanvas(vista.width, vista.height);
    await pagina.render({
      canvas: lienzo as never,
      canvasContext: lienzo.getContext("2d") as never,
      viewport: vista,
    }).promise;
    // Se vuelve a leer punto a punto y se compara con el código que toca.
    const QRCode = (await import("qrcode")).default;
    const { modules } = QRCode.create(f.emision!.verifactu!.url, {
      errorCorrectionLevel: "M",
    });
    const lado = (34 / 25.4) * 72;
    const imagen = await loadImage(lienzo.toBuffer("image/png"));
    const c = createCanvas(imagen.width, imagen.height).getContext("2d");
    c.drawImage(imagen, 0, 0);
    let mal = 0;
    for (let y = 0; y < modules.size; y++)
      for (let x = 0; x < modules.size; x++) {
        const px =
          ((595 - lado) / 2 + ((x + 0.5) * lado) / modules.size) * escala;
        const py = (44 + ((y + 0.5) * lado) / modules.size) * escala;
        const negro = c.getImageData(px, py, 1, 1).data[0] < 128;
        if (negro !== Boolean(modules.get(y, x))) mal++;
      }
    expect(mal).toBe(0);
  });
});

describe("envío", () => {
  test("Hacienda las acepta y se guarda el justificante", async () => {
    const a = hacer();
    const b = hacer();
    await enviar();
    expect(hacienda.envios).toHaveLength(1);
    expect([estado(a.id), estado(b.id)]).toEqual(["aceptado", "aceptado"]);
    expect(situacionDe(a)!.csv).toBe("A-SIMULADO1");
    expect(avisosVerifactu()).toEqual([]);
    await enviar();
    expect(hacienda.envios).toHaveLength(1);
  });
  test("respeta la espera que marca Hacienda", async () => {
    hacer();
    await enviarPendientes({
      transporte: directo,
      ahora: () => new Date(reloj),
    });
    hacer();
    reloj += 30_000;
    await enviarPendientes({
      transporte: directo,
      ahora: () => new Date(reloj),
    });
    expect(hacienda.envios).toHaveLength(1);
    reloj += 31_000;
    await enviarPendientes({
      transporte: directo,
      ahora: () => new Date(reloj),
    });
    expect(hacienda.envios).toHaveLength(2);
  });
  test("sin conexión avisa, reintenta y lo dice en el siguiente envío", async () => {
    const f = hacer();
    const cortado: Transporte = () => Promise.reject(new Error("ENOTFOUND"));
    await enviar(cortado);
    expect(avisosVerifactu()[0].texto).toMatch(/Falta 1 factura.*conexión/);
    reloj += 5 * 60_000;
    await enviar();
    expect(hacienda.envios[0]).toContain("<sf:Incidencia>S</sf:Incidencia>");
    expect(estado(f.id)).toBe("aceptado");
    expect(avisosVerifactu()).toEqual([]);
  });
  test("si se pierde la respuesta, el repetido cuenta como aceptado", async () => {
    const f = hacer();
    await enviar(async (u, cuerpo, c) => {
      await directo(u, cuerpo, c);
      throw new Error("ECONNRESET");
    });
    expect(estado(f.id)).toBe("pendiente");
    reloj += 5 * 60_000;
    await enviar();
    expect(estado(f.id)).toBe("aceptado");
  });
  test("un repetido que no es nuestro es un rechazo", async () => {
    const f = hacer();
    hacienda.constan.set(
      `12345678Z|${f.datos.numero}|${HOY.split("-").reverse().join("-")}`,
      "Correcta",
    );
    await enviar();
    expect(estado(f.id)).toBe("rechazado");
  });
  test("una web caída o un mensaje no admitido no pierden nada", async () => {
    const f = hacer();
    await enviar(async () => ({ estado: 503, texto: "<html>" }));
    expect(estado(f.id)).toBe("pendiente");
    reloj += 5 * 60_000;
    hacienda.averias.push("fallo");
    await enviar();
    expect(avisosVerifactu()[0].texto).toContain("no ha admitido el envío");
    reloj += 60 * 60_000;
    await enviar();
    expect(estado(f.id)).toBe("aceptado");
  });
  test("por TLS de verdad, con el certificado del cliente", async () => {
    const suyo = certificadoDePrueba({ nombre: "127.0.0.1" });
    const vistos: string[] = [];
    const s = https.createServer(
      {
        key: suyo.clave,
        cert: suyo.certificado,
        ca: PRUEBA.certificado,
        requestCert: true,
        rejectUnauthorized: true,
      },
      (p, r) => {
        const c = (
          p.socket as import("node:tls").TLSSocket
        ).getPeerCertificate();
        vistos.push(String(c.subject.CN), String(p.headers["content-type"]));
        servidor(hacienda)(p, r);
      },
    );
    await new Promise<void>((r) => s.listen(0, "127.0.0.1", r));
    vi.stubEnv(
      "VERIFACTU_SERVIDOR",
      `https://127.0.0.1:${(s.address() as AddressInfo).port}/`,
    );
    const f = hacer();
    await enviar(porHttps({ ca: suyo.certificado, agent: false }));
    s.close();
    expect(vistos).toEqual([
      "SOLER VIDAL MARINA - 12345678Z",
      "text/xml; charset=utf-8",
    ]);
    expect(estado(f.id)).toBe("aceptado");
  });
  test("no se fía de un servidor que no es el de Hacienda", async () => {
    const suyo = certificadoDePrueba({ nombre: "127.0.0.1" });
    const s = https.createServer(
      { key: suyo.clave, cert: suyo.certificado },
      servidor(hacienda),
    );
    await new Promise<void>((r) => s.listen(0, "127.0.0.1", r));
    vi.stubEnv(
      "VERIFACTU_SERVIDOR",
      `https://127.0.0.1:${(s.address() as AddressInfo).port}/`,
    );
    const f = hacer();
    await enviar(porHttps({ agent: false }));
    s.close();
    expect(hacienda.envios).toHaveLength(0);
    expect(estado(f.id)).toBe("pendiente");
  });
});

describe("corregir y anular", () => {
  test("un NIF que Hacienda no conoce se corrige con otro registro", async () => {
    const f = hacer({ cliente: { ...pedido.cliente, nif: "B99999997" } });
    await enviar();
    expect(estado(f.id)).toBe("con_errores");
    expect(avisosVerifactu()[0].enlace).toBe(`/factura/${f.id}`);
    reenviarFactura(f.id, true);
    expect(() => reenviarFactura(f.id, true)).toThrow("Aún se está enviando");
    await enviar();
    expect(estado(f.id)).toBe("aceptado");
    const [antes, despues] = registrosDe(f.id);
    expect(antes.estado).toBe("con_errores");
    expect(despues.xml).toContain(
      "<sf:Subsanacion>S</sf:Subsanacion><sf:RechazoPrevio>N</sf:RechazoPrevio>",
    );
    expect(despues.xml).toContain("<sf:IDType>07</sf:IDType>");
    expect(() => reenviarFactura(f.id, false)).toThrow("ya la tiene bien");
  });
  test("una rechazada se vuelve a enviar como rechazo previo", async () => {
    const f = hacer({
      conceptos: [{ ...pedido.conceptos[0], texto: "RECHAZAR" }],
    });
    await enviar();
    expect(estado(f.id)).toBe("rechazado");
    reenviarFactura(f.id, false);
    expect(registrosDe(f.id)[1].xml).toContain(
      "<sf:RechazoPrevio>X</sf:RechazoPrevio>",
    );
    await enviar();
    expect(estado(f.id)).toBe("aceptado");
  });
  test("anular la quita de las cuentas y no libera su número", async () => {
    const f = hacer();
    const g = hacer();
    expect(() => anularFactura(f.id)).toThrow("Aún se está enviando");
    await enviar();
    const antes = totales(facturasDe(f.trimestreId)).repercutido;
    anularFactura(f.id);
    expect(factura(f.id).estado).toBe("anulada");
    expect(totales(facturasDe(f.trimestreId)).repercutido).toBe(antes / 2);
    await enviar();
    expect(situacionDe(f)).toMatchObject({
      clase: "anulacion",
      estado: "aceptado",
    });
    expect([...hacienda.constan.values()]).toEqual(["Anulada", "Correcta"]);
    expect(hacer().emision!.correlativo).toBe(g.emision!.correlativo + 1);
    expect(() => anularFactura(f.id)).toThrow("ya está anulada");
    expect(comprobarCadena("pruebas")).toEqual({ total: 4, malos: [] });
  });
  test("anular una que Hacienda rechazó va sin registro previo", async () => {
    const f = hacer({
      conceptos: [{ ...pedido.conceptos[0], texto: "RECHAZAR" }],
    });
    await enviar();
    anularFactura(f.id);
    expect(registrosDe(f.id)[1].xml).toContain(
      "<sf:SinRegistroPrevio>S</sf:SinRegistroPrevio>",
    );
    await enviar();
    expect(estado(f.id)).toBe("aceptado");
  });
  test("una rectificada no se anula", async () => {
    const f = hacer();
    hacer({
      rectifica: f.id,
      motivo: "Error",
      conceptos: [{ ...pedido.conceptos[0], cantidad: -100 }],
    });
    await enviar();
    expect(() => anularFactura(f.id)).toThrow("Ya la rectificaste");
  });
});

describe("inalterable", () => {
  test("ni los registros ni la factura se cambian o se borran", async () => {
    const f = hacer();
    for (const sql of [
      "UPDATE registros SET xml = ''",
      "DELETE FROM registros",
      "UPDATE facturas SET datos = '{}'",
      "UPDATE facturas SET anulada = 'x', datos = '{}'",
      "DELETE FROM facturas",
    ])
      expect(() => db().exec(sql), sql).toThrow();
    await enviar();
    anularFactura(f.id);
    expect(() => db().exec("UPDATE facturas SET anulada = NULL")).toThrow();
  });
  test("si alguien toca la base de datos por fuera, salta la alarma", () => {
    hacer();
    const mala = hacer();
    hacer();
    cerrarDb();
    const x = new Database(rutaDb());
    x.exec("DROP TRIGGER registro_cambio");
    x.prepare(
      "UPDATE registros SET xml = replace(xml, '605.00', '105.00') WHERE id = 2",
    ).run();
    x.close();
    expect(comprobarCadena("pruebas").malos).toEqual([mala.datos.numero]);
    expect(avisosVerifactu()[0]).toMatchObject({ tipo: "alarma" });
  });
  test("si falta un registro de en medio, también", () => {
    hacer();
    hacer();
    const c = hacer();
    cerrarDb();
    const x = new Database(rutaDb());
    x.pragma("foreign_keys = OFF");
    x.exec("DROP TRIGGER registro_baja; DELETE FROM registros WHERE id = 2");
    x.close();
    expect(comprobarCadena("pruebas").malos).toEqual([c.datos.numero]);
  });
  test("se descargan los de un periodo", () => {
    hacer();
    hacer();
    const xml = exportarRegistros(HOY, HOY);
    expect(xml.match(/<sf:RegistroAlta>/g)).toHaveLength(2);
    expect(() => exportarRegistros("2020-01-01", "2020-12-31")).toThrow(
      "No hay registros",
    );
  });
});

test("lee respuestas con cualquier prefijo y descarta lo que no lo es", () => {
  expect(leerRespuesta("<html>Mantenimiento</html>")).toBeNull();
  expect(
    leerRespuesta(
      "<S:Fault><faultcode>S:Server</faultcode><faultstring>Error &amp; más</faultstring></S:Fault>",
    ),
  ).toEqual({ fallo: "Error & más" });
  expect(productor().nif).toBe("B76543214");
});
