export type NumeroTrimestre = 1 | 2 | 3 | 4;
export type Periodo = { anio: number; numero: NumeroTrimestre };
export type Trimestre = Periodo & {
  id: number;
  nombre: string;
  estado: "abierto" | "cerrado";
  creado: string;
  cerrado: string | null;
  carpeta: string | null;
  /** Cuándo se marcó como presentado en Hacienda. Desde entonces no se puede tocar. */
  enviado: string | null;
};

const ORDINAL = ["Primer", "Segundo", "Tercer", "Cuarto"];
export const nombrePropuesto = ({ anio, numero }: Periodo) =>
  `${ORDINAL[numero - 1]} trimestre ${anio}`;
export const codigo = ({ anio, numero }: Periodo) => `${numero}T ${anio}`;

/** Primer y último día del trimestre (YYYY-MM-DD). */
export function limites({ anio, numero }: Periodo) {
  const mes = (numero - 1) * 3 + 1;
  const fin = new Date(Date.UTC(anio, mes + 2, 0)).getUTCDate();
  const dos = (n: number) => String(n).padStart(2, "0");
  return {
    desde: `${anio}-${dos(mes)}-01`,
    hasta: `${anio}-${dos(mes + 2)}-${dos(fin)}`,
  };
}
export const contiene = (periodo: Periodo, fecha: string) => {
  const { desde, hasta } = limites(periodo);
  return fecha >= desde && fecha <= hasta;
};
/** Artículo 99.Tres de la Ley del IVA: el derecho a deducir dura cuatro años. */
export const caducada = (fecha: string, p: Periodo) =>
  `${Number(fecha.slice(0, 4)) + 4}${fecha.slice(4)}` < limites(p).hasta;
export const comparar = (a: Periodo, b: Periodo) =>
  a.anio - b.anio || a.numero - b.numero;
export const periodoDe = (fecha: string): Periodo => ({
  anio: Number(fecha.slice(0, 4)),
  numero: Math.ceil(Number(fecha.slice(5, 7)) / 3) as NumeroTrimestre,
});
export const siguiente = ({ anio, numero }: Periodo): Periodo =>
  numero === 4
    ? { anio: anio + 1, numero: 1 }
    : { anio, numero: (numero + 1) as NumeroTrimestre };

/** Trimestre de una fecha según el calendario de Madrid. */
export function trimestreDe(fecha: Date): Periodo {
  const [anio, mes] = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Europe/Madrid",
    year: "numeric",
    month: "2-digit",
  })
    .format(fecha)
    .split("-")
    .map(Number);
  return { anio, numero: Math.ceil(mes / 3) as NumeroTrimestre };
}

/** Plazo ordinario para presentar el modelo 303 de ese trimestre. */
export function plazo303({ anio, numero }: Periodo) {
  return [
    `del 1 al 20 de abril de ${anio}`,
    `del 1 al 20 de julio de ${anio}`,
    `del 1 al 20 de octubre de ${anio}`,
    `del 1 al 30 de enero de ${anio + 1}`,
  ][numero - 1];
}

/**
 * Cuánto falta para presentar el 303, en palabras. `hoy` en AAAA-MM-DD.
 * Es el plazo ordinario: no tiene en cuenta festivos ni la domiciliación.
 */
export function cuenta303(p: Periodo, hoy: string) {
  const { anio, numero: mes } = siguiente(p);
  const primero = `${anio}-${String((mes - 1) * 3 + 1).padStart(2, "0")}`;
  const dias = (hasta: string) =>
    Math.round((Date.parse(hasta) - Date.parse(hoy)) / 86_400_000);
  const texto = (n: number) => (n === 1 ? "1 día" : `${n} días`);
  const abre = dias(`${primero}-01`);
  const cierra = dias(`${primero}-${p.numero === 4 ? 30 : 20}`);
  if (abre > 0) return `El plazo se abre en ${texto(abre)}`;
  if (cierra > 0) return `Quedan ${texto(cierra)} de plazo`;
  return cierra === 0 ? "Hoy termina el plazo" : "El plazo ya ha terminado";
}
/** Último día del plazo ordinario de ese trimestre. */
export function finDePlazo(p: Periodo) {
  const s = siguiente(p);
  return `${s.anio}-${String((s.numero - 1) * 3 + 1).padStart(2, "0")}-${p.numero === 4 ? 30 : 20}`;
}

