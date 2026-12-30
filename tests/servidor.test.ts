import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import Anthropic from "@anthropic-ai/sdk";
import { strFromU8, unzipSync, zipSync } from "fflate";
import { execFileSync } from "node:child_process";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { CAMPOS_NUEVOS, type Datos } from "@/domain/factura";
import {
  crearSesion,
  guardarContrasena,
  modoAcceso,
  contrasenaCorrecta,
  permitido,
  sesionValida,
} from "@/server/auth";
import {
  carpetaAlDia,
  contenidoCarpeta,
  finalizarTrimestre,
  nombreSeguro,
  reabrirTrimestre,
} from "@/server/carpeta";
import { atenderCola } from "@/server/cola";
import { copiaCompleta, copiaDiaria, listarCopias } from "@/server/copias";
import {
  ajuste,
  cerrarDb,
  db,
  guardarAjuste,
  negocio,
  rutaDocumento,
} from "@/server/db";
import { borrarEjemplo, cargarEjemplo } from "@/server/ejemplo";
import { crearExcel } from "@/server/excel";
import {
  eliminarFactura,
  factura,
  facturasDe,
  importarFactura,
  subirFactura,
  tipoReal,
  volverALeer,
} from "@/server/facturas";
import {
  decidirTipo,
  interpretar,
  leerConIa,
  type Respuesta,
} from "@/server/lector";
import { restaurarCopia } from "@/server/restaurar";
import {
  crearTrimestre,
  listarTrimestres,
  periodoPropuesto,
} from "@/server/trimestres";
import { columna, serie } from "@/server/xlsx";
import { zipEnStreaming } from "@/server/zip";

let dir: string;
beforeEach(() => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), "anax-"));
  vi.stubEnv("DATA_DIR", dir);
  vi.stubEnv("LECTOR", "");
  vi.stubEnv("ANTHROPIC_API_KEY", "");
  vi.stubEnv("PANEL_PASSWORD", "clave");
  guardarAjuste("negocio_nombre", "Marina Soler Vidal");
  guardarAjuste("negocio_nif", "12345678Z");
});
afterEach(() => {
  cerrarDb();
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
  fs.rmSync(dir, { recursive: true, force: true });
});

const NEGOCIO = { nombre: "Marina Soler Vidal", nif: "12345678Z" };
const ejemplo = (n: string) => fs.readFileSync(path.join("ejemplos", n));
const base: Datos = {
  tipo: "recibida",
  nombre: "Papelería Central SA",
  nif: "A58818501",
  numero: "F-1",
  fecha: "2026-01-20",
  lineas: [{ base: 10000, tipo: 2100, cuota: 2100 }],
  recargo: 0,
  retencion: 0,
  total: 12100,
  deducible: 100,
  ...CAMPOS_NUEVOS,
};
const T1 = () => crearTrimestre({ anio: 2026, numero: 1 });
async function leida(id: string) {
  atenderCola();
  await vi.waitFor(() => expect(factura(id).estado).not.toBe("leyendo"), {
    timeout: 15_000,
  });
  return factura(id);
}

