export type NumeroTrimestre = 1 | 2 | 3 | 4;
export type Periodo = { anio: number; numero: NumeroTrimestre };
export type Trimestre = Periodo & {
  id: number;
  nombre: string;
  estado: "abierto" | "cerrado";
  creado: string;
  cerrado: string | null;
  carpeta: string | null;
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
