import { cuotaDe, redondear } from "./dinero";
import {
  conInversion,
  conIvaExtranjero,
  type Datos,
  type Factura,
} from "./factura";

/** Una fila del Excel: una por cada tipo de IVA de cada factura. */
export type Fila = {
  factura: Factura;
  /** La retención, el recargo y el total solo van en la primera fila de cada factura. */
  primera: boolean;
  base: number;
  tipo: number;
  cuota: number;
  deducible: number;
  /** Inversión del sujeto pasivo: el IVA español que se declara y lo que se deduce de él. */
  inversion: number;
  inversionDeducible: number;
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
  /** IVA de proveedores de otros países que se declara aquí, y lo que se deduce de él. */
  inversion: number;
  inversionDeducible: number;
  baseInversion: number;
  porTipo: PorTipo[];
};

/** Tipo con el que se declaran las compras a proveedores de otros países. */
export const TIPO_INVERSION = 2100;
/** Parte del IVA que se deduce de verdad: nada si lo cobra otro país. */
export const deducibleDe = (d: Datos) =>
  d.tipo === "emitida" || conIvaExtranjero(d) ? 0 : d.deducible;
export const cuotaDeducible = (cuota: number, d: Datos) =>
  redondear((cuota * deducibleDe(d)) / 100);
export const baseDe = (d: Datos) =>
  d.lineas.reduce((s, l) => s + (l.base ?? 0), 0);
export const inversionDe = (d: Datos) =>
  conInversion(d)
    ? d.lineas.reduce((s, l) => s + cuotaDe(l.base ?? 0, TIPO_INVERSION), 0)
    : 0;
/** Lo que cuenta como gasto en el IRPF: la base más el IVA que no se recupera. */
export function gastoIrpf(d: Datos) {
  if (d.tipo === "emitida") return 0;
  const iva = d.lineas.reduce(
    (s, l) =>
      s +
      (l.cuota ?? 0) -
      cuotaDeducible(l.cuota ?? 0, d) +
      (conInversion(d)
        ? cuotaDe(l.base ?? 0, TIPO_INVERSION) -
          cuotaDeducible(cuotaDe(l.base ?? 0, TIPO_INVERSION), d)
        : 0),
    d.recargo,
  );
  return redondear(((baseDe(d) + iva) * d.renta) / 100);
}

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
    factura.datos.lineas.map((l, i) => {
      const inversion = conInversion(factura.datos)
        ? cuotaDe(l.base ?? 0, TIPO_INVERSION)
        : 0;
      return {
        factura,
        primera: i === 0,
        base: l.base ?? 0,
        tipo: l.tipo ?? 0,
        cuota: l.cuota ?? 0,
        deducible: cuotaDeducible(l.cuota ?? 0, factura.datos),
        inversion,
        inversionDeducible: cuotaDeducible(inversion, factura.datos),
      };
    }),
  );

/**
 * Lo que esta factura mueve en la cuenta: con recargo si es emitida; si es
 * recibida, lo que se deduce menos lo que hay que declarar por ella.
 */
export const ivaDe = ({ datos: d }: Factura) =>
  d.tipo === "emitida"
    ? d.lineas.reduce((s, l) => s + (l.cuota ?? 0), d.recargo)
    : d.lineas.reduce(
        (s, l) =>
          s +
          cuotaDeducible(
            (l.cuota ?? 0) +
              (conInversion(d) ? cuotaDe(l.base ?? 0, TIPO_INVERSION) : 0),
            d,
          ),
        -inversionDe(d),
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
  let inversion = 0;
  let inversionDeducible = 0;
  let baseInversion = 0;
  for (const f of recibidas) {
    inversion += f.inversion;
    inversionDeducible += f.inversionDeducible;
    if (f.inversion) baseInversion += f.base;
    const t = de(f.tipo);
    t.baseSoportada += f.base;
    t.soportado += f.deducible;
  }
  const porTipo = [...tipos.values()].sort((a, b) => b.tipo - a.tipo);
  const suma = (k: keyof PorTipo) => porTipo.reduce((s, t) => s + t[k], 0);
  const repercutido = suma("repercutido") + recargo + inversion;
  const soportado = suma("soportado") + inversionDeducible;
  return {
    repercutido,
    soportado,
    resultado: repercutido - soportado,
    baseRepercutida: suma("baseRepercutida"),
    baseSoportada: suma("baseSoportada"),
    recargo,
    inversion,
    inversionDeducible,
    baseInversion,
    porTipo,
  };
}
