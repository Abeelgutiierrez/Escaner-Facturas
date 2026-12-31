import { randomBytes } from "node:crypto";
import fs from "node:fs";
import { afterAll, describe, expect, test, vi } from "vitest";
import { createCanvas } from "@napi-rs/canvas";
import { ErrorUsuario } from "@/server/errores";
import { leer } from "@/server/lector";
import { apagarOcr } from "@/server/lector-local";

vi.stubEnv("LECTOR", "local");
vi.mock("@/server/fiscal", () => ({
  esPremium: () => false,
  perfil: () => ({}),
}));
afterAll(apagarOcr);
const YO = { nombre: "Marina Soler Vidal", nif: "12345678Z" };

/** Un PDF mínimo hecho a mano, con el texto de cada página. */
function pdf(paginas: string[][], extra = "") {
  const obj: string[] = [];
  const n = paginas.length;
  obj.push("<</Type/Catalog/Pages 2 0 R>>");
  obj.push(
    `<</Type/Pages/Count ${n}/Kids[${paginas.map((_, i) => `${4 + i * 2} 0 R`).join(" ")}]>>`,
  );
  obj.push(
    "<</Type/Font/Subtype/Type1/BaseFont/Helvetica/Encoding/WinAnsiEncoding>>",
  );
  paginas.forEach((r, i) => {
    const s = r
      .map((t, k) => {
        const [izq, der] = t.split("|");
        const y = 780 - k * 18;
        const pon = (x: number, v: string) =>
          `BT /F1 11 Tf ${x} ${y} Td (${v.trim().replace(/[()\\]/g, "\\$&")}) Tj ET`;
        return pon(40, izq) + (der ? `\n${pon(330, der)}` : "");
      })
      .join("\n");
    obj.push(
      `<</Type/Page/Parent 2 0 R/MediaBox[0 0 595 842]/Resources<</Font<</F1 3 0 R>>>>/Contents ${5 + i * 2} 0 R>>`,
      `<</Length ${s.length}>>stream\n${s}\nendstream`,
    );
  });
  let doc = "%PDF-1.4\n";
  const xref = obj.map((o, i) => {
    const p = doc.length;
    doc += `${i + 1} 0 obj\n${o}\nendobj\n`;
    return `${String(p).padStart(10, "0")} 00000 n \n`;
  });
  const p = doc.length;
  doc += `xref\n0 ${obj.length + 1}\n0000000000 65535 f \n${xref.join("")}trailer<</Size ${obj.length + 1}/Root 1 0 R${extra}>>\nstartxref\n${p}\n%%EOF`;
  return Buffer.from(doc, "latin1");
}
const CABEZA = [
  "Suministros Olmo SL",
  "NIF: B12345674",
  "Factura n.: A-77",
  "Fecha: 05/03/2026",
  "Cliente",
  "Marina Soler Vidal",
  "NIF: 12345678Z",
];
const PIE = [
  "Base imponible | 1.000,00",
  "IVA 21% | 210,00",
  "TOTAL | 1.210,00",
];
const buena = pdf([[...CABEZA, ...PIE]]);
const leerPdf = (contenido: Buffer) =>
  leer({ contenido, mime: "application/pdf" }, YO);
const imagen = async (w: number, h: number, color: string) => {
  const c = createCanvas(w, h);
  const x = c.getContext("2d");
  x.fillStyle = color;
  x.fillRect(0, 0, w, h);
  return { contenido: await c.encode("jpeg"), mime: "image/jpeg" };
};

