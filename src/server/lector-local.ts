import path from "node:path";
import {
  createCanvas,
  loadImage,
  type Canvas,
  type Image,
} from "@napi-rs/canvas";
import type { Worker } from "tesseract.js";
import {
  leerTexto,
  unirLecturas,
  type Conocido,
  type TextoLeido,
  type Trozo,
} from "@/domain/texto-factura";
import { normalizarNif } from "@/domain/nif";
import { ErrorUsuario } from "./errores";

/**
 * Lectura gratuita, dentro de este servidor: PDF.js saca el texto de los PDF y
 * Tesseract reconoce el de las fotos y los escaneos. Nada sale a internet.
 */
const MAX_PAGINAS = 5;
/** Cada pasada sobre una foto ve bien cosas distintas; se para en cuanto no quedan dudas. */
const PASADAS = [
  { lado: 1600, igualar: false },
  { lado: 2200, igualar: true },
  { lado: 2200, igualar: false },
];
type Pasada = (typeof PASADAS)[number];
const LADO_PDF = 2200;
/** Por debajo de esta seguridad (de 0 a 100), una palabra puede estar mal leída. */
const SEGURA = 80;
/** El texto del margen se guarda como si fuera otra página. */
const MARGEN = 100;
const REPOSO = 60_000;

export async function leerLocal(
  contenido: Buffer,
  mime: string,
  negocio: Conocido,
  conocidos: Conocido[] = [],
): Promise<TextoLeido> {
  const lecturas: TextoLeido[] = [];
  let hayTexto = false;
  // En un PDF con texto, dibujarlo y reconocerlo solo ayuda si el NIF o el total
  // están dentro de una imagen (un logotipo o un pie de página).
  const falta = () =>
    !lecturas.length ||
    lecturas.every(
      (l) =>
        l.total === null ||
        ![l.emisor, l.receptor].some(
          (p) => p.nif && normalizarNif(p.nif) !== normalizarNif(negocio.nif),
        ),
    );
  for await (const texto of textos(contenido, mime, falta)) {
    hayTexto ||= texto.length > 0;
    if (texto.length) lecturas.push(leerTexto(texto, negocio, conocidos));
    if (lecturas.some((l) => !l.dudas.length)) break;
  }
  if (!hayTexto) throw new ErrorUsuario(ILEGIBLE);
  return unirLecturas(lecturas);
}
const ILEGIBLE =
  "No se distingue ningún texto. Haz otra foto con más luz y la factura entera, o rellena los datos a mano.";

const CON_CLAVE =
  "Este PDF tiene contraseña. Ábrelo, guárdalo sin ella y vuelve a subirlo.";

/** El texto de un PDF o, si es una imagen, el de cada pasada de reconocimiento. */
async function* textos(
  contenido: Buffer,
  mime: string,
  falta: () => boolean,
): AsyncGenerator<Trozo[]> {
  let paginas: { imagen: Lienzo; pagina: number }[];
  let texto: Trozo[] = [];
  if (mime === "application/pdf")
    ({ paginas, texto } = await abrirPdf(contenido));
  else paginas = [{ imagen: await loadImage(contenido), pagina: 1 }];
  if (!paginas.length) {
    yield texto;
    if (!falta()) return;
    const { paginas: dibujadas } = await abrirPdf(contenido, true);
    const salida: Trozo[] = [];
    for (const { imagen, pagina } of dibujadas)
      salida.push(
        ...(await textoDeImagen(imagen, pagina, PASADAS[2], 0)).trozos,
      );
    return yield salida;
  }
  const giros = new Map<number, Giro>();
  for (const pasada of PASADAS) {
    const salida = [...texto];
    for (const { imagen, pagina } of paginas) {
      const r = await textoDeImagen(imagen, pagina, pasada, giros.get(pagina));
      giros.set(pagina, r.giro);
      salida.push(...r.trozos);
    }
    yield salida;
  }
}

