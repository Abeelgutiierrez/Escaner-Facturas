import { z } from "zod";
import { LEY_IVA, type Norma } from "./normas";

/** A qué se dedica el negocio: de aquí salen las reglas que le tocan. */
export const PerfilSchema = z.object({
  /** Sección y epígrafe del IAE, por ejemplo «2-763». */
  iae: z
    .string()
    .regex(/^[123]-\d{3}(\.\d{1,2})?$/)
    .nullable(),
  iaeNombre: z.string().max(500),
  /** Lo mismo, con palabras de la persona: «asesora de imagen». */
  actividad: z.string().trim().max(120),
  /** Fecha de alta en Hacienda, o vacío. */
  alta: z.string().max(10),
  /** La actividad está exenta de IVA. */
  exenta: z.boolean(),
  /** Estimación directa simplificada: suma un 5 % de gastos de difícil justificación. */
  simplificada: z.boolean(),
  /** Rendimiento neto del año anterior, en céntimos. Nulo si no se sabe. */
  rendimientoAnterior: z.number().int().min(-1e12).max(1e12).nullable(),
  /** ¿Al menos el 70 % de los ingresos lleva retención? */
  retenciones: z.enum(["auto", "si", "no"]),
  /** Parte de la vivienda que se usa para trabajar (0 si hay local). */
  casa: z.number().int().min(0).max(100),
  /** IVA a compensar que venía de antes de usar la aplicación, en céntimos. */
  compensar: z.number().int().min(0).max(1e12),
});
export type Perfil = z.infer<typeof PerfilSchema>;
export const PERFIL_VACIO: Perfil = {
  iae: null,
  iaeNombre: "",
  actividad: "",
  alta: "",
  exenta: false,
  simplificada: true,
  rendimientoAnterior: null,
  retenciones: "auto",
  casa: 0,
  compensar: 0,
};

export type Epigrafe = { seccion: 1 | 2 | 3; codigo: string; nombre: string };
export const claveIae = (e: Epigrafe) => `${e.seccion}-${e.codigo}`;
export const SECCIONES = {
  1: "Empresarial",
  2: "Profesional",
  3: "Artística",
} as const;
export const leerIae = (iae: string | null) => {
  const [seccion, codigo] = (iae ?? "").split("-");
  return codigo ? { seccion: Number(seccion), codigo } : null;
};
/** Los profesionales y artistas llevan retención en sus facturas; las empresas, no. */
export const esProfesional = (p: Perfil) => (leerIae(p.iae)?.seccion ?? 0) >= 2;

const simple = (s: string) =>
  s
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase();

/** Lo que la actividad cambia en los gastos. */
export function rasgos(p: Perfil) {
  const e = leerIae(p.iae);
  const texto = simple(`${p.actividad} ${p.iaeNombre}`);
  const es = (seccion: number, codigos: RegExp) =>
    e?.seccion === seccion && codigos.test(e.codigo);
  return {
    /** La ropa es su herramienta o su mercancía. */
    ropa:
      es(1, /^(613|651|665|971)/) ||
      es(3, /^0[1-3]/) ||
      /estilis|moda|asesor\w* de imagen|vestuari|confeccion|modista|sastre|actor|actri|modelo de|influencer/.test(
        texto,
      ),
    /** La comida es su mercancía. */
    comida:
      es(1, /^(611|612|64|67|68)/) ||
      /restaurante|cociner|catering|hosteler|cafeteria|pasteler/.test(texto),
    /** El coche se presume afecto al 100 % (artículo 95.Tres.2.ª de la Ley del IVA). */
    vehiculo:
      es(2, /^(511|825)/) ||
      es(1, /^(72|757|849\.5|933\.1)/) ||
      /(agente|representante) comercial|taxi|transportista|repartidor|autoescuela|vtc/.test(
        texto,
      ),
  };
}

export type Exencion = { motivo: string; norma: Norma };
/** Exención de IVA que suele tocarle a un epígrafe. La persona la confirma. */
export function exencionDe(iae: string | null): Exencion | null {
  const e = leerIae(iae);
  if (!e) return null;
  const es = (seccion: number, codigos: RegExp) =>
    e.seccion === seccion && codigos.test(e.codigo);
  if (es(1, /^(931|932|933\.9)/) || es(2, /^(821|822|823|824|826)/))
    return {
      motivo:
        "Las clases sobre materias de los planes de estudio están exentas. Las de ocio, como yoga o baile, y las de conducir no suelen estarlo.",
      norma: { ...LEY_IVA(20), texto: "artículo 20.Uno.9.º y 10.º" },
    };
  if (es(1, /^(941|942\.[19]|943)/) || es(2, /^(776|83[1-4678])/))
    return {
      motivo:
        "Prevenir, diagnosticar y tratar enfermedades está exento. Lo que no es asistencia sanitaria, como los tratamientos estéticos, lleva IVA.",
      norma: { ...LEY_IVA(20), texto: "artículo 20.Uno.3.º y 5.º" },
    };
  if (es(1, /^(82|832\.1)/) || es(2, /^712/))
    return {
      motivo: "Los seguros y su mediación están exentos.",
      norma: { ...LEY_IVA(20), texto: "artículo 20.Uno.16.º" },
    };
  return null;
}
