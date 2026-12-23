/**
 * Crea las facturas de ejemplo de `ejemplos/` (empresas y personas ficticias).
 *   node scripts/facturas-ejemplo.mjs     (PW_CHANNEL=msedge usa el Edge del sistema)
 * Cada archivo lleva sus datos en un comentario final para que el modo
 * demostración (LECTOR=simulado) y las pruebas los lean sin llamar a la IA.
 */
import { chromium } from "@playwright/test";
import fs from "node:fs";

const YO = {
  nombre: "Marina Soler Vidal",
  nif: "12345678Z",
  dir: "Carrer de la Font 12, 08221 Terrassa",
};
const e = (n) =>
  n.toLocaleString("es-ES", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
    useGrouping: "always",
  }) + " €";
const f = (iso) => iso.split("-").reverse().join("/");

const FACTURAS = [
  {
    archivo: "emitida-web.pdf",
    color: "#0a5c4a",
    emisor: YO,
    receptor: {
      nombre: "Cafetería El Molino SL",
      nif: "B12345674",
      dir: "Rambla d'Ègara 40, Terrassa",
    },
    numero: "2026-001",
    fecha: "2026-01-14",
    conceptos: [
      ["Diseño de identidad visual", 900, 21],
      ["Carta y rótulos", 300, 21],
    ],
    irpf: 15,
  },
  {
    archivo: "emitida-tienda.pdf",
    color: "#0a5c4a",
    emisor: YO,
    receptor: {
      nombre: "Floristería Jara SL",
      nif: "B87654323",
      dir: "Calle Mayor 8, Igualada",
    },
    numero: "2026-002",
    fecha: "2026-02-20",
    conceptos: [["Tienda online, primera fase", 2400, 21]],
    irpf: 15,
  },
  {
    archivo: "recibida-material.pdf",
    color: "#a3341b",
    emisor: {
      nombre: "Papelería Central SA",
      nif: "A58818501",
      dir: "Av. Barcelona 101, Terrassa",
    },
    receptor: YO,
    numero: "F26/0318",
    fecha: "2026-01-22",
    conceptos: [
      ["Papel, tintas y carpetas", 86.4, 21],
      ["Libro de tipografía", 32, 4],
    ],
  },
  {
    archivo: "recibida-ordenador.pdf",
    color: "#2b3a8c",
    emisor: {
      nombre: "Informática Vallès SL",
      nif: "B65432106",
      dir: "Polígono Can Parellada, Terrassa",
    },
    receptor: YO,
    numero: "10442",
    fecha: "2026-02-03",
    conceptos: [
      ["Portátil 14 pulgadas", 1190, 21],
      ["Funda y adaptador", 48.5, 21],
    ],
  },
  {
    archivo: "recibida-restaurante.jpg",
    ticket: true,
    emisor: {
      nombre: "Restaurante La Plaça SCP",
      nif: "J61234563",
      dir: "Plaça Vella 3, Terrassa",
    },
    receptor: null,
    numero: "T-008812",
    fecha: "2026-03-05",
    conceptos: [["2 Menú de mediodía", 31.82, 10]],
  },
];

function datos(x) {
  const por = new Map();
  for (const [, base, tipo] of x.conceptos)
    por.set(tipo, (por.get(tipo) || 0) + base);
  const r2 = (n) => Math.round(n * 100 + 1e-6) / 100;
  const lineas = [...por].map(([tipo, base]) => ({
    base: r2(base),
    tipo,
    cuota: r2((base * tipo) / 100),
  }));
  const base = lineas.reduce((s, l) => s + l.base, 0);
  const retencion = x.irpf ? r2((base * x.irpf) / 100) : null;
  const total = r2(
    lineas.reduce((s, l) => s + l.base + l.cuota, 0) - (retencion || 0),
  );
  return {
    es_factura: true,
    varias_facturas: false,
    emisor: { nombre: x.emisor.nombre, nif: x.emisor.nif },
    receptor: {
      nombre: x.receptor?.nombre ?? null,
      nif: x.receptor?.nif ?? null,
    },
    numero: x.numero,
    fecha: x.fecha,
    lineas,
    recargo: null,
    retencion,
    total,
    dudas: x.ticket ? ["lineas"] : [],
  };
}

