import type { Trozo } from "@/domain/texto-factura";
import { cuotaDe } from "@/domain/dinero";

/**
 * Inventa facturas distintas a partir de un número: siempre la misma para el
 * mismo número, así un fallo se puede repetir. Todo es ficticio.
 */
export type Inventada = {
  diseno: string;
  yo: { nombre: string; nif: string };
  emisor: { nombre: string; nif: string };
  receptor: { nombre: string; nif: string } | null;
  numero: string;
  fecha: string;
  lineas: { base: number; tipo: number; cuota: number }[];
  recargo: number;
  retencion: number;
  total: number;
  trozos: Trozo[];
};

function dado(semilla: number) {
  let a = semilla * 2654435761;
  const azar = () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const entre = (a: number, b: number) => a + Math.floor(azar() * (b - a + 1));
  return {
    entre,
    si: (p: number) => azar() < p,
    uno: <T>(v: readonly T[]) => v[entre(0, v.length - 1)],
  };
}
type Dado = ReturnType<typeof dado>;

const dni = (n: number) =>
  `${String(n).padStart(8, "0")}${"TRWAGMYFPDXBNJZSQVHLCKE"[n % 23]}`;
function cif(letra: string, n: number) {
  const c = String(n).padStart(7, "0");
  let s = 0;
  [...c].forEach((x, i) => {
    const v = Number(x) * (i % 2 ? 1 : 2);
    s += Math.floor(v / 10) + (v % 10);
  });
  return `${letra}${c}${(10 - (s % 10)) % 10}`;
}

const GENTE = ["Marta", "Iker", "Núria", "Óscar", "Begoña", "Xoán", "Lucía"];
const APELLIDOS = [
  "Peña",
  "Ibáñez",
  "Vilaró",
  "Etxeberria",
  "Roca",
  "Cruz",
  "Lamela",
];
const RAMOS = [
  "Suministros",
  "Talleres",
  "Papelería",
  "Ferretería",
  "Transportes",
  "Gestoría",
  "Imprenta",
];
const FORMAS = ["S.L.", "SL", "S.A.", "S.L.U.", ", S.L.", "SLU"];
const CALLES = ["C/ Mayor", "Av. Europa", "Calle del Olmo", "Plaza Nueva"];
const PUEBLOS = ["28013 Madrid", "08012 Barcelona", "46002 Valencia"];
const COSAS = [
  "Servicio mensual",
  "Material de oficina",
  "Reparación",
  "Transporte",
  "Horas de trabajo",
];
const MESES =
  "enero febrero marzo abril mayo junio julio agosto septiembre octubre noviembre diciembre".split(
    " ",
  );

function parte(d: Dado, sociedad = false) {
  const empresa = d.si(0.65) || sociedad;
  const forma = d.uno(FORMAS);
  return {
    nombre: empresa
      ? `${d.uno(RAMOS)} ${d.uno(APELLIDOS)}${forma[0] === "," ? "" : " "}${forma}`
      : `${d.uno(GENTE)} ${d.uno(APELLIDOS)} ${d.uno(APELLIDOS)}`,
    nif: empresa
      ? cif(d.uno(["A", "B"]), d.entre(1000000, 9999999))
      : dni(d.entre(1000000, 99999999)),
    calle: `${d.uno(CALLES)}, ${d.entre(1, 99)}`,
    pueblo: d.uno(PUEBLOS),
  };
}

const punto = (n: number) => String(n).replace(/\B(?=(\d{3})+$)/g, ".");
const DINERO: ((c: number) => string)[] = [
  (c) => `${punto(Math.floor(c / 100))},${String(c % 100).padStart(2, "0")} €`,
  (c) => `${punto(Math.floor(c / 100))},${String(c % 100).padStart(2, "0")}`,
  (c) => `${Math.floor(c / 100)},${String(c % 100).padStart(2, "0")}€`,
  (c) => `€${punto(Math.floor(c / 100))},${String(c % 100).padStart(2, "0")}`,
  // Sin céntimos cuando es redondo.
  (c) =>
    c % 100
      ? `${punto(Math.floor(c / 100))},${String(c % 100).padStart(2, "0")} €`
      : `${punto(c / 100)} €`,
];

