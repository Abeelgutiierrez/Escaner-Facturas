import Link from "next/link";
import { euros } from "@/domain/dinero";
import type { Periodo } from "@/domain/trimestre";
import { CrearMatriz } from "./crear-matriz";

export type Matriz = {
  periodo: Periodo;
  /** Nula si ese trimestre todavía no se ha creado. */
  hay: {
    href: string;
    nombre: string;
    resultado: number;
    estado: "abierto" | "finalizado" | "enviado";
    aqui: boolean;
  } | null;
};
/** Los cuatro trimestres del año como matrices de un talonario: se ve el importe y se salta a cualquiera. */
export function Talonario({
  matrices,
  base,
}: {
  matrices: Matriz[];
  base: string;
}) {
  return (
    <nav className="talonario" aria-label="Trimestres">
      {matrices.map(({ periodo: p, hay }) =>
        hay ? (
          <Link
            key={p.numero}
            href={hay.href}
            aria-current={hay.aqui ? "page" : undefined}
            title={hay.nombre}
          >
            <b>
              {p.numero}T {p.anio}
              {hay.estado !== "abierto" && (
                <em>{hay.estado === "enviado" ? "Enviado" : "Finalizado"}</em>
              )}
            </b>
            <span>{euros(Math.abs(hay.resultado))}</span>
            <small>
              {hay.resultado < 0
                ? "A tu favor"
                : hay.resultado
                  ? "A pagar"
                  : "Nada que pagar"}
            </small>
          </Link>
        ) : (
          <CrearMatriz key={p.numero} periodo={p} base={base} />
        ),
      )}
    </nav>
  );
}
