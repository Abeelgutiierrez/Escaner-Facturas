import { z } from "zod";
import { cuotaDe, redondear } from "./dinero";
import { nifValido, normalizarNif } from "./nif";
import { fechaCorta, fechaReal } from "./trimestre";

/** Facturas que se hacen con la aplicación (artículo 6 del Reglamento de facturación). */
const texto = (max: number) => z.string().trim().max(max);
export const ClienteSchema = z.object({
  nombre: texto(200),
  nif: texto(30).transform(normalizarNif),
  domicilio: texto(250),
  origen: z.enum(["es", "ue", "fuera"]),
  /** Código del país (ISO 3166) de un cliente de fuera de la UE. */
  pais: z
    .string()
    .regex(/^[A-Z]{2}$/)
    .optional(),
});
export type DatosCliente = z.infer<typeof ClienteSchema>;
export type Cliente = DatosCliente & { id: number | null };

export const ConceptoSchema = z.object({
  texto: texto(300),
  /** En centésimas: 1,5 horas son 150. */
  cantidad: z.number().int().min(-1e8).max(1e8),
  /** Precio de una unidad sin IVA, en céntimos. */
  precio: z.number().int().min(0).max(1e10),
  /** Tipo de IVA en centésimas de punto. */
  tipo: z.union([
    z.literal(0),
    z.literal(400),
    z.literal(1000),
    z.literal(2100),
  ]),
});
export type Concepto = z.infer<typeof ConceptoSchema>;

export const PedidoSchema = z.object({
  cliente: ClienteSchema,
  fecha: z.string().max(10),
  /** Cuándo se hizo el trabajo o se cobró por adelantado, si no fue el día de la factura. */
  trabajo: z.string().max(10).optional(),
  conceptos: z.array(ConceptoSchema).min(1).max(40),
  /** Retención de IRPF en centésimas de punto. */
  retencion: z.number().int().min(0).max(4700),
  /** Solo en la primera factura: para seguir una numeración que ya existía. */
  numero: texto(40).optional(),
  /** Factura que se rectifica. */
  rectifica: z.string().max(60).optional(),
  motivo: texto(300).optional(),
  clase: z.enum(["R1", "R4"]).optional(),
});
/** Clases de rectificativa para Hacienda (artículo 80 de la Ley del IVA). */
export const CLASES = {
  R1: "Devolución, descuento o trabajo que no se hizo",
  R4: "Otro error: precio, concepto o datos",
} as const;
export type Pedido = z.infer<typeof PedidoSchema>;

export type Emisor = {
  nombre: string;
  nif: string;
  domicilio: string;
  /** Cómo se paga, por ejemplo un IBAN. */
  pago: string;
};
/** Copia de todo lo que pone la factura en el momento de hacerla. */
export type Emision = {
  emisor: Emisor;
  cliente: DatosCliente;
  conceptos: Concepto[];
  retencion: number;
  serie: string;
  correlativo: number;
  rectifica: {
    id: string;
    numero: string;
    fecha: string;
    motivo: string;
    clase?: keyof typeof CLASES;
  } | null;
  menciones: string[];
  /** Fecha de operación, solo si no es la de la factura (artículo 6.1.i del Reglamento de facturación). */
  trabajo?: string;
  /** Solo si se comunica a Hacienda: la dirección que lleva el código QR. */
  verifactu?: { entorno: "pruebas" | "real"; url: string };
};

export const importeDe = (c: Concepto) =>
  redondear((c.cantidad * c.precio) / 100);

export type Cuenta = {
  lineas: { base: number; tipo: number; cuota: number }[];
  base: number;
  iva: number;
  retencion: number;
  total: number;
};
/** El IVA se calcula sobre la suma de cada tipo, no concepto a concepto. */
export function cuentaDe(p: Pick<Pedido, "conceptos" | "retencion">): Cuenta {
  const bases = new Map<number, number>();
  for (const c of p.conceptos)
    bases.set(c.tipo, (bases.get(c.tipo) ?? 0) + importeDe(c));
  const lineas = [...bases]
    .sort(([a], [b]) => b - a)
    .map(([tipo, base]) => ({ base, tipo, cuota: cuotaDe(base, tipo) }));
  const base = lineas.reduce((s, l) => s + l.base, 0);
  const iva = lineas.reduce((s, l) => s + l.cuota, 0);
  const retencion = cuotaDe(base, p.retencion);
  return { lineas, base, iva, retencion, total: base + iva - retencion };
}

/** Lo que hay que escribir en la factura cuando no lleva IVA o rectifica a otra. */
export function mencionesDe(
  p: Pedido,
  rectificada: { numero: string; fecha: string } | null,
) {
  const sinIva = p.conceptos.some((c) => !c.tipo);
  return [
    ...(rectificada
      ? [
          `Factura rectificativa de la ${rectificada.numero}, del ${fechaCorta(rectificada.fecha)}. Motivo: ${p.motivo}.`,
        ]
      : []),
    ...(sinIva
      ? [
          p.cliente.origen === "ue"
            ? "Inversión del sujeto pasivo. Servicio no sujeto a IVA español (artículo 69 de la Ley 37/1992)."
            : p.cliente.origen === "fuera"
              ? "Servicio no sujeto a IVA español (artículo 69 de la Ley 37/1992)."
              : "Operación exenta de IVA (artículo 20 de la Ley 37/1992).",
        ]
      : []),
  ];
}

