/**
 * Crea las facturas de ejemplo de `ejemplos/` (empresas y personas ficticias).
 *   node scripts/facturas-ejemplo.mjs     (PW_CHANNEL=msedge usa el Edge del sistema)
 * Las de `ejemplos/negocio/` forman el negocio de ejemplo que se puede cargar al
 * estrenar la aplicación. `ejemplos/datos.json` guarda lo que pone en cada una:
 * lo usan ese negocio y las pruebas del lector.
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

/** NIF de entidad ficticio: la serie 000 no corresponde a ninguna provincia. */
function cif(letra, serie) {
  const n = String(serie).padStart(7, "0");
  let suma = 0;
  [...n].forEach((c, i) => {
    const v = i % 2 ? Number(c) : Number(c) * 2;
    suma += Math.floor(v / 10) + (v % 10);
  });
  const control = (10 - (suma % 10)) % 10;
  return letra + n + control;
}
const empresa = (nombre, letra, serie, dir) => ({
  nombre,
  nif: cif(letra, serie),
  dir,
});
const E = {
  bodega: empresa(
    "Bodega Les Roques SL",
    "B",
    1204,
    "Camí del Pla 7, 08720 Vilafranca",
  ),
  yoga: empresa(
    "Espai Alba Yoga SCP",
    "J",
    1377,
    "Carrer Nou 21, 08201 Sabadell",
  ),
  obrador: empresa(
    "Obrador Can Vila SL",
    "B",
    1422,
    "Plaça Major 4, 08500 Vic",
  ),
  clinica: empresa(
    "Clínica Dental Rovira SLP",
    "B",
    1518,
    "Rambla Nova 55, 43003 Tarragona",
  ),
  estudio: empresa(
    "Arquitectes Mont SLP",
    "B",
    1609,
    "Carrer de Mar 12, 08301 Mataró",
  ),
  luz: empresa(
    "Energía del Mediterráneo SA",
    "A",
    2031,
    "Av. del Puerto 200, 46024 Valencia",
  ),
  movil: empresa(
    "Telefonía Clara SAU",
    "A",
    2107,
    "Calle Orense 30, 28020 Madrid",
  ),
  local: empresa(
    "Coworking La Nau SL",
    "B",
    2215,
    "Carrer de Galileu 90, 08224 Terrassa",
  ),
  imprenta: empresa(
    "Impremta Sant Pere SL",
    "B",
    2333,
    "Polígon Els Bellots, 08227 Terrassa",
  ),
  gestoria: empresa(
    "Gestoria Puig i Associats SL",
    "B",
    2418,
    "Carrer Major 60, 08221 Terrassa",
  ),
  gasolina: empresa(
    "Estación de Servicio El Cruce SL",
    "B",
    2529,
    "Ctra. N-150 km 14, Terrassa",
  ),
  camara: empresa(
    "Fotolab Vallès SL",
    "B",
    2640,
    "Carrer de Sant Antoni 33, 08221 Terrassa",
  ),
  libros: empresa(
    "Llibreria Tres Fulles SL",
    "B",
    2752,
    "Carrer del Racó 5, 08221 Terrassa",
  ),
  // De otros países, con NIF inventados
  lumen: {
    nombre: "Lumen Verlag GmbH",
    nif: "DE900000018",
    dir: "Musterstrasse 14, 10999 Berlin, Alemania",
  },
  nube: {
    nombre: "Nimbus Cloud Ireland Ltd",
    nif: "IE9000001T",
    dir: "12 Sample Quay, Dublin 2, Ireland",
  },
  fotos: {
    nombre: "Bildwerk Stock GmbH",
    nif: "DE900000026",
    dir: "Beispielweg 3, 20095 Hamburg, Germany",
  },
  fotografo: {
    nombre: "Arnau Vila Costa",
    nif: "00000014Z",
    dir: "Carrer del Vapor 9, 08221 Terrassa",
  },
  moda: empresa(
    "Modas Rambla SL",
    "B",
    2971,
    "Rambla d'Ègara 40, 08221 Terrassa",
  ),
  comida: empresa(
    "Taverna del Raval SL",
    "B",
    2866,
    "Raval de Montserrat 18, Terrassa",
  ),
};
const emitida = (
  periodo,
  archivo,
  receptor,
  numero,
  fecha,
  conceptos,
  mas,
) => ({
  periodo,
  archivo: `negocio/${archivo}`,
  emisor: YO,
  receptor,
  numero,
  fecha,
  conceptos,
  irpf: 15,
  color: "#0a5c4a",
  ...mas,
});
const recibida = (periodo, archivo, emisor, numero, fecha, conceptos, mas) => ({
  periodo,
  archivo: `negocio/${archivo}`,
  emisor,
  receptor: YO,
  numero,
  fecha,
  conceptos,
  color: "#2b3a8c",
  ...mas,
});
const mensual = (periodo, mes, dia) => [
  recibida(
    periodo,
    `coworking-${mes}.pdf`,
    E.local,
    `LN-26${mes}-041`,
    `2026-${mes}-${dia}`,
    [["Mesa fija, cuota mensual", 165, 21]],
    { modelo: "moderna", color: "#7a3e9d" },
  ),
];
const suministro = { modelo: "suministro" };
FACTURAS.push(
  // Segundo trimestre
  emitida("2026-2", "emitida-011.pdf", E.bodega, "2026-011", "2026-04-23", [
    ["Etiquetas para tres vinos", 1650, 21],
  ]),
  emitida(
    "2026-2",
    "emitida-013.pdf",
    E.lumen,
    "2026-013",
    "2026-05-14",
    [["Cubiertas de una colección", 2600, 0]],
    { irpf: 0 },
  ),
  emitida("2026-2", "emitida-014.pdf", E.yoga, "2026-014", "2026-05-29", [
    ["Web y sistema de reservas", 1280, 21],
  ]),
  ...mensual("2026-2", "05", "02"),
  recibida(
    "2026-2",
    "luz-05.pdf",
    E.luz,
    "FE26-0078112",
    "2026-05-18",
    [["Consumo y potencia", 71.36, 21]],
    suministro,
  ),
  recibida(
    "2026-2",
    "imprenta-05.pdf",
    E.imprenta,
    "2214/26",
    "2026-05-27",
    [["Impresión de etiquetas", 318, 21]],
    { color: "#b3541e" },
  ),
  // Tercer trimestre
  emitida("2026-3", "emitida-018.pdf", E.obrador, "2026-018", "2026-07-15", [
    ["Rediseño de envases", 2100, 21],
  ]),
  emitida("2026-3", "emitida-020.pdf", E.bodega, "2026-020", "2026-08-31", [
    ["Catálogo de otoño", 940, 21],
  ]),
  emitida(
    "2026-3",
    "emitida-021.pdf",
    E.lumen,
    "2026-021",
    "2026-09-04",
    [["Interiores e ilustraciones", 3900, 0]],
    { irpf: 0 },
  ),
  recibida(
    "2026-3",
    "nube-07.pdf",
    E.nube,
    "INV-7731042",
    "2026-07-31",
    [["Cloud storage, July 2026", 24, 0]],
    { modelo: "internacional", color: "#1d4ed8" },
  ),
  recibida(
    "2026-3",
    "fotografo-09.pdf",
    E.fotografo,
    "18/2026",
    "2026-09-16",
    [["Sesión de fotos de producto", 380, 21]],
    { irpf: 15, color: "#0f4c5c" },
  ),
  emitida("2026-3", "emitida-023.pdf", E.clinica, "2026-023", "2026-09-22", [
    ["Identidad y señalización", 2760, 21],
  ]),
  ...mensual("2026-3", "07", "02"),
  ...mensual("2026-3", "09", "02"),
  recibida(
    "2026-3",
    "movil-08.pdf",
    E.movil,
    "TC-5510938",
    "2026-08-07",
    [["Móvil y fibra", 48.76, 21]],
    suministro,
  ),
  recibida(
    "2026-3",
    "camara-09.pdf",
    E.camara,
    "A-3391",
    "2026-09-10",
    [
      ["Objetivo 35 mm", 412.4, 21],
      ["Tarjeta de memoria", 39.67, 21],
    ],
    { modelo: "moderna", color: "#111827" },
  ),
  // Cuarto trimestre: lo ya importado
  emitida("2026-4", "emitida-025.pdf", E.estudio, "2026-025", "2026-10-09", [
    ["Memoria gráfica de proyecto", 1450, 21],
  ]),
  emitida("2026-4", "emitida-027.pdf", E.obrador, "2026-027", "2026-10-30", [
    ["Campaña de turrones", 1980, 21],
    ["Fotografía de producto", 420, 21],
  ]),
  emitida(
    "2026-4",
    "emitida-029.pdf",
    E.lumen,
    "2026-029",
    "2026-11-12",
    [["Catálogo de primavera", 2400, 0]],
    { irpf: 0 },
  ),
  recibida(
    "2026-4",
    "nube-10.pdf",
    E.nube,
    "INV-7980216",
    "2026-10-31",
    [["Cloud storage, October 2026", 24, 0]],
    { modelo: "internacional", color: "#1d4ed8" },
  ),
  recibida(
    "2026-4",
    "fotos-11.pdf",
    E.fotos,
    "BW-2026-5518",
    "2026-11-09",
    [["Image licence, 10 pictures", 90, 19]],
    { modelo: "internacional", color: "#9f1239" },
  ),
  recibida(
    "2026-4",
    "fotografo-10.pdf",
    E.fotografo,
    "21/2026",
    "2026-10-21",
    [["Fotografía de turrones", 420, 21]],
    { irpf: 15, color: "#0f4c5c" },
  ),
  emitida("2026-4", "emitida-030.pdf", E.yoga, "2026-030", "2026-11-26", [
    ["Mantenimiento de la web", 360, 21],
  ]),
  ...mensual("2026-4", "10", "02"),
  ...mensual("2026-4", "11", "02"),
  recibida(
    "2026-4",
    "luz-11.pdf",
    E.luz,
    "FE26-0163450",
    "2026-11-17",
    [["Consumo y potencia", 83.92, 21]],
    suministro,
  ),
  recibida(
    "2026-4",
    "imprenta-11.pdf",
    E.imprenta,
    "4087/26",
    "2026-11-20",
    [["Cajas y fajas de turrón", 624.5, 21]],
    { color: "#b3541e" },
  ),
  recibida(
    "2026-4",
    "libros-11.pdf",
    E.libros,
    "26-1190",
    "2026-11-24",
    [
      ["Manuales de diseño", 74.04, 4],
      ["Cuadernos", 22.8, 21],
    ],
    { modelo: "moderna", color: "#0f766e" },
  ),
  // Cuarto trimestre: por leer y revisar
  emitida(
    "2026-4",
    "emitida-032.pdf",
    E.clinica,
    "2026-032",
    "2026-12-14",
    [["Folleto y cartelería", 890, 21]],
    { revisar: true },
  ),
  recibida(
    "2026-4",
    "gestoria-12.pdf",
    E.gestoria,
    "G-2026/1207",
    "2026-12-01",
    [["Asesoría fiscal, trimestre", 180, 21]],
    { revisar: true, modelo: "escaneada", color: "#374151", irpf: 15 },
  ),
  recibida(
    "2026-4",
    "gasolina-12.jpg",
    E.gasolina,
    "T-0419822",
    "2026-12-04",
    [["Diésel 38,20 l", 47.11, 21]],
    { revisar: true, ticket: true, foto: true, receptor: null },
  ),
  recibida(
    "2026-4",
    "ropa-12.jpg",
    E.moda,
    "T-2026-90418",
    "2026-12-09",
    [["Chaqueta de lana", 74.38, 21]],
    { revisar: true, ticket: true, receptor: null },
  ),
  recibida(
    "2026-4",
    "comida-12.jpg",
    E.comida,
    "S2-10447",
    "2026-12-11",
    [["3 Menú de grupo", 57.27, 10]],
    { revisar: true, ticket: true, receptor: null },
  ),
);