const pagina = (x, d) =>
  x.ticket
    ? `<style>body{margin:0;background:#8b7a66;padding:60px 90px}main{background:#fffef8;width:380px;padding:34px 30px;font:17px/1.5 "Courier New",monospace;color:#222;transform:rotate(-1.6deg);box-shadow:0 8px 26px #0006}h1{font-size:21px;text-align:center;margin:0}p{margin:6px 0;text-align:center}div{display:flex;justify-content:space-between}hr{border:0;border-top:2px dashed #999}</style>
    <main><h1>${x.emisor.nombre}</h1><p>${x.emisor.dir}<br>NIF ${x.emisor.nif}</p><hr><div><span>Ticket ${x.numero}</span><span>${f(x.fecha)}</span></div><hr>${x.conceptos.map(([c, b, t]) => `<div><span>${c}</span><span>${e(b * (1 + t / 100))}</span></div>`).join("")}<hr>${d.lineas.map((l) => `<div><span>Base ${l.tipo}%</span><span>${e(l.base)}</span></div><div><span>IVA ${l.tipo}%</span><span>${e(l.cuota)}</span></div>`).join("")}<div><b>TOTAL</b><b>${e(d.total)}</b></div><hr><p>IVA incluido<br>Gracias por su visita</p></main>`
    : `<style>body{font:14px/1.55 "Segoe UI",Arial,sans-serif;color:#222;margin:56px}header{display:flex;justify-content:space-between;border-bottom:4px solid ${x.color};padding-bottom:20px}h1{color:${x.color};margin:0;font-size:24px}h2{font-size:28px;margin:0;font-weight:300;text-align:right}section{margin:28px 0}table{width:100%;border-collapse:collapse}td,th{padding:10px 6px;border-bottom:1px solid #ddd;text-align:right}td:first-child,th:first-child{text-align:left}.t{width:330px;margin:26px 0 0 auto}.t tr:last-child td{font-weight:700;font-size:18px;border-top:2px solid ${x.color}}small{color:#777}</style>
    <header><div><h1>${x.emisor.nombre}</h1>${x.emisor.dir}<br>NIF ${x.emisor.nif}</div><div><h2>Factura</h2>Número ${x.numero}<br>Fecha ${f(x.fecha)}</div></header>
    <section><small>Cliente</small><br><b>${x.receptor.nombre}</b><br>${x.receptor.dir}<br>NIF ${x.receptor.nif}</section>
    <table><tr><th>Concepto</th><th>IVA</th><th>Importe</th></tr>${x.conceptos.map(([c, b, t]) => `<tr><td>${c}</td><td>${t} %</td><td>${e(b)}</td></tr>`).join("")}</table>
    <table class="t">${d.lineas.map((l) => `<tr><td>Base imponible ${l.tipo} %</td><td>${e(l.base)}</td></tr><tr><td>IVA ${l.tipo} %</td><td>${e(l.cuota)}</td></tr>`).join("")}${d.retencion ? `<tr><td>Retención IRPF ${x.irpf} %</td><td>-${e(d.retencion)}</td></tr>` : ""}<tr><td>Total</td><td>${e(d.total)}</td></tr></table>
    <section><small>Factura de ejemplo con datos ficticios.</small></section>`;

fs.mkdirSync("ejemplos", { recursive: true });
const navegador = await chromium.launch({ channel: process.env.PW_CHANNEL });
const p = await navegador.newPage({ viewport: { width: 620, height: 640 } });
for (const x of FACTURAS) {
  const d = datos(x);
  await p.setContent(`<!doctype html><meta charset="utf-8">${pagina(x, d)}`);
  const cuerpo = x.ticket
    ? await p.screenshot({ type: "jpeg", quality: 82, fullPage: true })
    : await p.pdf({ format: "A4", printBackground: true });
  const marca = `\n%ANAX-EJEMPLO:${Buffer.from(JSON.stringify(d)).toString("base64")}\n`;
  fs.writeFileSync(
    `ejemplos/${x.archivo}`,
    Buffer.concat([cuerpo, Buffer.from(marca)]),
  );
  console.log(x.archivo, d.total);
}
await navegador.close();