describe("subida y lectura", () => {
  test("sube, lee, revisa e importa", async () => {
    const t = T1();
    const f = await leida(
      subirFactura(t.id, "a.pdf", ejemplo("emitida-web.pdf")).id,
    );
    expect(f.estado).toBe("por_revisar");
    expect(f.datos).toMatchObject({
      tipo: "emitida",
      nombre: "Cafetería El Molino SL",
      nif: "B12345674",
      numero: "2026-001",
      fecha: "2026-01-14",
      lineas: [{ base: 120000, tipo: 2100, cuota: 25200 }],
      retencion: 18000,
      total: 127200,
    });
    expect(
      importarFactura(f.id, { datos: f.datos, trimestreId: t.id }).estado,
    ).toBe("importada");
  });
  test("dos tipos de IVA, dos líneas", async () => {
    const f = await leida(
      subirFactura(T1().id, "a.pdf", ejemplo("recibida-material.pdf")).id,
    );
    expect(f.datos.tipo).toBe("recibida");
    expect(f.datos.lineas.map((l) => l.tipo)).toEqual([2100, 400]);
  });
  test("rechaza lo que no es una factura legible", () => {
    const { id } = T1();
    expect(() => subirFactura(id, "x.pdf", Buffer.from("<html>"))).toThrow(
      /Formato no admitido/,
    );
    expect(() => subirFactura(id, "x.pdf", Buffer.alloc(0))).toThrow(/vacío/);
    expect(() =>
      subirFactura(
        id,
        "x.pdf",
        Buffer.from("%PDF-1.7 ... trailer /Encrypt 5 0 R"),
      ),
    ).toThrow(/protegido/);
    subirFactura(id, "a.pdf", ejemplo("emitida-web.pdf"));
    expect(() => subirFactura(id, "b.pdf", ejemplo("emitida-web.pdf"))).toThrow(
      /ya está subido/,
    );
    expect(tipoReal(ejemplo("recibida-restaurante.jpg"))).toBe("image/jpeg");
  });
  test("si la lectura falla, la factura se conserva y se puede reintentar", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const f = await leida(
      subirFactura(T1().id, "a.pdf", Buffer.from("%PDF-1.7 roto")).id,
    );
    expect(f.estado).toBe("error");
    expect(f.error).toMatch(/a mano/);
    fs.writeFileSync(rutaDocumento(f.archivo!), ejemplo("emitida-web.pdf"));
    volverALeer(f.id);
    expect((await leida(f.id)).estado).toBe("por_revisar");
  });
  test("con la IA caída se lee en el servidor y se avisa", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    vi.stubEnv("ANTHROPIC_API_KEY", "x");
    vi.stubEnv("ANTHROPIC_BASE_URL", "http://127.0.0.1:9");
    const f = await leida(
      subirFactura(T1().id, "a.pdf", ejemplo("emitida-web.pdf")).id,
    );
    expect(f.datos.total).toBe(127200);
    expect(f.lectura).toMatchObject({ lector: "local" });
    expect(f.lectura!.avisos[0]).toMatch(/sin IA/);
  }, 20_000);
  test("borrar una factura borra su archivo", () => {
    const f = subirFactura(T1().id, "a.pdf", ejemplo("emitida-web.pdf"));
    eliminarFactura(f.id);
    expect(fs.existsSync(rutaDocumento(f.archivo!))).toBe(false);
  });
});

describe("importar", () => {
  test("no deja importar con errores y avisa de duplicadas", () => {
    const { id } = T1();
    expect(() =>
      importarFactura(null, {
        datos: { ...base, nombre: "" },
        trimestreId: id,
      }),
    ).toThrow(/nombre/);
    importarFactura(null, { datos: base, trimestreId: id });
    const otra = { ...base, numero: "f 1" };
    expect(() =>
      importarFactura(null, { datos: otra, trimestreId: id }),
    ).toThrow(/Ya tienes importada/);
    importarFactura(null, {
      datos: otra,
      trimestreId: id,
      aceptarDuplicada: true,
    });
    // Mismo número, otro proveedor: no es la misma factura.
    importarFactura(null, {
      datos: { ...base, nif: "B12345674" },
      trimestreId: id,
    });
    expect(facturasDe(id)).toHaveLength(3);
  });
  test("corregir una importada no la considera duplicada de sí misma", () => {
    const { id } = T1();
    const f = importarFactura(null, { datos: base, trimestreId: id });
    importarFactura(f.id, {
      datos: { ...base, nombre: "Otro" },
      trimestreId: id,
    });
    expect(factura(f.id).datos.nombre).toBe("Otro");
  });
  test("se puede pasar a otro trimestre abierto", () => {
    const a = T1();
    const b = crearTrimestre({ anio: 2026, numero: 2 });
    const f = importarFactura(null, { datos: base, trimestreId: a.id });
    importarFactura(f.id, { datos: base, trimestreId: b.id });
    expect(facturasDe(a.id)).toHaveLength(0);
    expect(facturasDe(b.id)).toHaveLength(1);
  });
});