const lineasIva = (d) =>
  d.lineas
    .map(
      (l) =>
        `<tr><td>Base imponible ${l.tipo} %</td><td>${e(l.base)}</td></tr><tr><td>IVA ${l.tipo} %</td><td>${e(l.cuota)}</td></tr>`,
    )
    .join("");
const MODELOS = {
  ticket: (
    x,
    d,
  ) => `<style>body{margin:0;background:${x.foto ? "linear-gradient(120deg,#6d5a45,#9b8468)" : "#8b7a66"};padding:60px 90px;min-height:100vh;box-sizing:border-box}main{position:relative;background:${x.foto ? "linear-gradient(100deg,#b9b5aa,#fffef8 45%,#d9d5ca)" : "#fffef8"};width:380px;padding:34px 30px;font:17px/1.5 "Courier New",monospace;color:#222;transform:${x.foto ? "perspective(1400px) rotateX(9deg) rotateY(-5deg) rotate(2.2deg)" : "rotate(-1.6deg)"};box-shadow:0 8px 26px #0006}h1{font-size:21px;text-align:center;margin:0}p{margin:6px 0;text-align:center}div{display:flex;justify-content:space-between}hr{border:0;border-top:2px dashed #999}</style>
    <main><h1>${x.emisor.nombre}</h1><p>${x.emisor.dir}<br>NIF ${x.emisor.nif}</p><hr><div><span>Ticket ${x.numero}</span><span>${f(x.fecha)}</span></div><hr>${x.conceptos.map(([c, b, t]) => `<div><span>${c}</span><span>${e(b * (1 + t / 100))}</span></div>`).join("")}<hr>${d.lineas.map((l) => `<div><span>Base ${l.tipo}%</span><span>${e(l.base)}</span></div><div><span>IVA ${l.tipo}%</span><span>${e(l.cuota)}</span></div>`).join("")}<div><b>TOTAL</b><b>${e(d.total)}</b></div><hr><p>IVA incluido<br>Gracias por su visita</p></main>`,
  clasica: (
    x,
    d,
  ) => `<style>body{font:14px/1.55 "Segoe UI",Arial,sans-serif;color:#222;margin:56px}header{display:flex;justify-content:space-between;border-bottom:4px solid ${x.color};padding-bottom:20px}h1{color:${x.color};margin:0;font-size:24px}h2{font-size:28px;margin:0;font-weight:300;text-align:right}section{margin:28px 0}table{width:100%;border-collapse:collapse}td,th{padding:10px 6px;border-bottom:1px solid #ddd;text-align:right}td:first-child,th:first-child{text-align:left}.t{width:330px;margin:26px 0 0 auto}.t tr:last-child td{font-weight:700;font-size:18px;border-top:2px solid ${x.color}}small{color:#777}</style>
    <header><div><h1>${x.emisor.nombre}</h1>${x.emisor.dir}<br>NIF ${x.emisor.nif}</div><div><h2>Factura</h2>Número ${x.numero}<br>Fecha ${f(x.fecha)}</div></header>
    <section><small>Cliente</small><br><b>${x.receptor?.nombre}</b><br>${x.receptor?.dir}<br>NIF ${x.receptor?.nif}</section>
    <table><tr><th>Concepto</th><th>IVA</th><th>Importe</th></tr>${x.conceptos.map(([c, b, t]) => `<tr><td>${c}</td><td>${t} %</td><td>${e(b)}</td></tr>`).join("")}</table>
    <table class="t">${lineasIva(d)}${d.retencion ? `<tr><td>Retención IRPF ${x.irpf} %</td><td>-${e(d.retencion)}</td></tr>` : ""}<tr><td>Total</td><td>${e(d.total)}</td></tr></table>
    <section><small>${d.lineas.some((l) => !l.tipo) ? "Inversión del sujeto pasivo. " : ""}Factura de ejemplo con datos ficticios.</small></section>`,
  moderna: (
    x,
    d,
  ) => `<style>body{font:13px/1.6 Arial,sans-serif;color:#1f2937;margin:0}header{background:${x.color};color:#fff;padding:40px 56px;display:flex;justify-content:space-between;align-items:center}h1{margin:0;font-size:26px}main{padding:36px 56px}.d{display:flex;justify-content:space-between;margin-bottom:34px}table{width:100%;border-collapse:collapse}.m th{font-weight:400;color:#6b7280;text-align:left;padding:0 0 4px}.m td{font-weight:700;padding:0 0 26px}.c th{background:#f3f4f6;text-align:right;padding:9px}.c td{padding:11px 9px;text-align:right;border-bottom:1px solid #e5e7eb}.c :first-child{text-align:left}.i{width:420px;margin:30px 0 0 auto}.i th,.i td{text-align:right;padding:7px 9px}.i th{color:#6b7280;font-weight:400}.p{margin:24px 0 0 auto;width:420px;background:${x.color};color:#fff;padding:14px 18px;display:flex;justify-content:space-between;font-size:18px;font-weight:700;box-sizing:border-box}footer{color:#6b7280;margin-top:60px}</style>
    <header><h1>${x.emisor.nombre}</h1><span>FACTURA</span></header><main>
    <table class="m"><tr><th>Nº de factura</th><th>Fecha de emisión</th><th>Vencimiento</th></tr><tr><td>${x.numero}</td><td>${f(x.fecha)}</td><td>${f(x.fecha.slice(0, 8) + "28")}</td></tr></table>
    <div class="d"><div>${x.emisor.dir}<br>CIF: ${x.emisor.nif}<br>hola@ejemplo.test</div><div><b>Facturar a</b><br>${x.receptor.nombre}<br>${x.receptor.dir}<br>NIF: ${x.receptor.nif}</div></div>
    <table class="c"><tr><th>Descripción</th><th>Cant.</th><th>Precio</th><th>Importe</th></tr>${x.conceptos.map(([c, b]) => `<tr><td>${c}</td><td>1</td><td>${e(b)}</td><td>${e(b)}</td></tr>`).join("")}</table>
    <table class="i"><tr><th>Base imponible</th><th>% IVA</th><th>Cuota IVA</th></tr>${d.lineas.map((l) => `<tr><td>${e(l.base)}</td><td>${l.tipo},00 %</td><td>${e(l.cuota)}</td></tr>`).join("")}</table>
    <div class="p"><span>Total a pagar</span><span>${e(d.total)}</span></div><footer>Factura de ejemplo con datos ficticios.</footer></main>`,
  internacional: (
    x,
    d,
  ) => `<style>body{font:13px/1.6 Arial,sans-serif;color:#1f2937;margin:54px 60px}h1{font-size:25px;margin:0 0 26px;color:${x.color}}.g{display:flex;gap:60px;margin:26px 0}.g>div{flex:1}table{width:100%;border-collapse:collapse;margin-top:16px}th{color:#6b7280;font-weight:400}th,td{padding:9px 4px;text-align:right;border-bottom:1px solid #e5e7eb}td:first-child,th:first-child{text-align:left}.s{width:340px;margin-left:auto}.s tr:last-child td{font-weight:700;font-size:16px}</style>
    <h1>Invoice</h1><div>Invoice number: ${x.numero}</div><div>Date of issue: ${new Date(x.fecha).toLocaleDateString("en-US", { dateStyle: "long", timeZone: "UTC" })}</div>
    <div class="g"><div><b>${x.emisor.nombre}</b><br>${x.emisor.dir}<br>VAT number: ${x.emisor.nif}</div><div>Bill to<br><b>${x.receptor.nombre}</b><br>${x.receptor.dir}<br>VAT number: ES${x.receptor.nif}</div></div>
    <table><tr><th>Description</th><th>Qty</th><th>Amount</th></tr>${x.conceptos.map(([c, b]) => `<tr><td>${c}</td><td>1</td><td>€${b.toFixed(2)}</td></tr>`).join("")}</table>
    <table class="s">${d.lineas.map((l) => `<tr><td>Subtotal</td><td>€${l.base.toFixed(2)}</td></tr><tr><td>VAT ${l.tipo}%</td><td>€${l.cuota.toFixed(2)}</td></tr>`).join("")}<tr><td>Amount due</td><td>€${d.total.toFixed(2)}</td></tr></table>
    <p>${d.lineas.some((l) => !l.tipo) ? "Reverse charge: VAT to be accounted for by the recipient. " : ""}Sample invoice with fictitious data.</p>`,
  suministro: (
    x,
    d,
  ) => `<style>body{font:13px/1.55 Verdana,Arial,sans-serif;color:#222;margin:48px}h1{font-size:19px;color:${x.color};margin:0 0 4px}.g{display:grid;grid-template-columns:1fr 1fr;gap:30px;margin:28px 0}.k{border:1.5px solid ${x.color};border-radius:10px;padding:16px 18px}.r{display:flex;justify-content:space-between;padding:6px 0;border-bottom:1px solid #e5e5e5}.b{font-weight:700;font-size:17px;border:0}h2{font-size:14px;color:${x.color};margin:26px 0 8px}small{color:#666}</style>
    <h1>${x.emisor.nombre}</h1><small>${x.emisor.dir}. CIF ${x.emisor.nif}</small>
    <div class="g"><div class="k"><div>Factura nº: ${x.numero}</div><div>Fecha de factura: ${f(x.fecha)}</div><div>Periodo de facturación: 01/${x.fecha.slice(5, 7)}/2026 a 15/${x.fecha.slice(5, 7)}/2026</div><div>Fecha de cargo: ${f(x.fecha.slice(0, 8) + "27")}</div></div>
    <div><small>Titular del contrato</small><br><b>${x.receptor.nombre}</b><br>${x.receptor.dir}<br>NIF ${x.receptor.nif}<br>Contrato 70014522981</div></div>
    <h2>Resumen de la factura</h2>${x.conceptos.map(([c, b]) => `<div class="r"><span>${c}</span><span>${e(b)}</span></div>`).join("")}${d.lineas.map((l) => `<div class="r"><span>IVA ${l.tipo}% s/ ${e(l.base)}</span><span>${e(l.cuota)}</span></div>`).join("")}<div class="r b"><span>TOTAL IMPORTE FACTURA</span><span>${e(d.total)}</span></div>
    <p><small>Factura de ejemplo con datos ficticios.</small></p>`,
};
MODELOS.escaneada = MODELOS.clasica;
const pagina = (x, d) =>
  MODELOS[x.ticket ? "ticket" : (x.modelo ?? "clasica")](x, d);

