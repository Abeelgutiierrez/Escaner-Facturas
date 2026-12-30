import { cuotaDe } from "./dinero";
import type { Campo } from "./factura";
import { nifValido, normalizarNif } from "./nif";
import { fechaReal } from "./trimestre";

/**
 * Lectura sin IA: busca los datos de una factura en su texto.
 *
 * Trabaja con trozos de texto y su posición en la página, porque en una factura
 * importa tanto lo que pone como dónde lo pone. Los importes solo se dan por
 * buenos si cuadran entre sí (base × % = cuota; suma = total); lo que no se
 * puede confirmar se marca como dudoso para que la persona lo mire.
 */
export type Trozo = {
  texto: string;
  x: number;
  /** Altura del renglón; crece hacia abajo. */
  y: number;
  ancho: number;
  alto: number;
  pagina: number;
};
type ParteLeida = { nombre: string | null; nif: string | null };
export type TextoLeido = {
  es_factura: boolean;
  varias_facturas: boolean;
  emisor: ParteLeida;
  receptor: ParteLeida;
  numero: string | null;
  fecha: string | null;
  /** Importes en céntimos y tipos en centésimas de punto. */
  lineas: { base: number; tipo: number; cuota: number }[];
  recargo: number | null;
  retencion: number | null;
  total: number | null;
  /** Los importes no están en euros. */
  otra_moneda: boolean;
  /** Todo el texto, sin tildes y en minúsculas. */
  texto: string;
  dudas: Campo[];
};
export type Conocido = { nombre: string; nif: string };

const sinTildes = (s: string) =>
  s
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase();

/* ── Renglones ──────────────────────────────────────────────────────────── */

/** Junta en un mismo trozo las palabras seguidas y separa las columnas. */
export function agrupar(palabras: Trozo[]): Trozo[][] {
  const orden = palabras
    .filter((p) => p.texto.trim())
    .sort((a, b) => a.pagina - b.pagina || a.y - b.y || a.x - b.x);
  const renglones: Trozo[][] = [];
  for (const p of orden) {
    const r = renglones.findLast(
      (r) =>
        r[0].pagina === p.pagina &&
        Math.abs(r[0].y - p.y) < Math.max(r[0].alto, p.alto) * 0.5,
    );
    if (r) r.push(p);
    else renglones.push([p]);
  }
  return renglones.map((r) => {
    r.sort((a, b) => a.x - b.x);
    const juntos: Trozo[] = [];
    for (const p of r) {
      const previo = juntos.at(-1);
      const hueco = previo ? p.x - (previo.x + previo.ancho) : 0;
      if (previo && hueco < Math.max(previo.alto, p.alto) * 1.3) {
        const espacio =
          hueco > p.alto * 0.12 && !/\s$/.test(previo.texto) ? " " : "";
        previo.texto += espacio + p.texto;
        previo.ancho = p.x + p.ancho - previo.x;
      } else juntos.push({ ...p });
    }
    return juntos.map((t) => ({
      ...t,
      texto: t.texto.replace(/\s+/g, " ").trim(),
    }));
  });
}

/* ── NIF y nombres ──────────────────────────────────────────────────────── */

const ES_CLIENTE =
  /\b(cliente|facturar a|facturado a|destinatario|receptor|comprador|datos de facturacion|titular|bill(?:ed)? to|customer)\b/;
const ES_DIRECCION =
  /^(c\/|c\.|calle|carrer|av\.?|avda|avenida|avinguda|pza|plaza|placa|paseo|passeig|pg\.?|rambla|ronda|ctra|carretera|cami|camino|pol\.?|poligono|travesia|via|urb|apdo|apartado|local|edificio|nave)[\s.]|\b\d{5}\b|@|www\.|https?:|\b(tel|tfno|telefono|movil|fax|email|e-mail|iban|web)\b/;