/** Con «dibujar», la primera página se trata como una foto aunque tenga texto. */
async function abrirPdf(contenido: Buffer, dibujar = false) {
  const { getDocument } = await import("pdfjs-dist/legacy/build/pdf.mjs");
  const tarea = getDocument({
    data: new Uint8Array(contenido),
    verbosity: 0,
    // Con las tipografías incrustadas basta; las demás se dibujan con las del sistema.
    useSystemFonts: true,
  });
  try {
    const doc = await tarea.promise.catch((e: Error) => {
      if (e.name === "PasswordException") throw new ErrorUsuario(CON_CLAVE);
      throw e;
    });
    const texto: Trozo[] = [];
    const paginas: { imagen: Lienzo; pagina: number }[] = [];
    // En una factura muy larga, los datos están al principio y el total al final.
    const hasta = dibujar ? 1 : MAX_PAGINAS;
    const leidas = Array.from(
      { length: Math.min(doc.numPages, hasta) },
      (_, i) =>
        !dibujar && doc.numPages > hasta && i >= hasta - 2
          ? doc.numPages - (hasta - 1 - i)
          : i + 1,
    );
    for (const n of leidas) {
      const pagina = await doc.getPage(n);
      const alto = pagina.getViewport({ scale: 1 }).height;
      const { items } = await pagina.getTextContent();
      const escritos = items.filter((i) => "str" in i);
      // El texto en vertical del margen (registro mercantil y CIF) va aparte,
      // para que no se mezcle con los renglones que cruza.
      const vertical = (t: number[]) => Math.abs(t[1]) > Math.abs(t[0]);
      const margen = escritos
        .filter((i) => i.str.trim() && vertical(i.transform))
        .sort(
          (a, b) =>
            a.transform[4] - b.transform[4] || a.transform[5] - b.transform[5],
        )
        .map((i) => i.str.trim())
        .join(" ");
      if (margen.length > 20)
        texto.push({
          texto: margen,
          x: 0,
          y: 0,
          ancho: margen.length,
          alto: 1,
          pagina: n + MARGEN,
        });
      const trozos = escritos.flatMap((i) =>
        i.str.trim() && !vertical(i.transform)
          ? [
              {
                texto: i.str,
                x: i.transform[4],
                y: alto - i.transform[5],
                ancho: i.width,
                alto: Math.hypot(i.transform[2], i.transform[3]) || 10,
                pagina: n,
              },
            ]
          : [],
      );
      // Un PDF escaneado es una foto dentro de un PDF: no tiene texto.
      if (!dibujar && trozos.reduce((s, t) => s + t.texto.length, 0) > 40) {
        texto.push(...trozos);
        continue;
      }
      const v1 = pagina.getViewport({ scale: 1 });
      const viewport = pagina.getViewport({
        scale: LADO_PDF / Math.max(v1.width, v1.height),
      });
      const c = createCanvas(
        Math.ceil(viewport.width),
        Math.ceil(viewport.height),
      );
      await pagina.render({
        canvas: c as unknown as HTMLCanvasElement,
        viewport,
      }).promise;
      paginas.push({ imagen: c, pagina: n });
    }
    return { texto, paginas };
  } finally {
    await tarea.destroy();
  }
}

type Lienzo = Canvas | Image;
type Giro = 0 | 90 | 180 | 270;

function preparar(imagen: Lienzo, { lado, igualar }: Pasada, giro: Giro) {
  // Ampliar mucho una imagen pequeña no la hace más legible.
  const e = Math.min(lado / Math.max(imagen.width, imagen.height), 2.5);
  const w = Math.max(1, Math.round(imagen.width * e));
  const h = Math.max(1, Math.round(imagen.height * e));
  const tumbado = giro === 90 || giro === 270;
  const c = createCanvas(tumbado ? h : w, tumbado ? w : h);
  const x = c.getContext("2d");
  x.translate(c.width / 2, c.height / 2);
  x.rotate((giro * Math.PI) / 180);
  x.drawImage(imagen, -w / 2, -h / 2, w, h);
  if (igualar) igualarLuz(c);
  return c;
}

/** Quita sombras: divide cada punto por el tono del papel que lo rodea. */
function igualarLuz(c: Canvas) {
  const { width: w, height: h } = c;
  const x = c.getContext("2d");
  const imagen = x.getImageData(0, 0, w, h);
  const p = imagen.data;
  const gris = new Uint8ClampedArray(w * h);
  for (let i = 0; i < gris.length; i++)
    gris[i] = 0.3 * p[i * 4] + 0.59 * p[i * 4 + 1] + 0.11 * p[i * 4 + 2];
  const lado = Math.max(8, Math.round(Math.max(w, h) / 40));
  const cols = Math.ceil(w / lado);
  const filas = Math.ceil(h / lado);
  const papel = new Float32Array(cols * filas);
  for (let j = 0; j < filas; j++)
    for (let i = 0; i < cols; i++) {
      const v: number[] = [];
      for (let y = j * lado; y < Math.min(h, (j + 1) * lado); y += 3)
        for (let q = i * lado; q < Math.min(w, (i + 1) * lado); q += 3)
          v.push(gris[y * w + q]);
      v.sort((a, b) => a - b);
      papel[j * cols + i] = Math.max(20, v[Math.floor(v.length * 0.9)]);
    }
  const entre = (v: number, max: number) => Math.max(0, Math.min(max, v));
  for (let y = 0; y < h; y++) {
    const fy = entre(y / lado - 0.5, filas - 1);
    const j = Math.floor(fy);
    const j2 = Math.min(filas - 1, j + 1);
    for (let q = 0; q < w; q++) {
      const fx = entre(q / lado - 0.5, cols - 1);
      const i = Math.floor(fx);
      const i2 = Math.min(cols - 1, i + 1);
      const arriba =
        papel[j * cols + i] * (1 - fx + i) + papel[j * cols + i2] * (fx - i);
      const abajo =
        papel[j2 * cols + i] * (1 - fx + i) + papel[j2 * cols + i2] * (fx - i);
      const k = (y * w + q) * 4;
      p[k] =
        p[k + 1] =
        p[k + 2] =
          (gris[y * w + q] / (arriba * (1 - fy + j) + abajo * (fy - j))) * 245;
    }
  }
  x.putImageData(imagen, 0, 0);
}