fs.mkdirSync("ejemplos/negocio", { recursive: true });
const navegador = await chromium.launch({ channel: process.env.PW_CHANNEL });
const p = await navegador.newPage({
  viewport: { width: 620, height: 640 },
  deviceScaleFactor: 2.5,
});
const hoja = await navegador.newPage({
  viewport: { width: 794, height: 1123 },
  deviceScaleFactor: 1.6,
});
const indice = [];
for (const x of FACTURAS) {
  const d = datos(x);
  await p.setContent(`<!doctype html><meta charset="utf-8">${pagina(x, d)}`);
  let cuerpo;
  if (x.ticket)
    cuerpo = await p.screenshot({ type: "jpeg", quality: 72, fullPage: true });
  else if (x.modelo === "escaneada") {
    // Un PDF escaneado: la página es una imagen, algo torcida y con grano.
    await hoja.setContent(
      `<!doctype html><meta charset="utf-8">${pagina(x, d)}`,
    );
    const img = await hoja.screenshot({ type: "jpeg", quality: 60 });
    await p.setContent(
      `<style>@page{margin:0}body{margin:0;background:#ecebe6;overflow:hidden}img{display:block;width:210mm;transform:rotate(.7deg);filter:contrast(.85) brightness(.97)}</style><img src="data:image/jpeg;base64,${img.toString("base64")}">`,
    );
    cuerpo = await p.pdf({
      format: "A4",
      printBackground: true,
      pageRanges: "1",
    });
  } else cuerpo = await p.pdf({ format: "A4", printBackground: true });
  fs.writeFileSync(`ejemplos/${x.archivo}`, cuerpo);
  const { periodo = "2026-1", revisar = false } = x;
  indice.push({
    archivo: x.archivo,
    periodo,
    revisar,
    datos: { ...d, dudas: [] },
  });
  console.log(x.archivo, d.total, cuerpo.length);
}
fs.writeFileSync("ejemplos/datos.json", JSON.stringify(indice, null, 2) + "\n");
await navegador.close();
