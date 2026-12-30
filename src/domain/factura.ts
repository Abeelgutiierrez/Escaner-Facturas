import { z } from "zod";
import { cuotaDe, euros, porcentaje } from "./dinero";
import { LISTA_CATEGORIAS, origenDe } from "./gastos";
import { nifValido, normalizarNif, pareceExtranjero } from "./nif";
import {
  caducada,
  contiene,
  fechaReal,
  limites,
  type Periodo,
} from "./trimestre";

import type { Emision } from "./emision";

/** Emitida: IVA repercutido. Recibida: IVA soportado. */
export type TipoFactura = "emitida" | "recibida";
export type EstadoFactura =
  | "leyendo"
  | "por_revisar"
  | "error"
  | "importada"
  /** Hecha aquí por error y anulada en Hacienda: no cuenta, pero su número queda gastado. */
  | "anulada";
/** Le falta que alguien la compruebe. */
export const pendiente = (f: { estado: EstadoFactura }) =>
  f.estado !== "importada" && f.estado !== "anulada";

export const CAMPOS = [
  "tipo",
  "nombre",
  "nif",
  "numero",
  "fecha",
  "lineas",
  "recargo",
  "retencion",
  "total",
] as const;
export type Campo = (typeof CAMPOS)[number];

const importe = z.number().int().min(-1e12).max(1e12);
export const LineaSchema = z.object({
  base: importe.nullable(),
  tipo: z.number().int().min(0).max(10000).nullable(),
  cuota: importe.nullable(),
});
export const DatosSchema = z.object({
  tipo: z.enum(["emitida", "recibida"]),
  /** Cliente si es emitida, proveedor si es recibida. */
  nombre: z.string().trim().max(200),
  nif: z.string().trim().max(30).transform(normalizarNif),
  numero: z.string().trim().max(80),
  fecha: z.string().max(10),
  lineas: z.array(LineaSchema).max(20),
  recargo: importe,
  retencion: importe,
  total: importe.nullable(),
  /** Parte del IVA soportado que se puede deducir (0 a 100). */
  deducible: z.number().int().min(0).max(100),
  /** Parte que cuenta como gasto en el IRPF (0 a 100). */
  renta: z.number().int().min(0).max(100).default(100),
  /** De qué país es la otra parte. */
  origen: z.enum(["es", "ue", "fuera"]).default("es"),
  /** Clase de gasto. Nula si no se sabe o si es un ingreso. */
  categoria: z.enum(LISTA_CATEGORIAS).nullable().default(null),
  /** La persona vio el aviso de gasto dudoso y decidió deducir más de lo propuesto. */
  dudoso: z.boolean().default(false),
});
export type Linea = z.infer<typeof LineaSchema>;
export type Datos = z.infer<typeof DatosSchema>;

/** Valores de lo que no existía en las facturas guardadas con versiones anteriores. */
export const CAMPOS_NUEVOS = {
  renta: 100,
  origen: "es",
  categoria: null,
  dudoso: false,
} as const;

export const datosVacios = (tipo: TipoFactura = "recibida"): Datos => ({
  tipo,
  nombre: "",
  nif: "",
  numero: "",
  fecha: "",
  lineas: [{ base: null, tipo: 2100, cuota: null }],
  recargo: 0,
  retencion: 0,
  total: null,
  deducible: 100,
  ...CAMPOS_NUEVOS,
});

export type Parte = { nombre: string; nif: string };
/** Lo que se guarda de la lectura automática, además de los datos propuestos. */
export type Lectura = {
  emisor: Parte;
  receptor: Parte;
  dudas: Campo[];
  avisos: string[];
  /** Quién la leyó: la IA o el lector gratuito. */
  lector?: "ia" | "local";
};

export type Factura = {
  id: string;
  trimestreId: number;
  estado: EstadoFactura;
  datos: Datos;
  lectura: Lectura | null;
  error: string | null;
  archivo: string | null;
  archivoNombre: string | null;
  mime: string | null;
  creada: string;
  importada: string | null;
  /** Solo en las facturas hechas con la aplicación: no se corrigen ni se borran. */
  emision: Emision | null;
};

/** Sin IVA y de otro país: quien la recibe declara el IVA español y, a la vez, lo deduce. */
export const conInversion = (d: Datos) =>
  d.tipo === "recibida" && d.origen !== "es" && d.lineas.every((l) => !l.cuota);
/** Un proveedor de fuera que cobra IVA: ese IVA no se puede deducir aquí. */
export const conIvaExtranjero = (d: Datos) =>
  d.tipo === "recibida" && d.origen !== "es" && !conInversion(d);

/** Suma de la factura según sus líneas, recargo y retención. */
export const totalCalculado = (d: Datos) =>
  d.lineas.reduce((t, l) => t + (l.base ?? 0) + (l.cuota ?? 0), 0) +
  d.recargo -
  d.retencion;