describe("archivos difíciles", () => {
  test("el PDF de control se lee entero", async () => {
    const { datos, lectura } = await leerPdf(buena);
    expect(lectura.dudas).toEqual([]);
    expect(datos).toMatchObject({
      tipo: "recibida",
      nif: "B12345674",
      numero: "A-77",
      fecha: "2026-03-05",
      total: 121000,
    });
  });

  test.each([
    ["cortado por la mitad", buena.subarray(0, buena.length >> 1)],
    [
      "con basura dentro",
      Buffer.concat([buena.subarray(0, 200), randomBytes(3000)]),
    ],
    ["solo la cabecera", Buffer.from("%PDF-1.7\n")],
    ["sin páginas", pdf([])],
    [
      "protegido con contraseña",
      pdf(
        [[...CABEZA, ...PIE]],
        `/ID[<${"ab".repeat(16)}><${"ab".repeat(16)}>]/Encrypt<</Filter/Standard/V 1/R 2/P -4/O<${"11".repeat(32)}>/U<${"22".repeat(32)}>>>`,
      ),
    ],
  ])("PDF %s: se explica y no se cae", { timeout: 60_000 }, async (_, b) => {
    const e = await leerPdf(b).then(
      (r) => r,
      (x) => x,
    );
    // O se dice qué pasa, o lo que se haya podido salvar queda como dudoso.
    if (e instanceof Error) expect(e).toBeInstanceOf(ErrorUsuario);
    else
      expect(e.lectura.dudas.length + e.lectura.avisos.length).toBeGreaterThan(
        0,
      );
  });

  test("el de contraseña dice que tiene contraseña", async () => {
    const b = pdf(
      [CABEZA],
      `/ID[<${"ab".repeat(16)}><${"ab".repeat(16)}>]/Encrypt<</Filter/Standard/V 1/R 2/P -4/O<${"11".repeat(32)}>/U<${"22".repeat(32)}>>>`,
    );
    await expect(leerPdf(b)).rejects.toThrow(/contraseña/);
  });

  test("una factura de 60 páginas con el total en la última", async () => {
    const relleno = Array.from({ length: 58 }, (_, i) => [
      `Detalle de la hoja ${i + 2}: consumo del mes sin ningun importe`,
    ]);
    const t0 = Date.now();
    const { datos } = await leerPdf(pdf([CABEZA, ...relleno, PIE]));
    expect(datos.total).toBe(121000);
    expect(Date.now() - t0).toBeLessThan(15_000);
  });

  test("dos facturas en el mismo PDF: avisa", async () => {
    const otra = [...CABEZA, ...PIE].map((t) => t.replace("A-77", "A-78"));
    const { lectura } = await leerPdf(pdf([[...CABEZA, ...PIE], otra]));
    expect(lectura.avisos.join()).toMatch(/varias facturas/);
  });

  test.each([
    ["en blanco", 1200, 1600, "#fff"],
    ["negra", 1200, 1600, "#000"],
    ["de un punto", 1, 1, "#fff"],
    ["larguísima y estrecha", 20, 6000, "#fff"],
    ["de 48 megapíxeles", 8000, 6000, "#fff"],
  ])("foto %s", { timeout: 90_000 }, async (_, w, h, color) => {
    await expect(leer(await imagen(w, h, color), YO)).rejects.toBeInstanceOf(
      ErrorUsuario,
    );
  });

  test(
    "una foto cortada a medias no tira el servidor",
    { timeout: 60_000 },
    async () => {
      const b = fs.readFileSync("ejemplos/negocio/comida-12.jpg");
      const r = await leer(
        { contenido: b.subarray(0, b.length >> 1), mime: "image/jpeg" },
        YO,
      ).catch((e) => e);
      if (r instanceof Error) expect(r).toBeInstanceOf(ErrorUsuario);
      else expect(r.lectura.dudas.length).toBeGreaterThan(0);
    },
  );

  test("doce a la vez: cada una con sus datos", async () => {
    const r = await Promise.all(
      Array.from({ length: 12 }, (_, i) =>
        leerPdf(
          pdf([
            [...CABEZA, ...PIE].map((t) => t.replace("A-77", `A-${100 + i}`)),
          ]),
        ),
      ),
    );
    expect(r.map((x) => x.datos.numero)).toEqual(
      Array.from({ length: 12 }, (_, i) => `A-${100 + i}`),
    );
  });
});