export type CampoPedido =
  "cliente" | "fecha" | "trabajo" | "conceptos" | "numero" | "motivo";
/** Lo que falta para poder emitirla. */
export function faltaEn(
  p: Pedido,
  { hoy, desde }: { hoy: string; desde: string | null },
): { campo: CampoPedido; texto: string }[] {
  const e: { campo: CampoPedido; texto: string }[] = [];
  const falta = faltaEnCliente(p.cliente);
  if (falta) e.push({ campo: "cliente", texto: falta });
  if (!fechaReal(p.fecha)) e.push({ campo: "fecha", texto: "Pon la fecha." });
  else if (p.fecha > hoy)
    e.push({ campo: "fecha", texto: "No puede ser una fecha futura." });
  else if (desde && p.fecha < desde)
    e.push({
      campo: "fecha",
      texto: `La última factura es del ${fechaCorta(desde)}. Esta no puede ser anterior.`,
    });
  if (p.trabajo !== undefined) {
    if (!fechaReal(p.trabajo))
      e.push({ campo: "trabajo", texto: "Pon el día o quítalo." });
    else if (p.trabajo > p.fecha)
      e.push({
        campo: "trabajo",
        texto: "No puede ser posterior a la factura.",
      });
    else if (Number(p.fecha.slice(0, 4)) - Number(p.trabajo.slice(0, 4)) > 4)
      e.push({
        campo: "trabajo",
        texto: "Hace más de 4 años. Revisa el año.",
      });
  }
  if (p.conceptos.some((c) => !c.texto || !c.cantidad))
    e.push({
      campo: "conceptos",
      texto: "Escribe qué has hecho y la cantidad en cada línea.",
    });
  else if (!cuentaDe(p).base)
    e.push({ campo: "conceptos", texto: "Pon el precio." });
  if (p.rectifica && !p.motivo)
    e.push({ campo: "motivo", texto: "Escribe por qué la rectificas." });
  return e;
}
export function faltaEnCliente(c: DatosCliente): string | null {
  if (!c.nombre) return "Elige un cliente o añade uno nuevo.";
  if (!c.nif) return "Falta el NIF del cliente.";
  if (c.origen === "es" && !nifValido(c.nif))
    return "El NIF del cliente no es correcto. Revisa los números y la letra.";
  if (c.origen === "fuera" && !c.pais) return "Elige el país del cliente.";
  if (!c.domicilio) return "Falta el domicilio fiscal del cliente.";
  return null;
}

/* ── Numeración ─────────────────────────────────────────────────────────── */

export type Numeracion = {
  prefijo: string;
  siguiente: number;
  ancho: number;
  /** Fecha de la última: la nueva no puede ser anterior. */
  desde: string | null;
};
export const numeroDe = (n: Numeracion) =>
  `${n.prefijo}${String(n.siguiente).padStart(n.ancho, "0")}`;
export function partirNumero(numero: string) {
  const m = /^(.*?)(\d{1,9})$/.exec(numero.trim());
  return m && { prefijo: m[1], n: Number(m[2]), ancho: m[2].length };
}

/**
 * Sigue la numeración de la última factura. Si la serie lleva el año, cada año
 * vuelve a empezar. Sin facturas anteriores, propone «2026-001».
 */
export function numeracion(
  anteriores: { numero: string; fecha: string }[],
  anio: number,
  rectificativa = false,
): Numeracion {
  const inicial = {
    prefijo: `${rectificativa ? "R-" : ""}${anio}-`,
    siguiente: 1,
    ancho: 3,
    desde: null,
  };
  const leidas = anteriores.flatMap((f) => {
    const p = partirNumero(f.numero);
    return p ? [{ ...p, fecha: f.fecha }] : [];
  });
  // Entre las de la última fecha, la del número más alto.
  const ultima = leidas.sort(
    (a, b) => b.fecha.localeCompare(a.fecha) || b.n - a.n,
  )[0];
  if (!ultima) return inicial;
  const anioUltima = ultima.fecha.slice(0, 4);
  const conAnio = [anioUltima, anioUltima.slice(2)].find((a) =>
    new RegExp(`(^|\\D)${a}(\\D|$)`).test(ultima.prefijo),
  );
  let { prefijo } = ultima;
  if (conAnio && Number(anioUltima) !== anio)
    prefijo = prefijo.replace(conAnio, String(anio).slice(-conAnio.length));
  const misma = leidas.filter((f) => f.prefijo === prefijo);
  return {
    prefijo,
    siguiente: Math.max(0, ...misma.map((f) => f.n)) + 1,
    ancho: ultima.ancho,
    desde:
      misma
        .map((f) => f.fecha)
        .sort()
        .at(-1) ?? null,
  };
}
