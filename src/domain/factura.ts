import { z } from "zod";
import { cuotaDe, euros, porcentaje } from "./dinero";
import { nifValido, normalizarNif, pareceExtranjero } from "./nif";
import { contiene, fechaReal, type Periodo } from "./trimestre";

/** Emitida: IVA repercutido. Recibida: IVA soportado. */
export type TipoFactura = "emitida" | "recibida";
export type EstadoFactura = "leyendo" | "por_revisar" | "error" | "importada";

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
});
export type Linea = z.infer<typeof LineaSchema>;
export type Datos = z.infer<typeof DatosSchema>;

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
};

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
  else if (pareceExtranjero(nif))
    aviso(
      "nif",
      "NIF de otro país. Estas operaciones se declaran aparte: consúltalo con tu gestoría.",
    );
  else if (!nifValido(nif))
    aviso("nif", "La letra o el número de control no cuadra. Compruébalo.");

  if (!d.numero.trim()) error("numero", "Escribe el número de factura.");

  if (!d.fecha) error("fecha", "Indica la fecha de la factura.");
  else if (!fechaReal(d.fecha)) error("fecha", "Esta fecha no existe.");
  else if (!contiene(contexto.periodo, d.fecha))
    aviso("fecha", "La fecha no es de este trimestre.");

  if (!d.lineas.length) error("lineas", "Añade al menos una base con su IVA.");
  const completas = d.lineas.every(
    (l) => l.base !== null && l.tipo !== null && l.cuota !== null,
  );
  if (!completas)
    error("lineas", "Completa la base, el porcentaje y el importe de IVA.");
  for (const l of d.lineas) {
    if (l.tipo !== null && !TIPOS_HABITUALES.includes(l.tipo))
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
    ...(otra ? { nombre: otra.nombre, nif: normalizarNif(otra.nif) } : {}),
  };
}
