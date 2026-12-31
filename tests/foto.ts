import path from "node:path";
import { createCanvas, GlobalFonts, type Canvas } from "@napi-rs/canvas";
import type { Inventada } from "./facturas-al-azar";

// La letra viene con la aplicación: así la foto es igual en cualquier equipo.
GlobalFonts.registerFromPath(
  path.resolve("src/app/fonts/instrument-sans.woff2"),
  "Prueba",
);
const E = 2.6;
type Pincel = ReturnType<Canvas["getContext"]>;

function lienzo(
  w: number,
  h: number,
  fondo: string,
  pinta: (x: Pincel) => void,
) {
  const c = createCanvas(Math.round(w), Math.round(h));
  const x = c.getContext("2d");
  x.fillStyle = fondo;
  x.fillRect(0, 0, w, h);
  pinta(x);
  return c;
}
/** La factura impresa en papel blanco. */
function papel(f: Inventada, letra: string) {
  const trozos = f.trozos.filter((t) => t.pagina === 1);
  const alto = Math.max(...trozos.map((t) => t.y)) + 40;
  return lienzo(
    (f.diseno === "ticket" ? 330 : 640) * E,
    alto * E,
    "#fff",
    (x) => {
      x.fillStyle = "#1a1a1a";
      for (const t of trozos) {
        x.font = `${t.alto * E}px "${letra}"`;
        x.fillText(t.texto, t.x * E, t.y * E);
      }
    },
  );
}
const escalar = (c: Canvas, k: number, w = c.width * k, h = c.height * k) =>
  lienzo(w, h, "#fff", (x) => x.drawImage(c, 0, 0, w, h));
const girar = (
  c: Canvas,
  grados: number,
  fondo: string,
  w: number,
  h: number,
) =>
  lienzo(w, h, fondo, (x) => {
    x.translate(w / 2, h / 2);
    x.rotate((grados * Math.PI) / 180);
    x.drawImage(c, -c.width / 2, -c.height / 2);
  });
const enMesa = (c: Canvas) =>
  girar(c, 3, "#6b5a48", c.width * 1.12, c.height * 1.1);
function sombra(c: Canvas) {
  const x = c.getContext("2d");
  const g = x.createLinearGradient(0, 0, c.width, c.height * 0.7);
  g.addColorStop(0, "rgba(0,0,0,.62)");
  g.addColorStop(0.6, "rgba(0,0,0,.15)");
  g.addColorStop(1, "rgba(0,0,0,.35)");
  x.fillStyle = g;
  x.fillRect(0, 0, c.width, c.height);
  return c;
}
function dobleces(c: Canvas) {
  const x = c.getContext("2d");
  for (let i = 0; i < 9; i++) {
    x.strokeStyle = `rgba(60,50,40,${0.12 + 0.03 * (i % 4)})`;
    x.lineWidth = 5 + (i % 6);
    x.beginPath();
    x.moveTo(0, (c.height * (i + 0.5)) / 9);
    x.lineTo(c.width, (c.height * (((i * 5) % 9) + 0.5)) / 9);
    x.stroke();
  }
  return c;
}
function grano(c: Canvas) {
  const x = c.getContext("2d");
  const im = x.getImageData(0, 0, c.width, c.height);
  let a = 7;
  for (let i = 0; i < im.data.length; i += 4) {
    a = (a * 1103515245 + 12345) & 0x7fffffff;
    const r = ((a >> 16) % 90) - 45;
    for (let k = 0; k < 3; k++) im.data[i + k] += r;
  }
  x.putImageData(im, 0, 0);
  return c;
}

/** Diez maneras de estropear una foto. */
export const EFECTOS: Record<string, (c: Canvas) => Canvas> = {
  limpia: (c) => c,
  torcida: enMesa,
  "con sombra": sombra,
  borrosa: (c) => escalar(escalar(c, 0.55), 1, c.width, c.height),
  "muy comprimida": (c) => c,
  pequeña: (c) => escalar(c, 0.42),
  tumbada: (c) => girar(c, 90, "#fff", c.height, c.width),
  "con grano": grano,
  arrugada: (c) => dobleces(enMesa(c)),
  "torcida y oscura": (c) => sombra(enMesa(c)),
};
export const fotografiar = (f: Inventada, efecto: string, letra = "Prueba") =>
  EFECTOS[efecto](papel(f, letra)).encode(
    "jpeg",
    efecto === "muy comprimida" ? 18 : 80,
  );