function fechas(d: Dado, a: number, m: number, dia: number) {
  const dd = String(dia).padStart(2, "0");
  const mm = String(m).padStart(2, "0");
  return d.uno([
    `${dd}/${mm}/${a}`,
    `${dd}-${mm}-${a}`,
    `${dd}.${mm}.${a}`,
    `${dia} de ${MESES[m - 1]} de ${a}`,
    `${dia}/${m}/${String(a).slice(2)}`,
    `${dd}-${MESES[m - 1].slice(0, 3)}-${a}`,
  ]);
}

type Puesto = [x: number, texto: string, alto?: number];

export function inventar(semilla: number): Inventada {
  const d = dado(semilla);
  const diseno = [
    "clasica",
    "tabla",
    "ticket",
    "pie",
    "dos-partes",
    "margen",
    "resumen",
  ][semilla % 7];
  // En el margen va el registro mercantil: solo lo tienen las sociedades.
  const emisor = parte(d, diseno === "margen");
  let receptor = parte(d);
  while (receptor.nombre === emisor.nombre) receptor = parte(d);
  const ticket = diseno === "ticket";

  const anio = d.entre(2024, 2026);
  const mes = d.entre(1, 12);
  const dia = d.entre(1, 28);
  const iso = `${anio}-${String(mes).padStart(2, "0")}-${String(dia).padStart(2, "0")}`;
  const fecha = fechas(d, anio, mes, dia);
  const n = d.entre(1, 9999);
  const numero = d.uno([
    `${anio}/${n}`,
    `F${String(anio).slice(2)}-${String(n).padStart(4, "0")}`,
    `FV/${anio}/${n}`,
    `A-${n}`,
    `${anio}${String(n).padStart(5, "0")}`,
    `INV-${n}`,
  ]);

  // Importes
  const abono = !ticket && d.si(0.06);
  const signo = abono ? -1 : 1;
  const tipos = d.uno([
    [2100],
    [2100],
    [2100],
    [1000],
    [400],
    [2100, 1000],
    [2100, 1000, 400],
    [1000, 400],
    [500],
    [2100, 0],
  ]);
  const articulos = tipos.flatMap((tipo) =>
    Array.from({ length: d.entre(1, 3) }, () => ({
      tipo,
      nombre: d.uno(COSAS),
      importe: d.si(0.3)
        ? d.entre(2, 1500) * 100
        : d.entre(250, ticket ? 6000 : 250000),
    })),
  );
  const lineas = tipos.map((tipo) => {
    const base = articulos
      .filter((a) => a.tipo === tipo)
      .reduce((s, a) => s + a.importe, 0);
    return { base: base * signo, tipo, cuota: cuotaDe(base, tipo) * signo };
  });
  const solo21 = tipos.length === 1 && tipos[0] === 2100;
  const pctRet = solo21 && !ticket && d.si(0.35) ? d.uno([700, 1500, 1900]) : 0;
  const conRecargo = !pctRet && !ticket && !tipos.includes(500) && d.si(0.1);
  const RE = new Map([
    [2100, 520],
    [1000, 140],
    [400, 50],
    [0, 0],
  ]);
  const recargo = conRecargo
    ? lineas.reduce((s, l) => s + cuotaDe(l.base, RE.get(l.tipo)!), 0)
    : 0;
  const retencion = pctRet ? Math.abs(cuotaDe(lineas[0].base, pctRet)) : 0;
  const total =
    lineas.reduce((s, l) => s + l.base + l.cuota, 0) +
    recargo -
    signo * retencion;

  const pinta = d.uno(DINERO);
  const eur = (c: number) => `${c < 0 ? "-" : ""}${pinta(Math.abs(c))}`;
  const pct = (t: number) =>
    d
      .uno([`${t / 100}%`, `${t / 100} %`, `${(t / 100).toFixed(2)} %`])
      .replace(".", ",");

  // Renglones
  const filas: Puesto[][] = [];
  const f = (...p: Puesto[]) => filas.push(p);
  const nif = (v: string) =>
    d.uno([`NIF: ${v}`, `CIF ${v}`, `N.I.F. ${v}`, `NIF/CIF: ${v}`]);
  const bloque = (p: typeof emisor, alto = 10) => [
    [p.nombre, alto] as const,
    [p.calle] as const,
    [p.pueblo] as const,
    [nif(p.nif)] as const,
  ];
  const etNumero = d.uno([
    "Nº de factura",
    "Factura nº",
    "Número de factura",
    "Nº factura",
  ]);
  const etFecha = d.uno([
    "Fecha de factura",
    "Fecha",
    "Fecha de emisión",
    "Fecha factura",
  ]);
  const vence = `Fecha de vencimiento: ${fechas(d, anio + 1, d.entre(1, 12), d.entre(1, 28))}`;
  const ruido = () => {
    if (d.si(0.4)) f([40, vence]);
    if (d.si(0.3)) f([40, `Nº de pedido: ${d.entre(10000, 99999)}`]);
    if (d.si(0.2)) f([40, `Número de cliente: ${d.entre(100, 9999)}`]);
  };
  const productos = () => {
    f([40, "Concepto"], [300, "Cantidad"], [390, "Precio"], [490, "Importe"]);
    for (const a of articulos)
      f(
        [40, a.nombre],
        [310, "1"],
        [390, eur(a.importe)],
        [490, eur(a.importe * signo)],
      );
  };
  const totales = () => {
    if (lineas.length === 1)
      f([330, "Base imponible"], [490, eur(lineas[0].base)]);
    for (const l of lineas) {
      if (lineas.length > 1)
        f([330, `Base imponible ${pct(l.tipo)}`], [490, eur(l.base)]);
      if (l.tipo) f([330, `IVA ${pct(l.tipo)}`], [490, eur(l.cuota)]);
      if (conRecargo && l.tipo)
        f(
          [330, `Recargo equiv. ${pct(RE.get(l.tipo)!)}`],
          [490, eur(cuotaDe(l.base, RE.get(l.tipo)!))],
        );
    }
    if (tipos.includes(0))
      f([40, "Operación exenta de IVA según el artículo 20"]);
    if (pctRet)
      f(
        [330, `${d.uno(["Retención IRPF", "IRPF"])} ${pct(pctRet)}`],
        [490, `-${pinta(retencion)}`],
      );
    f(
      [330, d.uno(["TOTAL", "Total a pagar", "Total factura"])],
      [490, eur(total), 13],
    );
  };
  const lado = (a: ReturnType<typeof bloque>, b: ReturnType<typeof bloque>) =>
    a.forEach((x, i) => f([40, x[0], x[1]], [330, b[i][0], b[i][1]]));

  if (diseno === "clasica") {
    for (const [t, a] of bloque(emisor, 14)) f([40, t, a]);
    f([
      330,
      d.uno(["Cliente", "Cliente:", "Facturar a:", "Datos del cliente"]),
    ]);
    for (const [t, a] of bloque(receptor)) f([330, t, a]);
    f([40, `${etNumero}: ${numero}`]);
    f([40, `${etFecha}: ${fecha}`]);
    ruido();
    productos();
    totales();
  } else if (diseno === "tabla") {
    for (const [t, a] of bloque(emisor, 13)) f([40, t, a]);
    f([40, etNumero], [200, etFecha], [360, "Vencimiento"]);
    f([40, numero], [200, fecha], [360, fechas(d, anio + 1, 1, 15)]);
    f([40, "Cliente"]);
    for (const [t, a] of bloque(receptor)) f([40, t, a]);
    productos();
    f(
      [40, "Base imponible"],
      [160, "% IVA"],
      [240, "Cuota IVA"],
      ...(conRecargo ? ([[330, "Recargo eq."]] as Puesto[]) : []),
    );
    for (const l of lineas)
      f(
        [40, eur(l.base)],
        [160, pct(l.tipo)],
        [240, eur(l.cuota)],
        ...(conRecargo
          ? ([[330, eur(cuotaDe(l.base, RE.get(l.tipo)!))]] as Puesto[])
          : []),
      );
    if (pctRet)
      f([330, `Retención ${pct(pctRet)}`], [490, `-${pinta(retencion)}`]);
    f([330, "TOTAL FACTURA"], [490, eur(total), 13]);
  } else if (ticket) {
    for (const [t, a] of bloque(emisor, 12)) f([40, t, a]);
    f([
      40,
      `${d.uno(["Factura simplificada", "Ticket", "Fra. simplificada"])}: ${numero}`,
    ]);
    f([40, `Fecha: ${fecha} ${d.entre(9, 21)}:${d.entre(10, 59)}`]);
    for (const a of articulos)
      f(
        [40, `1 x ${a.nombre}`],
        [230, eur(a.importe + cuotaDe(a.importe, a.tipo))],
      );
    f([40, "TOTAL"], [230, eur(total), 13]);
    f([40, d.uno(["Tarjeta", "Efectivo"])], [230, eur(total)]);
    f([40, "IVA"], [110, "Base"], [180, "Cuota"]);
    for (const l of lineas)
      f([40, pct(l.tipo)], [110, eur(l.base)], [180, eur(l.cuota)]);
    f([40, "Gracias por su visita"]);
  } else if (diseno === "pie") {
    f([40, `Factura ${numero}`, 18]);
    f([40, `${etFecha}: ${fecha}`]);
    ruido();
    f([40, d.uno(["Facturado a", "Facturar a:", "Cliente"])]);
    for (const [t, a] of bloque(receptor)) f([40, t, a]);
    productos();
    totales();
    f([
      40,
      `IBAN ES${d.entre(10, 99)} 0049 ${d.entre(1000, 9999)} ${d.entre(1000, 9999)} ${d.entre(1000, 9999)}`,
    ]);
    f([
      40,
      `${emisor.nombre} - ${nif(emisor.nif)} - ${emisor.calle} - ${emisor.pueblo}`,
      8,
    ]);
  } else if (diseno === "dos-partes") {
    f([40, "FACTURA", 18], [330, `${etNumero}: ${numero}`]);
    f([330, `${etFecha}: ${fecha}`]);
    f(
      [40, d.uno(["Emisor", "Proveedor", "De"])],
      [330, d.uno(["Receptor", "Cliente", "Destinatario"])],
    );
    lado(bloque(emisor), bloque(receptor));
    ruido();
    productos();
    totales();
  } else if (diseno === "margen") {
    f([40, emisor.nombre, 13], [330, `${etNumero}: ${numero}`]);
    f([40, emisor.calle], [330, `${etFecha}: ${fecha}`]);
    f([40, "Datos del cliente"]);
    for (const [t, a] of bloque(receptor)) f([40, t, a]);
    ruido();
    productos();
    totales();
  } else {
    f([40, emisor.nombre, 14], [330, "FACTURA", 16]);
    f([40, `${emisor.calle} - ${emisor.pueblo}`], [330, numero]);
    f(
      [
        40,
        `${nif(emisor.nif)}  Tel. 9${d.entre(10, 99)} ${d.entre(100, 999)} ${d.entre(100, 999)}`,
      ],
      [330, fecha],
    );
    f([40, "Titular:"], [120, receptor.nombre]);
    f([40, "NIF:"], [120, receptor.nif]);
    productos();
    totales();
  }

  let y = 40;
  const trozos = filas.flatMap((p) => {
    const alto = Math.max(...p.map((x) => x[2] ?? 10));
    y += alto * 1.5;
    return p.map(([x, texto, a = 10]) => ({
      texto,
      x,
      y,
      ancho: texto.length * a * 0.5,
      alto: a,
      pagina: 1,
    }));
  });
  if (diseno === "margen")
    trozos.push({
      texto: `${emisor.nombre} Inscrita en el Registro Mercantil de Madrid, tomo ${d.entre(1000, 9999)}, folio ${d.entre(1, 200)}, hoja número M-${d.entre(10000, 99999)}. CIF ${emisor.nif}`,
      x: 0,
      y: 0,
      ancho: 100,
      alto: 1,
      pagina: 101,
    });

  const quien = ({ nombre, nif }: typeof emisor) => ({ nombre, nif });
  // Unas veces la recibe el negocio y otras la ha emitido.
  const yo =
    !ticket && d.si(0.3)
      ? quien(emisor)
      : ticket
        ? { nombre: "Ada Prueba Ficticia", nif: "12345678Z" }
        : quien(receptor);
  return {
    diseno,
    yo,
    emisor: quien(emisor),
    receptor: ticket ? null : quien(receptor),
    numero,
    fecha: iso,
    lineas,
    recargo,
    retencion,
    total,
    trozos,
  };
}