describe("finalizar trimestre", () => {
  test("crea la carpeta con el Excel y las facturas, y bloquea los cambios", async () => {
    const t = T1();
    const f = await leida(
      subirFactura(t.id, "a.pdf", ejemplo("emitida-web.pdf")).id,
    );
    expect(() => finalizarTrimestre(t.id, "x")).toThrow(
      /Queda 1 factura por comprobar/,
    );
    importarFactura(f.id, {
      datos: { ...f.datos, numero: "A/1:?" },
      trimestreId: t.id,
    });
    // Sin finalizar, la carpeta se prepara al momento con lo mismo dentro.
    expect(
      carpetaAlDia(t)
        .map((a) => a.nombre)
        .sort(),
    ).toEqual([
      "Facturas emitidas/2026-01-14 A-1-- Cafetería El Molino SL.pdf",
      "IVA Primer trimestre 2026.xlsx",
    ]);
    const cerrado = finalizarTrimestre(t.id, "  Primer   trimestre 2026 ");
    expect(cerrado).toMatchObject({
      estado: "cerrado",
      nombre: "Primer trimestre 2026",
      carpeta: "Primer trimestre 2026",
    });
    const archivos = contenidoCarpeta(cerrado);
    expect(archivos.map((a) => a.nombre)).toEqual([
      "Facturas emitidas/2026-01-14 A-1-- Cafetería El Molino SL.pdf",
      "IVA Primer trimestre 2026.xlsx",
    ]);
    const xlsx = unzipSync(fs.readFileSync(archivos[1].ruta));
    expect(strFromU8(xlsx["xl/worksheets/_rels/sheet2.xml.rels"])).toContain(
      "Facturas%20emitidas/2026-01-14%20A-1--",
    );
    for (const accion of [
      () => importarFactura(f.id, { datos: f.datos, trimestreId: t.id }),
      () => eliminarFactura(f.id),
      () => subirFactura(t.id, "b.pdf", ejemplo("emitida-tienda.pdf")),
      () => finalizarTrimestre(t.id, "x"),
    ])
      expect(accion).toThrow(/finalizado/);

    const zip = unzipSync(
      new Uint8Array(
        await new Response(zipEnStreaming(archivos)).arrayBuffer(),
      ),
    );
    expect(Object.keys(zip)).toEqual(archivos.map((a) => a.nombre));
    expect(
      Buffer.from(zip[archivos[0].nombre]).equals(ejemplo("emitida-web.pdf")),
    ).toBe(true);

    expect(reabrirTrimestre(t.id)).toMatchObject({
      estado: "abierto",
      carpeta: null,
    });
    expect(contenidoCarpeta(cerrado)).toEqual([]);
    expect(finalizarTrimestre(t.id, "").nombre).toBe("Primer trimestre 2026");
  });
  test("dos trimestres con el mismo nombre no comparten carpeta", () => {
    const a = T1();
    const b = crearTrimestre({ anio: 2026, numero: 2 });
    importarFactura(null, { datos: base, trimestreId: a.id });
    importarFactura(null, {
      datos: { ...base, numero: "2" },
      trimestreId: b.id,
    });
    expect(finalizarTrimestre(a.id, "IVA").carpeta).toBe("IVA");
    expect(finalizarTrimestre(b.id, "iva").carpeta).not.toMatch(/^iva$/i);
  });
  test("nuevo trimestre", () => {
    T1();
    expect(periodoPropuesto()).toEqual({ anio: 2026, numero: 2 });
    expect(() => T1()).toThrow(/Ya tienes creado/);
  });
  test("nombres de carpeta seguros", () => {
    expect(nombreSeguro("../../etc")).toBe("..-..-etc");
    expect(nombreSeguro("..")).toBe("sin nombre");
    expect(nombreSeguro("CON")).toBe("CON_");
  });
});