/**
 * El trimestre que se está haciendo: mientras dura el plazo para presentar el
 * anterior, ese; después, el de hoy. Si no está abierto, el más cercano.
 */
export function enCurso<T extends Periodo>(
  abiertos: T[],
  hoy: string,
): T | undefined {
  const orden = abiertos.toSorted(comparar);
  const empezados = orden.filter((t) => limites(t).desde <= hoy);
  return (
    empezados.find((t) => limites(t).hasta < hoy && hoy <= finDePlazo(t)) ??
    empezados.at(-1) ??
    orden[0]
  );
}

export type Destino<T> = {
  periodo: Periodo;
  /** Nulo si ese trimestre aún no existe: se crea al guardar. */
  trimestre: T | null;
  /** Por qué no se puede guardar ahí. */
  bloqueo: string | null;
};
/**
 * Dónde va una factura. Las emitidas, en el trimestre de su fecha. Las
 * recibidas, en el que se está haciendo, salvo que sean de uno posterior.
 */
export function destinoDe<T extends Trimestre>(
  d: { tipo: "emitida" | "recibida"; fecha: string },
  actual: T,
  todos: T[],
): Destino<T> {
  if (
    !fechaReal(d.fecha) ||
    contiene(actual, d.fecha) ||
    (d.tipo === "recibida" && d.fecha < limites(actual).desde)
  )
    return { periodo: actual, trimestre: actual, bloqueo: bloqueoDe(actual) };
  const periodo = periodoDe(d.fecha);
  const t = todos.find((x) => comparar(x, periodo) === 0) ?? null;
  return { periodo, trimestre: t, bloqueo: t && bloqueoDe(t) };
}
/**
 * Dónde va una factura hecha aquí. El IVA nace cuando se hace el trabajo
 * (artículo 75 de la Ley del IVA), así que manda esa fecha y no la de la
 * factura. Si ese trimestre ya se envió a Hacienda, `tarde` dice cuál es: la
 * factura hay que hacerla igual, y se queda en el de su fecha.
 */
export function destinoEmitida<T extends Trimestre>(
  { fecha, trabajo }: { fecha: string; trabajo?: string },
  todos: T[],
): Destino<T> & { tarde: T | null } {
  const de = (f: string) => {
    const periodo = periodoDe(f);
    const t = todos.find((x) => comparar(x, periodo) === 0) ?? null;
    return { periodo, trimestre: t, bloqueo: t && bloqueoDe(t) };
  };
  const suyo = de(trabajo || fecha);
  return suyo.trimestre?.enviado &&
    comparar(suyo.periodo, periodoDe(fecha)) !== 0
    ? { ...de(fecha), tarde: suyo.trimestre }
    : { ...suyo, tarde: null };
}
export const bloqueoDe = (t: Trimestre) =>
  t.enviado
    ? `El ${codigo(t)} ya está enviado a Hacienda y no se puede tocar. Si falta esta factura, hay que presentar una declaración rectificativa.`
    : t.estado === "cerrado"
      ? `El ${codigo(t)} está finalizado. Reábrelo para guardar esta factura.`
      : null;

/** La fecha de hoy en Madrid, en AAAA-MM-DD. */
export const hoyEnMadrid = (ahora = new Date()) =>
  new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Madrid" }).format(ahora);

const MESES =
  "enero febrero marzo abril mayo junio julio agosto septiembre octubre noviembre diciembre".split(
    " ",
  );
/** «enero a marzo» */
export const meses = ({ numero }: Periodo) =>
  `${MESES[(numero - 1) * 3]} a ${MESES[(numero - 1) * 3 + 2]}`;

/** «12/01/2026» */
export const fechaCorta = (iso: string) => iso.split("-").reverse().join("/");
export function fechaReal(iso: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(iso)) return false;
  const d = new Date(`${iso}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === iso;
}
