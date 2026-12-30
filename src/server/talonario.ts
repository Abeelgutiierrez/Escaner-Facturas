import type { Anio } from "@/components/anios";
import type { Matriz } from "@/components/talonario";
import { limites, type Trimestre } from "@/domain/trimestre";
import { trimestreActual } from "./trimestres";

const estado = (t: Trimestre) =>
  t.enviado ? "enviado" : t.estado === "cerrado" ? "finalizado" : "abierto";
const NUMEROS = [1, 2, 3, 4] as const;

/** Lo que enseñan el desplegable de años y las matrices de los trimestres. */
export function talonario(
  todos: Trimestre[],
  aqui: Trimestre,
  base: string,
  resultado: (t: Trimestre) => number,
): { anios: Anio[]; matrices: Matriz[] } {
  const de = (anio: number, numero: number) =>
    todos.find((t) => t.anio === anio && t.numero === numero);
  return {
    anios: [...new Set(todos.map((t) => t.anio))]
      .sort((a, b) => b - a)
      .map((anio) => ({
        anio,
        estados: NUMEROS.map((n) => {
          const t = de(anio, n);
          return t ? estado(t) : "falta";
        }),
      })),
    matrices: NUMEROS.map((numero) => {
      const t = de(aqui.anio, numero);
      return {
        periodo: { anio: aqui.anio, numero },
        hay: t
          ? {
              href: `${base}${t.id}`,
              nombre: t.nombre,
              resultado: resultado(t),
              estado: estado(t),
              aqui: t.id === aqui.id,
            }
          : null,
      };
    }),
  };
}

/** Al elegir un año: el trimestre que se está haciendo si es de ese año; si no, el primero sin acabar o el último. */
export function trimestreDeAnio(todos: Trimestre[], anio?: number) {
  const actual = trimestreActual();
  if (!anio) return actual ?? todos[0];
  if (actual?.anio === anio) return actual;
  const suyos = todos
    .filter((t) => t.anio === anio)
    .sort((a, b) => limites(a).desde.localeCompare(limites(b).desde));
  return suyos.find((t) => t.estado === "abierto") ?? suyos.at(-1);
}