describe("Excel", () => {
  test("fórmulas, valores y textos que nunca son fórmulas", () => {
    const t = T1();
    importarFactura(null, {
      datos: { ...base, nombre: '=HYPERLINK("http://malo")' },
      trimestreId: t.id,
    });
    const x = unzipSync(crearExcel(t, NEGOCIO, facturasDe(t.id)));
    const resumen = strFromU8(x["xl/worksheets/sheet1.xml"]);
    const soportado = strFromU8(x["xl/worksheets/sheet3.xml"]);
    expect(resumen).toContain("<f>B4-B5</f><v>-21</v>");
    expect(soportado).toContain("<f>SUM(G5:G5)</f><v>21</v>");
    expect(soportado).toContain(
      '<t xml:space="preserve">=HYPERLINK(&quot;http://malo&quot;)</t>',
    );
    expect(soportado).not.toMatch(/<f>=?HYPERLINK/);
  });
  test("columnas y fechas", () => {
    expect([0, 25, 26, 51, 52].map(columna)).toEqual([
      "A",
      "Z",
      "AA",
      "AZ",
      "BA",
    ]);
    expect(serie("2026-01-01")).toBe(46023);
  });
});

describe("lector con IA", () => {
  const respuesta: Respuesta = {
    es_factura: true,
    varias_facturas: false,
    emisor: { nombre: "Papelería Central, S.A.", nif: "A-58818501" },
    receptor: { nombre: "Marina Soler", nif: "12345678-Z" },
    numero: " F-9 ",
    fecha: "2026-01-20",
    lineas: [{ base: 10.05, tipo: 21, cuota: 2.11 }],
    recargo: null,
    retencion: -1.5,
    total: 12.16,
    categoria: null,
    otra_moneda: false,
    dudas: ["fecha"],
  };
  const cliente = (
    estado: number,
    cuerpo: object,
    visto: { body?: Record<string, unknown>; headers?: Headers } = {},
  ) =>
    new Anthropic({
      apiKey: "prueba",
      maxRetries: 0,
      fetch: async (_url, init) => {
        visto.body = JSON.parse(String(init!.body));
        visto.headers = new Headers(init!.headers as HeadersInit);
        return new Response(JSON.stringify(cuerpo), {
          status: estado,
          headers: { "content-type": "application/json" },
        });
      },
    });
  const mensaje = (texto: string, stop_reason = "end_turn") => ({
    id: "m",
    type: "message",
    role: "assistant",
    model: "x",
    stop_reason,
    stop_sequence: null,
    content: [{ type: "text", text: texto }],
    usage: { input_tokens: 1, output_tokens: 1 },
  });
  const pdf = { contenido: Buffer.from("%PDF-1"), mime: "application/pdf" };

  test("envía el documento y devuelve los datos normalizados", async () => {
    const visto: { body?: Record<string, unknown>; headers?: Headers } = {};
    const r = await leerConIa(
      pdf,
      NEGOCIO,
      cliente(200, mensaje(JSON.stringify(respuesta)), visto),
    );
    expect(r.datos).toMatchObject({
      tipo: "recibida",
      nif: "A58818501",
      numero: "F-9",
      lineas: [{ base: 1005, tipo: 2100, cuota: 211 }],
      retencion: 150,
      total: 1216,
    });
    expect(r.lectura.dudas).toEqual(["fecha"]);
    expect(visto.body).toMatchObject({
      model: "claude-opus-5-6",
      fallbacks: "default",
      output_config: { format: { type: "json_schema" } },
    });
    expect(visto.headers!.get("anthropic-beta")).toContain(
      "server-side-fallback-2026-07-01",
    );
    expect(JSON.stringify(visto.body)).toContain(
      '"media_type":"application/pdf"',
    );
  });
  test.each([
    [
      401,
      { type: "error", error: { type: "authentication_error", message: "x" } },
      /clave de la IA/,
    ],
    [
      429,
      { type: "error", error: { type: "rate_limit_error", message: "x" } },
      /demasiadas peticiones/,
    ],
    [
      400,
      {
        type: "error",
        error: {
          type: "invalid_request_error",
          message: "Your credit balance is too low",
        },
      },
      /saldo/,
    ],
    [
      400,
      {
        type: "error",
        error: { type: "invalid_request_error", message: "bad pdf" },
      },
      /no admite este archivo/,
    ],
    [
      500,
      { type: "error", error: { type: "api_error", message: "x" } },
      /lectura ha fallado/,
    ],
    [
      200,
      mensaje("{", "schema_enforcement_failed"),
      /lectura ha fallado|no ha podido leer/,
    ],
    [200, mensaje("", "refusal"), /lectura ha fallado|no ha podido leer/],
  ])("explica el fallo %s", async (estado, cuerpo, texto) => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    await expect(
      leerConIa(pdf, NEGOCIO, cliente(estado, cuerpo)),
    ).rejects.toThrow(texto);
  });
  test("decide el tipo por NIF, por nombre o lo deja en duda", () => {
    const yo = { nombre: "Marina Soler Vidal", nif: "" };
    const otro = { nombre: "Otro SL", nif: "B12345674" };
    expect(
      decidirTipo({ nombre: "", nif: "12345678Z" }, otro, NEGOCIO),
    ).toEqual({ tipo: "emitida", seguro: true });
    expect(decidirTipo(yo, otro, NEGOCIO)).toEqual({
      tipo: "emitida",
      seguro: true,
    });
    // Un ticket no dice quién compra, pero sí quién vende.
    expect(decidirTipo(otro, { nombre: "", nif: "" }, NEGOCIO)).toEqual({
      tipo: "recibida",
      seguro: true,
    });
    expect(decidirTipo(otro, { nombre: "Tercero", nif: "" }, NEGOCIO)).toEqual({
      tipo: "recibida",
      seguro: false,
    });
  });
  test("un abono conserva los signos y lo raro se avisa", () => {
    const r = interpretar(
      {
        ...respuesta,
        es_factura: false,
        varias_facturas: true,
        total: -12.16,
        retencion: 1.5,
        fecha: "2026-13-40",
        lineas: [{ base: -10, tipo: 21, cuota: -2.1 }],
      },
      NEGOCIO,
    );
    expect(r.datos).toMatchObject({
      retencion: -150,
      total: -1216,
      fecha: "",
      lineas: [{ base: -1000, cuota: -210 }],
    });
    expect(r.lectura.avisos).toHaveLength(2);
  });
});