const NO_ES_NOMBRE =
  /^(n[ºo°.]+(\s|$)|(factura|ticket|fecha|numero|num|nif|cif|dni|vat|cliente|proveedor|emisor|receptor|datos|concepto|descripcion|direccion|total|subtotal|base|iva|importe|cantidad|pagina|vencimiento|forma de pago|facturar|facturado|destinatario|gracias|espana|periodo|contrato|referencia|pedido|albaran|invoice|bill|date|customer|description|amount|qty)\b)/;
const SOCIEDAD =
  /\b(s\.?\s?l\.?\s?u?\.?|s\.?\s?a\.?\s?u?\.?|s\.?\s?c\.?\s?p?\.?|s\.?\s?coop\.?|c\.?\s?b\.?|s\.?\s?l\.?\s?l\.?|slp|sociedad|cooperativa|asociacion|fundacion|ltd\.?|limited|inc\.?|llc|pbc|gmbh|b\.?v\.?|s\.?a\.?r\.?l\.?|sas|srl)$/;

const SOLO_FORMA = /^S\.?\s?(L|A|C|L\.?\s?U|A\.?\s?U|C\.?\s?P|L\.?\s?P)\.?$/;

type NifLeido = { nif: string; t: Trozo; delante: string };

/** El OCR confunde letras y cifras: se prueban los cambios habituales y manda el dígito de control. */
function arreglarNif(crudo: string): string | null {
  const n = normalizarNif(crudo);
  if (nifValido(n)) return n;
  if (n.length !== 9) return null;
  const cifras = (s: string) =>
    s
      .replace(/[OQD]/g, "0")
      .replace(/[IL]/g, "1")
      .replace(/S/g, "5")
      .replace(/B/g, "8")
      .replace(/Z/g, "2")
      .replace(/G/g, "6");
  for (const c of [
    n[0] + cifras(n.slice(1, 8)) + n[8],
    n[0] + cifras(n.slice(1)),
    cifras(n.slice(0, 8)) + n[8],
  ])
    if (nifValido(c)) return c;
  return null;
}
function buscarNifs(renglones: Trozo[][]): NifLeido[] {
  const vistos = new Map<string, NifLeido>();
  const patron =
    /(?<![A-Za-z0-9])(?:ES[\s-]?)?((?:[A-Za-z][\s.-]?[\dOoIlSBZG](?:[\s.-]?[\dOoIlSBZG]){6}[\s.-]?[A-Za-z0-9])|(?:\d{1,2}[.\s]?\d{3}[.\s]?\d{3}[\s.-]?[A-Za-z]))(?![A-Za-z0-9])/g;
  for (const t of renglones.flat())
    for (const m of t.texto.matchAll(patron)) {
      const nif = arreglarNif(m[1]);
      if (nif && !vistos.has(nif))
        vistos.set(nif, { nif, t, delante: t.texto.slice(0, m.index) });
    }
  // NIF-IVA de otro país: «VAT number: IE6388047V».
  const extranjero =
    /(?:vat|tva|ust|btw|p\. ?iva|partita iva|nif|tax id|tax)[^A-Z0-9]*(?:n[uú]mber|number|no\.?|id|nr\.?|reg\.?|registration)?[\s:.#-]*((?:AT|BE|BG|CY|CZ|DE|DK|EE|EL|FI|FR|HR|HU|IE|IT|LT|LU|LV|MT|NL|PL|PT|RO|SE|SI|SK|GB|XI|CHE|EU|US)[\s-]?[A-Z0-9][A-Z0-9 .-]{5,13}[A-Z0-9])/gi;
  for (const t of renglones.flat())
    for (const m of t.texto.matchAll(extranjero)) {
      const nif = normalizarNif(m[1]);
      if (/\d{4}|\d.*\d.*\d.*\d/.test(nif) && !vistos.has(nif))
        vistos.set(nif, { nif, t, delante: t.texto.slice(0, m.index) });
    }
  return [...vistos.values()];
}

const limpiarNombre = (s: string) =>
  s
    // El OCR confunde la «i» suelta con «¡» o «|».
    .replace(/ [¡|] /g, " i ")
    .replace(
      /^(cliente|proveedor|emisor|receptor|destinatario|titular|facturar a|facturado a|raz[oó]n social|nombre)\s*:?\s+/i,
      "",
    )
    .replace(/[\s,;:|·-]*(n\.?i\.?f|c\.?i\.?f|d\.?n\.?i|vat)\b.*$/i, "")
    .replace(/^[^\p{L}\d]+|[\s,;:|·-]+$/gu, "")
    .trim();
function esNombre(s: string) {
  const t = sinTildes(s);
  return (
    s.length >= 3 &&
    s.length <= 80 &&
    // Un código como «LN-2605-041» tiene más cifras que letras.
    (s.match(/\p{L}/gu)?.length ?? 0) >=
      Math.max(3, s.match(/\d/g)?.length ?? 0) &&
    !ES_DIRECCION.test(t) &&
    !NO_ES_NOMBRE.test(t) &&
    !IMPORTE.test(s) &&
    !leerFecha(s)
  );
}
const mismaColumna = (a: Trozo, b: Trozo) => {
  const margen = Math.max(a.alto, b.alto);
  return (
    Math.abs(a.x - b.x) < margen * 2.5 ||
    Math.abs(a.x + a.ancho / 2 - (b.x + b.ancho / 2)) < margen * 2.5 ||
    Math.abs(a.x + a.ancho - b.x - b.ancho) < margen * 1.5
  );
};

/** Nombre que acompaña a un NIF: en su mismo renglón, encima (lo habitual) o justo debajo. */
function nombreJunto(n: NifLeido, trozos: Trozo[], usados: Set<Trozo>) {
  const mismo = limpiarNombre(n.delante);
  if (esNombre(mismo)) return { nombre: mismo, seguro: true };
  const cerca = trozos
    .filter(
      (t) =>
        t !== n.t &&
        !usados.has(t) &&
        t.pagina === n.t.pagina &&
        mismaColumna(t, n.t),
    )
    .map((t) => ({
      t,
      salto: (n.t.y - t.y) / n.t.alto,
      nombre: limpiarNombre(t.texto),
    }))
    .filter((c) => c.salto > -4 && c.salto < 12 && esNombre(c.nombre));
  const encima = cerca
    .filter((c) => c.salto > 0)
    .sort((a, b) => a.salto - b.salto);
  const sociedad = [...encima, ...cerca.filter((c) => c.salto < 0)].find((c) =>
    SOCIEDAD.test(sinTildes(c.nombre)),
  );
  // Sin forma jurídica, el nombre es la primera línea del bloque (la de más arriba, o la más grande).
  const bloque: typeof encima = [];
  for (const c of encima) {
    const previo = bloque.at(-1)?.salto ?? 0;
    if (c.salto - previo > 5.5) break;
    bloque.push(c);
  }
  // El nombre también puede ir solo en la cabecera, lejos del NIF.
  const cabecera = () => {
    const t = trozos.find(
      (t) =>
        !usados.has(t) &&
        t.pagina === n.t.pagina &&
        t.y < n.t.y &&
        SOCIEDAD.test(sinTildes(limpiarNombre(t.texto))) &&
        esNombre(limpiarNombre(t.texto)),
    );
    return t && { t, salto: 0, nombre: limpiarNombre(t.texto) };
  };
  const elegido =
    sociedad ??
    (bloque.length ? undefined : cabecera()) ??
    bloque.sort((a, b) => b.t.alto - a.t.alto || b.salto - a.salto)[0] ??
    cerca[0];
  if (!elegido) return null;
  usados.add(elegido.t);
  // Nombre partido en dos renglones, con el «SL» solo en el segundo.
  const forma = trozos.find(
    (t) =>
      t.pagina === elegido.t.pagina &&
      t.y > elegido.t.y &&
      t.y - elegido.t.y < elegido.t.alto * 2.5 &&
      SOLO_FORMA.test(t.texto.trim()) &&
      mismaColumna(t, elegido.t),
  );
  if (forma)
    return { nombre: `${elegido.nombre} ${forma.texto.trim()}`, seguro: true };
  return { nombre: elegido.nombre, seguro: Boolean(sociedad) };
}

/* ── Fechas y número ────────────────────────────────────────────────────── */

const MESES = [
  ["ene", "gen", "jan"],
  ["feb"],
  ["mar"],
  ["abr", "apr"],
  ["may", "mai"],
  ["jun"],
  ["jul"],
  ["ago", "aug"],
  ["sep", "set"],
  ["oct"],
  ["nov"],
  ["dic", "des", "dec"],
];
/** Primera fecha del texto, en AAAA-MM-DD. */
export function leerFecha(texto: string): string | null {
  const t = sinTildes(texto);
  const montar = (a: string, m: string | number, d: string) => {
    const anio = a.length === 2 ? `20${a}` : a;
    const iso = `${anio}-${String(m).padStart(2, "0")}-${d.padStart(2, "0")}`;
    return fechaReal(iso) && Number(anio) >= 2000 && Number(anio) < 2100
      ? iso
      : null;
  };
  let m =
    /(?<!\d)(\d{1,2})\s?[/.-]\s?(\d{1,2})\s?[/.-]\s?(\d{4}|\d{2})(?![\d,])/.exec(
      t,
    );
  if (m) return montar(m[3], m[2], m[1]);
  m = /(?<!\d)(\d{4})[/.-](\d{1,2})[/.-](\d{1,2})(?!\d)/.exec(t);
  if (m) return montar(m[1], m[2], m[3]);
  m =
    /(?<!\d)(\d{1,2})[\s/-]*(?:de\s+)?([a-z]{3,10})\.?[\s/-]*(?:de\s+|del\s+)?(\d{4})(?!\d)/.exec(
      t,
    );
  if (m) {
    const mes = MESES.findIndex((v) => v.some((x) => m![2].startsWith(x)));
    if (mes >= 0) return montar(m[3], mes + 1, m[1]);
  }
  // En inglés, el mes va delante: «September 12, 2026».
  m = /\b([a-z]{3,9})\.? (\d{1,2})(?:st|nd|rd|th)?,? (\d{4})(?!\d)/.exec(t);
  if (m) {
    const mes = MESES.findIndex((v) => v.some((x) => m![1].startsWith(x)));
    if (mes >= 0) return montar(m[3], mes + 1, m[2]);
  }
  return null;
}

/** Lo que hay a la derecha de una etiqueta y, si no, justo debajo. */
function valores(renglones: Trozo[][], etiqueta: RegExp): string[] {
  const salida: string[] = [];
  renglones.forEach((r, i) =>
    r.forEach((t, j) => {
      const m = etiqueta.exec(t.texto);
      if (!m) return;
      const resto = t.texto.slice(m.index + m[0].length).trim();
      if (resto) salida.push(resto);
      if (r[j + 1]) salida.push(r[j + 1].texto);
      for (const abajo of renglones.slice(i + 1, i + 3)) {
        const v = abajo.find(
          (x) =>
            x.pagina === t.pagina &&
            x.y - t.y < t.alto * 4 &&
            mismaColumna(x, t),
        );
        if (v) {
          // Marca que es de otro renglón: ahí un «3 menús» no es un número de factura.
          salida.push(`\n${v.texto}`);
          break;
        }
      }
    }),
  );
  return salida;
}

function buscarFecha(renglones: Trozo[][]) {
  for (const etiqueta of [
    /fecha\s+(?:de\s+)?(?:la\s+)?(?:factura|emisi[oó]n|expedici[oó]n)\s*:?/i,
    /(?:^|\s)(?:fecha|data|date(?:\s+of\s+issue|\s+issued)?|invoice\s+date)(?!\s*(?:de\s*)?(?:venc|pago|oper|entrega|pedido|cargo|límite))\s*:?/i,
  ])
    for (const v of valores(renglones, etiqueta)) {
      const f = leerFecha(v);
      if (f) return { fecha: f, segura: true };
    }
  const sueltas = renglones
    .filter(
      (r) =>
        !/venc|pago|per[ií]odo|cargo|entrega/i.test(
          r.map((t) => t.texto).join(" "),
        ),
    )
    .flat()
    .map((t) => leerFecha(t.texto))
    .filter((f) => f !== null);
  return { fecha: sueltas[0] ?? null, segura: new Set(sueltas).size === 1 };
}

const NUMERO =
  /^[#:.\s-]*((?:[A-Za-z]{1,6}[\s-]?)?[A-Za-z0-9]*\d[A-Za-z0-9]*(?:[/_.-][A-Za-z0-9]+)*)/;
function comoNumero(valor: string) {
  const texto = valor.trim().replace(/^\$(?=\d)/, "S");
  const m = NUMERO.exec(texto);
  if (!m || (valor[0] === "\n" && m[0].length < texto.length * 0.7))
    return null;
  const n = m[1].trim();
  if (leerFecha(texto.slice(0, 24)) && /^\d{1,4}[/.-]\d/.test(n)) return null;
  if (IMPORTE.test(texto.slice(0, m[0].length + 3)) || nifValido(n))
    return null;
  // «de 2026» o «fecha 12» no son números de factura.
  return /^(de|del|fecha|pag|tel|iva)\b/i.test(n) ? null : n;
}
function buscarNumeros(renglones: Trozo[][]) {
  const con = (etiqueta: RegExp) => [
    ...new Set(
      valores(renglones, etiqueta)
        .map(comoNumero)
        .filter((n) => n !== null),
    ),
  ];
  for (const etiqueta of [
    /(?:n[ºo°.]{1,2}|n[uú]m(?:ero)?\.?|number)\s*(?:de\s+)?(?:la\s+)?(?:factura|fra\.?|ticket|tique|documento)\s*:?/i,
    /invoice\s*(?:number|no\.?|#)\s*:?/i,
    /(?:factura|fra\.?|ticket|tique|invoice)(?:\s+(?:simplificada|rectificativa|electr[oó]nica|venta))?\s*(?:n[ºo°.]{1,2}|n[uú]m(?:ero)?\.?|#)\s*:?/i,
    /(?:^|\s)(?:n[uú]mero|n[ºo°]\.?|n[uú]m\.)\s*:?(?=\s|$)/i,
    /(?:^|\s)(?:factura|ticket|tique|fra\.?)(?:\s+simplificada)?\s*:?(?=\s|$)/i,
  ]) {
    const n = con(etiqueta);
    if (n.length) return n;
  }
  return [];
}

/* ── Importes ───────────────────────────────────────────────────────────── */

const IMPORTE =
  /(?<![\d.,])([-−–]\s?)?(\d{1,3}(?:[.\s]\d{3})+,\d{2}|\d{1,3}(?:,\d{3})+\.\d{2}|\d+[.,]\d{2})(?![\d%]|[.,]\d|\s?%)(\s?-(?=\s|$))?/;
const TODOS = new RegExp(IMPORTE.source, "g");
export function importes(texto: string): number[] {
  return [...texto.matchAll(TODOS)].map((m) => {
    const cifras = Number(m[2].replace(/\D/g, ""));
    return m[1] || m[3] ? -cifras : cifras;
  });
}
const PORCENTAJE = /(?<![\d.,])(\d{1,2}(?:[.,]\d{1,2})?)\s?%/g;
const TIPOS = [2100, 1000, 400];
/** Tipos generales de otros países: solo cuentan si están escritos en la factura. */
const TIPOS_DE_FUERA = [2700, 2500, 2400, 2300, 2200, 2000, 1900, 1700];
const RECARGOS = new Map([
  [2100, 520],
  [1000, 140],
  [400, 50],
]);
const cerca = (a: number, b: number, margen = 2) => Math.abs(a - b) <= margen;

function buscarImportes(renglones: Trozo[][]) {
  const filas = renglones.map((r) => {
    const texto = r.map((t) => t.texto).join("  ");
    return { texto, plano: sinTildes(texto), importes: importes(texto) };
  });
  // Una etiqueta sin importe toma los del renglón siguiente (tablas con la cabecera encima).
  const de = (i: number) =>
    filas[i].importes.length
      ? filas[i].importes
      : (filas[i + 1]?.importes ?? []);
  const con = (si: RegExp, no?: RegExp) =>
    filas.flatMap((f, i) =>
      si.test(f.plano) && !no?.test(f.plano) ? de(i) : [],
    );

  const todos = [...new Set(filas.flatMap((f) => f.importes))];
  const porcentajes = new Set(
    filas.flatMap((f) =>
      [...f.texto.matchAll(PORCENTAJE)].map((m) =>
        Math.round(Number(m[1].replace(",", ".")) * 100),
      ),
    ),
  );
  for (const f of filas)
    for (const m of f.plano.matchAll(
      /\b(?:iva|vat)\D{0,4}(21|10|4)(?:[.,]00)?\b/g,
    ))
      porcentajes.add(Number(m[1]) * 100);

  const deFuera = new Set(
    filas.flatMap((f) =>
      /\b(vat|tva|mwst|ust|btw|iva)\b/.test(f.plano)
        ? [...f.plano.matchAll(PORCENTAJE)].map((m) =>
            Math.round(Number(m[1].replace(",", ".")) * 100),
          )
        : [],
    ),
  );

  const etiquetados = [
    ...con(
      /total\s+(?:a\s+pagar|factura|eur|importe|con iva|\(?iva incl)|importe\s+total|total\s+de\s+la\s+factura|liquido|amount due|total due/,
      /total\s+(?:base|iva|cuota)/,
    ),
    ...con(
      /\btotal\b/,
      /sub\s?-?total|total\s+(?:base|iva|cuota|neto|bruto|dto|descuento|unidades|articulos)/,
    ),
  ];
  const mayor = todos.toSorted((a, b) => Math.abs(b) - Math.abs(a))[0] ?? null;
  const totales = [...new Set(etiquetados)].toSorted(
    (a, b) => Math.abs(b) - Math.abs(a),
  );

  // Con el total y una de las dos cifras basta: la otra sale de restar, y el
  // porcentaje exacto lo confirma. Rescata cifras mal reconocidas en una foto.
  for (const total of totales)
    for (const tipo of TIPOS) {
      if (!porcentajes.has(tipo)) continue;
      const base = Math.round((total * 10000) / (10000 + tipo));
      if (base && todos.includes(base) !== todos.includes(total - base))
        todos.push(todos.includes(base) ? total - base : base);
    }

  const ret = [...new Set(con(/irpf|retenci/).map(Math.abs))];
  const recargos = [...new Set(con(/recargo|rec\.?\s*eq|r\.\s?e\./))];

  // Parejas base-cuota que cumplen el porcentaje, de mayor a menor base.
  const parejas = (tipo: number) =>
    todos
      .filter((b) => b && todos.some((c) => c && cerca(cuotaDe(b, tipo), c, 1)))
      .map((base) => ({
        base,
        tipo,
        cuota: todos.find((c) => c && cerca(cuotaDe(base, tipo), c, 1))!,
      }))
      .filter((p) => Math.abs(p.base) >= 50)
      .toSorted((a, b) => Math.abs(b.base) - Math.abs(a.base))
      .slice(0, 6);
  type L = { base: number; tipo: number; cuota: number };
  const exento =
    /exent|no sujet|inversion del sujeto|reverse charge|\b(?:iva|vat)\D{0,4}0\b/.test(
      filas.map((f) => f.plano).join("\n"),
    );
  const presentes = [
    ...TIPOS.filter((t) => porcentajes.has(t)),
    ...TIPOS_DE_FUERA.filter((t) => deFuera.has(t)),
  ];
  const intentar = (tipos: number[], candidatos: number[]) => {
    let combinaciones: L[][] = [[]];
    for (const t of tipos)
      combinaciones = combinaciones.flatMap((c) => [
        ...parejas(t).map((p) => [...c, p]),
        c,
      ]);
    if (exento || porcentajes.has(0))
      combinaciones = combinaciones.flatMap((c) => [
        c,
        ...(c.length
          ? todos
              .slice(0, 40)
              .map((b) => [...c, { base: b, tipo: 0, cuota: 0 }])
          : []),
      ]);
    // Primero, las que usan más porcentajes de los que aparecen en la factura.
    combinaciones = combinaciones
      .filter((c) => c.length)
      .sort((a, b) => b.length - a.length);
    for (const total of candidatos)
      for (const lineas of combinaciones) {
        const suma = lineas.reduce((s, l) => s + l.base + l.cuota, 0);
        for (const recargo of [0, ...recargos])
          for (const retencion of [0, ...ret])
            if (
              cerca(
                suma + recargo - Math.sign(suma) * retencion,
                total,
                1 + lineas.length,
              ) &&
              (!recargo ||
                lineas.some((l) =>
                  cerca(cuotaDe(l.base, RECARGOS.get(l.tipo) ?? 0), recargo, 3),
                ) ||
                lineas.length > 1)
            )
              return { lineas, recargo, retencion, total };
      }
    return null;
  };
  const candidatos = totales.length ? totales : todos;
  const cuadra =
    intentar(presentes, candidatos) ??
    // El porcentaje no se lee, pero los importes lo delatan.
    intentar(TIPOS, candidatos) ??
    intentar(TIPOS, todos);
  if (cuadra)
    return {
      ...cuadra,
      dudas: (presentes.length || !cuadra.lineas.length
        ? []
        : ["lineas"]) as Campo[],
    };

  const total = totales[0] ?? mayor;
  if (total === null)
    return {
      lineas: [],
      recargo: 0,
      retencion: 0,
      total: null,
      dudas: ["lineas", "total"] as Campo[],
    };
  if (exento && !presentes.length)
    return {
      lineas: [{ base: total, tipo: 0, cuota: 0 }],
      recargo: 0,
      retencion: 0,
      total,
      dudas: ["lineas"] as Campo[],
    };
  // Solo hay total y porcentaje (tickets con «IVA incluido»): se calcula la base.
  const suelta = presentes.flatMap(parejas)[0];
  if (suelta && Math.abs(suelta.base) < Math.abs(total))
    return {
      lineas: [suelta],
      recargo: 0,
      retencion: ret[0] ?? 0,
      total,
      dudas: ["lineas", "total"] as Campo[],
    };
  const tipo = presentes.length === 1 ? presentes[0] : 2100;
  const base = Math.round((total * 10000) / (10000 + tipo));
  return {
    lineas: [{ base, tipo, cuota: total - base }],
    recargo: 0,
    retencion: 0,
    total,
    dudas: ["lineas", ...(totales.length ? [] : ["total"])] as Campo[],
  };
}

/* ── Todo junto ─────────────────────────────────────────────────────────── */

export function leerTexto(
  palabras: Trozo[],
  negocio: Conocido,
  conocidos: Conocido[] = [],
): TextoLeido {
  const renglones = agrupar(palabras);
  const trozos = renglones.flat();
  const plano = sinTildes(trozos.map((t) => t.texto).join("\n"));
  const dudas = new Set<Campo>();
  const propio = normalizarNif(negocio.nif);
  const nombreDe = new Map(
    conocidos.map((c) => [normalizarNif(c.nif), c.nombre]),
  );

  const usados = new Set<Trozo>();
  const partes = buscarNifs(renglones)
    .slice(0, 6)
    .map((n) => {
      const junto = nombreJunto(n, trozos, usados);
      const conocido = nombreDe.get(n.nif);
      // ¿Hay cerca, por encima, un «Cliente» o «Facturar a»?
      const cliente = trozos.some(
        (t) =>
          t.pagina === n.t.pagina &&
          ES_CLIENTE.test(sinTildes(t.texto)) &&
          (t === n.t ||
            (mismaColumna(t, n.t) &&
              n.t.y >= t.y &&
              (n.t.y - t.y) / n.t.alto < 12)),
      );
      return {
        nif: n.nif,
        nombre: conocido ?? junto?.nombre ?? null,
        seguro: Boolean(conocido || junto?.seguro),
        cliente,
        propio: n.nif === propio,
      };
    });

  const receptor =
    partes.find((p) => p.cliente) ??
    // Sin etiqueta: el emisor va primero y el cliente, después.
    (partes.length > 1 ? partes[1] : undefined);
  const emisor = partes.find((p) => p !== receptor);
  // El nombre del propio negocio puede aparecer sin su NIF.
  const mio = sinTildes(negocio.nombre);
  const nombrado = mio.length > 3 && plano.includes(mio);
  const quien = {
    emisor: emisor ?? null,
    receptor:
      receptor ??
      (nombrado && !partes.some((p) => p.propio)
        ? { ...negocio, seguro: true, propio: true }
        : null),
  };
  if (!quien.emisor) {
    // Sin NIF, suele ser lo primero que aparece en la factura.
    const primero = trozos
      .filter((t) => t.pagina === trozos[0].pagina && !usados.has(t))
      .slice(0, 6)
      .find((t) => esNombre(limpiarNombre(t.texto)));
    if (primero)
      quien.emisor = {
        nif: "",
        nombre: limpiarNombre(primero.texto),
        seguro: false,
        cliente: false,
        propio: false,
      };
    dudas.add("nif");
  }
  const tercero = quien.emisor?.propio ? quien.receptor : quien.emisor;
  if (!tercero?.nombre || !tercero.seguro) dudas.add("nombre");
  if (partes.length > 2) dudas.add("nif").add("nombre");

  const { fecha, segura } = buscarFecha(renglones);
  if (!fecha || !segura) dudas.add("fecha");
  const numeros = buscarNumeros(renglones);
  if (numeros.length !== 1) dudas.add("numero");

  const cuenta = buscarImportes(renglones);
  for (const d of cuenta.dudas) dudas.add(d);
  if (cuenta.recargo) dudas.add("recargo");

  const parte = (p: { nif: string; nombre: string | null } | null) => ({
    nombre: p?.nombre || null,
    nif: p?.nif || null,
  });
  return {
    es_factura:
      cuenta.total !== null &&
      /factura|ticket|tique|invoice|\biva\b|\bvat\b|\btotal\b|recibo/.test(
        plano,
      ),
    varias_facturas: false,
    emisor: parte(quien.emisor),
    receptor: parte(quien.receptor),
    numero: numeros[0] ?? null,
    fecha,
    lineas: cuenta.lineas,
    recargo: cuenta.recargo || null,
    retencion: cuenta.retencion || null,
    total: cuenta.total,
    otra_moneda:
      /[$£]\s?\d|\d\s?[$£]|\b(usd|gbp|chf)\b/.test(plano) &&
      !/€|\beur(os?)?\b/.test(plano),
    texto: plano,
    dudas: [...dudas],
  };
}

/**
 * Une varias lecturas de la misma foto: parte de la que tiene menos dudas y
 * completa sus datos dudosos con los que otra ha leído con seguridad.
 */
export function unirLecturas(lecturas: TextoLeido[]): TextoLeido {
  const [mejor, ...resto] = lecturas.toSorted(
    (a, b) =>
      Number(b.es_factura) - Number(a.es_factura) ||
      a.dudas.length - b.dudas.length,
  );
  const r = structuredClone(mejor);
  const claras = (campos: Campo[], otra: TextoLeido) =>
    campos.some((c) => r.dudas.includes(c)) &&
    campos.every((c) => !otra.dudas.includes(c));
  const resuelto = (campos: Campo[]) =>
    (r.dudas = r.dudas.filter((d) => !campos.includes(d)));
  for (const otra of resto) {
    if (claras(["numero"], otra)) {
      r.numero = otra.numero;
      resuelto(["numero"]);
    }
    if (claras(["fecha"], otra)) {
      r.fecha = otra.fecha;
      resuelto(["fecha"]);
    }
    if (claras(["nombre", "nif"], otra)) {
      r.emisor = otra.emisor;
      r.receptor = otra.receptor;
      resuelto(["nombre", "nif"]);
    }
    if (claras(["lineas", "total"], otra)) {
      r.lineas = otra.lineas;
      r.total = otra.total;
      r.recargo = otra.recargo;
      r.retencion = otra.retencion;
      resuelto(["lineas", "total"]);
    }
  }
  return r;
}