export type Nota = { campo: Campo; texto: string };
export type Comprobacion = { errores: Nota[]; avisos: Nota[] };

const TIPOS_HABITUALES = [0, 400, 1000, 2100];

/**
 * Comprueba los datos antes de importarlos.
 * Los errores impiden importar; los avisos piden una mirada, pero no bloquean.
 */
export function comprobar(
  d: Datos,
  contexto: { periodo: Periodo; nifNegocio: string },
): Comprobacion {
  const errores: Nota[] = [];
  const avisos: Nota[] = [];
  const error = (campo: Campo, texto: string) => errores.push({ campo, texto });
  const aviso = (campo: Campo, texto: string) => avisos.push({ campo, texto });
  const quien = d.tipo === "emitida" ? "cliente" : "proveedor";

  if (!d.nombre.trim()) error("nombre", `Escribe el nombre del ${quien}.`);

  const nif = normalizarNif(d.nif);
  if (!nif)
    aviso(
      "nif",
      d.tipo === "emitida"
        ? "Sin NIF. Solo es correcto si el cliente es un particular."
        : "Sin NIF del proveedor no podrás deducir este IVA.",
    );
  else if (nif === normalizarNif(contexto.nifNegocio))
    aviso("nif", `Este es el NIF de tu negocio. Aquí va el del ${quien}.`);
  else if (pareceExtranjero(nif) && d.origen === "es")
    aviso("nif", "Es un NIF de otro país. Cambia el país de la factura.");
  else if (d.origen === "es" && !nifValido(nif))
    aviso("nif", "La letra o el número de control no cuadra. Compruébalo.");

  if (!d.numero.trim()) error("numero", "Escribe el número de factura.");

  if (!d.fecha) error("fecha", "Indica la fecha de la factura.");
  else if (!fechaReal(d.fecha)) error("fecha", "Esta fecha no existe.");
  else if (!contiene(contexto.periodo, d.fecha)) {
    if (d.tipo === "emitida")
      error(
        "fecha",
        "Una factura que haces tú va siempre en el trimestre de su fecha.",
      );
    else if (d.fecha > limites(contexto.periodo).hasta)
      error("fecha", "Es posterior a este trimestre: va en el siguiente.");
    else if (caducada(d.fecha, contexto.periodo))
      aviso("fecha", "Tiene más de 4 años: su IVA ya no se puede deducir.");
    else
      aviso(
        "fecha",
        "Es de un trimestre anterior. Entra en este, que es el que estás haciendo.",
      );
  }

  if (!d.lineas.length) error("lineas", "Añade al menos una base con su IVA.");
  const completas = d.lineas.every(
    (l) => l.base !== null && l.tipo !== null && l.cuota !== null,
  );
  if (!completas)
    error("lineas", "Completa la base, el porcentaje y el importe de IVA.");
  for (const l of d.lineas) {
    if (
      d.origen === "es" &&
      l.tipo !== null &&
      !TIPOS_HABITUALES.includes(l.tipo)
    )
      aviso(
        "lineas",
        `El ${porcentaje(l.tipo)} no es un tipo de IVA habitual.`,
      );
    if (l.base === null || l.tipo === null || l.cuota === null) continue;
    const esperada = cuotaDe(l.base, l.tipo);
    // Margen para tickets que redondean artículo por artículo.
    if (Math.abs(esperada - l.cuota) > 5)
      aviso(
        "lineas",
        `El ${porcentaje(l.tipo)} de ${euros(l.base)} son ${euros(esperada)}, no ${euros(l.cuota)}.`,
      );
  }
  if (completas && conIvaExtranjero(d))
    aviso(
      "lineas",
      "Este IVA es de otro país: no se deduce, pero cuenta como gasto. Pídeles que te facturen como empresa, sin IVA.",
    );
  if (completas && d.total !== null) {
    const suma = totalCalculado(d);
    if (Math.abs(suma - d.total) > 2)
      aviso(
        "total",
        `La suma da ${euros(suma)} y la factura dice ${euros(d.total)}.`,
      );
  }
  return { errores, avisos };
}

/** Pasa los datos de emitida a recibida (o al revés) usando la otra parte leída en la factura. */
export function cambiarTipo(
  d: Datos,
  tipo: TipoFactura,
  lectura: Lectura | null,
): Datos {
  if (d.tipo === tipo) return d;
  const otra =
    lectura && (tipo === "emitida" ? lectura.receptor : lectura.emisor);
  return {
    ...d,
    tipo,
    deducible: 100,
    renta: 100,
    categoria: null,
    dudoso: false,
    ...(otra
      ? {
          nombre: otra.nombre,
          nif: normalizarNif(otra.nif),
          origen: origenDe(otra.nif, otra.nombre),
        }
      : {}),
  };
}
