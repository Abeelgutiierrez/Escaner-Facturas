import { redondear } from "./dinero";
import type { Datos, Factura } from "./factura";

/** Una fila del Excel: una por cada tipo de IVA de cada factura. */
export type Fila = {
  factura: Factura;
  /** La retención, el recargo y el total solo van en la primera fila de cada factura. */
  primera: boolean;
  base: number;
  tipo: number;
  cuota: number;
  deducible: number;
};
export type PorTipo = {
  tipo: number;
  baseRepercutida: number;
  repercutido: number;
  baseSoportada: number;
  soportado: number;
};
export type Totales = {
  repercutido: number;
  soportado: number;
  resultado: number;
  baseRepercutida: number;
  baseSoportada: number;
  recargo: number;
  porTipo: PorTipo[];
};

export const cuotaDeducible = (cuota: number, d: Datos) =>
  d.tipo === "recibida" ? redondear((cuota * d.deducible) / 100) : 0;

/** Cómo se llama cada lista en pantalla. En el Excel: IVA repercutido e IVA soportado. */
export const SITIO: Record<Datos["tipo"], string> = {
  emitida: "Ingresos",
  recibida: "Gastos",
};

/** Facturas importadas de un tipo, ordenadas por fecha y número. */
export const ordenadas = (facturas: Factura[], tipo: Datos["tipo"]) =>
  facturas
    .filter((f) => f.estado === "importada" && f.datos.tipo === tipo)
    .sort(
      (a, b) =>
        a.datos.fecha.localeCompare(b.datos.fecha) ||
        a.datos.numero.localeCompare(b.datos.numero, "es", { numeric: true }),
    );

/** Las mismas, con una fila por tipo de IVA. */
export const filas = (facturas: Factura[], tipo: Datos["tipo"]): Fila[] =>
  ordenadas(facturas, tipo).flatMap((factura) =>
    factura.datos.lineas.map((l, i) => ({
      factura,
      primera: i === 0,
      base: l.base ?? 0,
      tipo: l.tipo ?? 0,
      cuota: l.cuota ?? 0,
      deducible: cuotaDeducible(l.cuota ?? 0, factura.datos),
    })),
  );

/** Lo que esta factura suma a la cuenta: con recargo si es emitida, solo lo deducible si es recibida. */
export const ivaDe = ({ datos: d }: Factura) =>
  d.lineas.reduce(
    (s, l) =>
      s +
      (d.tipo === "emitida" ? (l.cuota ?? 0) : cuotaDeducible(l.cuota ?? 0, d)),
    d.tipo === "emitida" ? d.recargo : 0,
  );

/** IVA repercutido − IVA soportado deducible. */
export function totales(facturas: Factura[]): Totales {
  const emitidas = filas(facturas, "emitida");
  const recibidas = filas(facturas, "recibida");
  const tipos = new Map<number, PorTipo>();
  const de = (tipo: number) => {
    let t = tipos.get(tipo);
    if (!t)
      tipos.set(
        tipo,
        (t = {
          tipo,
          baseRepercutida: 0,
          repercutido: 0,
          baseSoportada: 0,
          soportado: 0,
        }),
      );
    return t;
  };
  let recargo = 0;
  for (const f of emitidas) {
    const t = de(f.tipo);
    t.baseRepercutida += f.base;
    t.repercutido += f.cuota;
    if (f.primera) recargo += f.factura.datos.recargo;
  }
  for (const f of recibidas) {
    const t = de(f.tipo);
    t.baseSoportada += f.base;
    t.soportado += f.deducible;
  }
  const porTipo = [...tipos.values()].sort((a, b) => b.tipo - a.tipo);
  const suma = (k: keyof PorTipo) => porTipo.reduce((s, t) => s + t[k], 0);
  const repercutido = suma("repercutido") + recargo;
  const soportado = suma("soportado");
  return {
    repercutido,
    soportado,
    resultado: repercutido - soportado,
    baseRepercutida: suma("baseRepercutida"),
    baseSoportada: suma("baseSoportada"),
    recargo,
    porTipo,
  };
}