describe("acceso y copias", () => {
  test("sesión", () => {
    const s = crearSesion();
    expect(sesionValida(s)).toBe(true);
    expect(sesionValida(s, Date.now() + 31 * 86_400_000)).toBe(false);
    expect(
      sesionValida(`${Number(s.split(".")[0]) + 1}.${s.split(".")[1]}`),
    ).toBe(false);
    expect(sesionValida("x.y")).toBe(false);
    expect(contrasenaCorrecta("clave")).toBe(true);
    expect(contrasenaCorrecta("clavE")).toBe(false);
    vi.stubEnv("PANEL_PASSWORD", "otra");
    expect(sesionValida(s)).toBe(false);
    vi.stubEnv("PANEL_PASSWORD", "");
    expect(contrasenaCorrecta("")).toBe(false);
    expect(permitido("x", 1, 1000)).toBe(true);
    expect(permitido("x", 1, 1000)).toBe(false);
  });
  test("la primera persona crea la contraseña; después hay que saberla", () => {
    vi.stubEnv("PANEL_PASSWORD", "");
    // Con datos y sin contraseña no se deja crear una.
    expect(modoAcceso()).toBe("falta");
    db().exec("DELETE FROM ajustes");
    expect(modoAcceso()).toBe("crear");
    expect(() => guardarContrasena("corta")).toThrow(/al menos 8/);
    guardarContrasena("una clave larga");
    expect(modoAcceso()).toBe("guardada");
    expect(ajuste("contrasena")).not.toContain("larga");
    expect(contrasenaCorrecta("una clave larga")).toBe(true);
    expect(contrasenaCorrecta("una clave larg")).toBe(false);
    expect(contrasenaCorrecta("")).toBe(false);
    const s = crearSesion();
    expect(sesionValida(s)).toBe(true);
    guardarContrasena("otra clave larga");
    expect(sesionValida(s)).toBe(false);
    // PANEL_PASSWORD manda: permite volver a entrar si se olvida.
    vi.stubEnv("PANEL_PASSWORD", "rescate");
    expect(contrasenaCorrecta("rescate")).toBe(true);
    expect(contrasenaCorrecta("otra clave larga")).toBe(false);
  });
  test("el negocio de ejemplo se carga entero y se borra sin dejar rastro", () => {
    expect(() => cargarEjemplo()).toThrow(/ya tiene datos/);
    expect(() => borrarEjemplo()).toThrow(/no es el de ejemplo/);
    db().exec("DELETE FROM ajustes");
    const { trimestreId } = cargarEjemplo();
    expect(listarTrimestres().map((t) => t.estado)).toEqual([
      "abierto",
      "cerrado",
      "cerrado",
    ]);
    const estados = facturasDe(trimestreId).map((f) => f.estado);
    expect(estados.filter((e) => e === "leyendo")).toHaveLength(5);
    expect(estados.filter((e) => e === "importada").length).toBeGreaterThan(5);
    borrarEjemplo();
    expect(listarTrimestres()).toEqual([]);
    expect(negocio()).toBeNull();
    expect(fs.readdirSync(path.join(dir, "documentos"))).toEqual([]);
    expect(fs.readdirSync(path.join(dir, "trimestres"))).toEqual([]);
  });
  test("copias diarias y copia completa", async () => {
    subirFactura(T1().id, "a.pdf", ejemplo("emitida-web.pdf"));
    for (let d = 1; d <= 16; d++)
      await copiaDiaria(new Date(Date.UTC(2026, 0, d)));
    expect(listarCopias()).toHaveLength(14);
    expect(listarCopias()[0]).toBe("facturas-2026-01-16.db");
    const nombres = (await copiaCompleta()).map((e) => e.nombre);
    expect(nombres[0]).toBe("facturas.db");
    expect(nombres[1]).toMatch(/^documentos\/.+\.pdf$/);
  });

  test("la copia completa se restaura en otra instalación y nunca pisa datos", async () => {
    const t = crearTrimestre({ anio: 2026, numero: 1 });
    const { id } = subirFactura(
      t.id,
      "emitida-web.pdf",
      ejemplo("emitida-web.pdf"),
    );
    atenderCola();
    await vi.waitFor(() => expect(factura(id).estado).toBe("por_revisar"), {
      timeout: 15_000,
    });
    const zip = new Uint8Array(
      await new Response(zipEnStreaming(await copiaCompleta())).arrayBuffer(),
    );
    expect(() => restaurarCopia(zip)).toThrow("ya tiene datos");

    cerrarDb();
    const otra = path.join(dir, "otra");
    vi.stubEnv("DATA_DIR", otra);
    guardarAjuste("secreto_sesion", "el-de-esta");
    expect(() => restaurarCopia(new Uint8Array([1, 2, 3]))).toThrow(
      "no es una copia",
    );
    const malo = zipSync({
      "facturas.db": new Uint8Array(10),
      "documentos/../../fuera.txt": new Uint8Array(1),
    });
    expect(() => restaurarCopia(malo)).toThrow("no es una copia");
    expect(() =>
      restaurarCopia(zipSync({ "facturas.db": new Uint8Array(10) })),
    ).toThrow("no es una copia");

    expect(restaurarCopia(zip)).toEqual({ facturas: 1 });
    expect(factura(id).datos.numero).toBe("2026-001");
    expect(fs.existsSync(rutaDocumento(factura(id).archivo!))).toBe(true);
    expect(ajuste("secreto_sesion")).toBe("el-de-esta");
  });

  test("scripts/restaurar.mjs vuelve a la copia de otro día al reiniciar", async () => {
    await copiaDiaria(new Date("2026-03-14T10:00:00Z"));
    crearTrimestre({ anio: 2026, numero: 1 });
    cerrarDb();
    const salida = execFileSync(
      process.execPath,
      ["scripts/restaurar.mjs", "2026-03-14"],
      { env: { ...process.env, DATA_DIR: dir }, encoding: "utf8" },
    );
    expect(salida).toContain("Reinicia");
    expect(listarTrimestres()).toHaveLength(0);
    expect(fs.readdirSync(dir).some((f) => /\.antes-/.test(f))).toBe(true);
  });
});
