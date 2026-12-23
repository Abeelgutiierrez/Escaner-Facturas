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

/** Facturas importadas de un tipo, ordenadas por fecha y número, una fila por tipo de IVA. */
export function filas(facturas: Factura[], tipo: Datos["tipo"]): Fila[] {
  return facturas
    .filter((f) => f.estado === "importada" && f.datos.tipo === tipo)
    .sort(
      (a, b) =>
        a.datos.fecha.localeCompare(b.datos.fecha) ||
        a.datos.numero.localeCompare(b.datos.numero, "es", { numeric: true }),
    )
    .flatMap((factura) =>
      factura.datos.lineas.map((l, i) => ({
        factura,
        primera: i === 0,
        base: l.base ?? 0,
        tipo: l.tipo ?? 0,
        cuota: l.cuota ?? 0,
        deducible: cuotaDeducible(l.cuota ?? 0, factura.datos),
      })),
    );
}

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
