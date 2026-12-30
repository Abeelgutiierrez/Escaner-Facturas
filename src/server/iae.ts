import type { Epigrafe } from "@/domain/actividad";
import tabla from "./iae.json";

/** Tarifas del IAE (Real Decreto Legislativo 1175/1990). */
const simple = (s: string) =>
  s
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase();
const EPIGRAFES = (tabla as [1 | 2 | 3, string, string][]).map(
  ([seccion, codigo, nombre]) => ({
    e: { seccion, codigo, nombre } satisfies Epigrafe,
    texto: ` ${simple(nombre)}`,
  }),
);
/** Oficios de hoy que la lista, de 1990, llama de otra manera. */
const HOY: [RegExp, string[]][] = [
  [/estilis|asesor\w* de imagen|maquilla|unas|estetic/, ["1-972.2", "1-972.1"]],
  [/peluquer/, ["1-972.1"]],
  [/disen\w* (grafic|web)|ilustrad|maqueta/, ["2-322", "2-399", "1-844"]],
  [/disen\w* de interior|interioris|decorador/, ["2-432"]],
  [/program|desarroll|informatic|web|app|datos/, ["2-763", "2-762", "1-845"]],
  [/fotogra|video|filmmaker/, ["1-973.1", "1-961.1"]],
  [
    /influencer|youtuber|creador\w* de contenido|community|marketing|publici|redes sociales/,
    ["2-751", "1-844"],
  ],
  [
    /profe|maestr|docente|clases|academia|formador|ensen/,
    ["2-826", "2-821", "2-822", "1-933.9", "1-932.1"],
  ],
  [/entrenador|personal trainer|yoga|pilates|gimnas/, ["2-826", "1-967.2"]],
  [/psicolog|terapeut/, ["2-776"]],
  [/masaj|dietis|nutricion/, ["2-839"]],
  [/fisio|enferm|podolog|logoped/, ["2-836", "2-841"]],
  [/consultor|coach|asesor/, ["2-799", "1-849.9", "1-842"]],
  [/comercial|representante|vendedor/, ["2-511"]],
  [/repartidor|transport|mensajer|rider/, ["1-722", "1-849.5"]],
  [/taxi|vtc/, ["1-721.2"]],
  [/bar|cafeter/, ["1-673.2", "1-672.1"]],
  [/restaurant|cociner|chef/, ["1-671.5", "1-677.9"]],
  [/tienda online|ecommerce|comercio electronico/, ["1-665"]],
  [/ropa|moda|boutique/, ["1-651.2"]],
  [/electricis/, ["1-504.1"]],
  [/fontaner/, ["1-504.2"]],
  [/albanil|reforma|obra/, ["1-501.3"]],
  [/pintor|pintura/, ["1-505.6", "2-861"]],
  [/limpieza/, ["1-922.1"]],
  [/inmobiliari/, ["1-834", "2-724"]],
  [/traduc|interprete/, ["2-774"]],
  [/escritor|redactor|periodis|copy/, ["2-864", "2-863"]],
  [/music|cantante|dj/, ["3-039", "3-031"]],
];

const clave = (e: Epigrafe) => `${e.seccion}-${e.codigo}`;
/** Busca por oficio, por palabras o por código. Como mucho, doce. */
export function buscarIae(consulta: string): Epigrafe[] {
  const q = simple(consulta).trim();
  if (q.length < 2) return [];
  if (/^\d/.test(q))
    return EPIGRAFES.filter(({ e }) => e.codigo.startsWith(q))
      .slice(0, 12)
      .map(({ e }) => e);
  const claves = HOY.filter(([r]) => r.test(q)).flatMap(([, c]) => c);
  const delOficio = claves.flatMap(
    (c) => EPIGRAFES.find(({ e }) => clave(e) === c)?.e ?? [],
  );
  // «abogada» encuentra «Abogados»: se compara el principio de cada palabra.
  const palabras = q
    .split(/[^a-z0-9]+/)
    .filter((p) => p.length > 2)
    .map((p) => p.slice(0, Math.max(4, p.length - 2)));
  const porPalabras = palabras.length
    ? EPIGRAFES.filter(({ texto }) =>
        palabras.every(
          (p) => texto.includes(` ${p}`) || texto.includes(`-${p}`),
        ),
      )
        // Lo corto y lo profesional, antes que las industrias.
        .sort(
          (a, b) =>
            Number(a.e.seccion === 1) - Number(b.e.seccion === 1) ||
            a.texto.length - b.texto.length,
        )
        .map(({ e }) => e)
    : [];
  return [...new Set([...delOficio, ...porPalabras])].slice(0, 12);
}