async function textoDeImagen(
  imagen: Lienzo,
  pagina: number,
  pasada: Pasada,
  giro?: Giro,
) {
  const leer = async (g: Giro) => ({
    ...(await reconocer(preparar(imagen, pasada, g), pagina)),
    giro: g,
  });
  let mejor = await leer(giro ?? 0);
  // Foto tumbada o del revés: casi no se reconocen palabras. Se prueba a girarla.
  if (giro === undefined)
    for (const g of [90, 270, 180] as const) {
      if (mejor.puntos >= 8) break;
      const otra = await leer(g);
      if (otra.puntos > mejor.puntos) mejor = otra;
    }
  return mejor;
}

/** Palabras seguras que tiene un texto: sirve para saber si la foto está derecha. */
async function reconocer(c: Canvas, pagina: number) {
  const imagen = await c.encode("png");
  const { data } = await conOcr((w) =>
    w.recognize(imagen, {}, { text: false, blocks: true }),
  );
  const palabras = (data.blocks ?? [])
    .flatMap((b) => b.paragraphs)
    .flatMap((p) => p.lines)
    .flatMap((l) => {
      // La foto puede estar algo inclinada: se usa la línea base para enderezar el renglón.
      const { x0, y0, x1, y1 } = l.baseline;
      const inclinacion = x1 > x0 ? (y1 - y0) / (x1 - x0) : 0;
      const alto = l.rowAttributes?.rowHeight || l.bbox.y1 - l.bbox.y0;
      return l.words.map((w) => ({
        confianza: w.confidence,
        inclinacion,
        texto: w.text,
        x: w.bbox.x0,
        y: y0 + (w.bbox.x0 - x0) * inclinacion,
        ancho: w.bbox.x1 - w.bbox.x0,
        alto,
        pagina,
      }));
    })
    .filter((w) => w.confianza > 25);
  const giros = palabras.map((p) => p.inclinacion).sort((a, b) => a - b);
  const giro = giros[giros.length >> 1] ?? 0;
  return {
    puntos: palabras.filter(
      (p) => p.confianza > 75 && /[\p{L}\d]{3}/u.test(p.texto),
    ).length,
    trozos: palabras.map(({ texto, x, y, ancho, alto, confianza }) => ({
      flojo: confianza < SEGURA,
      texto,
      x: x + y * giro,
      y: y - x * giro,
      ancho,
      alto,
      pagina,
    })),
  };
}

/* ── Un solo Tesseract, que se apaga cuando no se usa para liberar memoria ─ */

const memoria = globalThis as unknown as {
  anaxOcr?: {
    cola: Promise<unknown>;
    worker?: Promise<Worker>;
    apagar?: NodeJS.Timeout;
  };
};
const ocr = (memoria.anaxOcr ??= { cola: Promise.resolve() });

async function arrancar() {
  const { createWorker, PSM } = await import("tesseract.js");
  const w = await createWorker("spa", 1, {
    langPath: path.join(
      process.cwd(),
      "node_modules/@tesseract.js-data/spa/4.0.0_best_int",
    ),
    cacheMethod: "none",
    errorHandler: (e) => console.error("[ocr]", e),
  });
  // Un solo bloque: no se salta los renglones cortos de un ticket.
  await w.setParameters({ tessedit_pageseg_mode: PSM.SINGLE_BLOCK });
  return w;
}
function conOcr<T>(usar: (w: Worker) => Promise<T>): Promise<T> {
  const turno = ocr.cola.then(async () => {
    clearTimeout(ocr.apagar);
    let limite: NodeJS.Timeout | undefined;
    try {
      const w = await (ocr.worker ??= arrancar());
      return await Promise.race([
        usar(w),
        new Promise<never>((_, no) => {
          limite = setTimeout(
            () => no(new Error("OCR: tiempo agotado")),
            90_000,
          );
        }),
      ]);
    } catch (e) {
      await apagarOcr();
      throw e;
    } finally {
      clearTimeout(limite);
      ocr.apagar = setTimeout(() => void apagarOcr(), REPOSO);
      ocr.apagar.unref();
    }
  });
  ocr.cola = turno.catch(() => {});
  return turno;
}
export async function apagarOcr() {
  clearTimeout(ocr.apagar);
  const w = ocr.worker;
  ocr.worker = undefined;
  await w?.then((x) => x.terminate()).catch(() => {});
}
