import Link from "next/link";
import { euros } from "@/domain/dinero";

/** Los trimestres como matrices de un talonario: se ve el importe y se salta a cualquiera. */
export function Talonario({
  actual,
  trimestres,
}: {
  actual: number;
  trimestres: {
    id: number;
    codigo: string;
    nombre: string;
    resultado: number;
  }[];
}) {
  return (
    <nav className="talonario" aria-label="Trimestres">
      {trimestres.map((t) => (
        <Link
          key={t.id}
          href={`/trimestre/${t.id}`}
          aria-current={t.id === actual ? "page" : undefined}
          title={t.nombre}
        >
          <b>{t.codigo}</b>
          <span>{euros(Math.abs(t.resultado))}</span>
          <small>
            {t.resultado < 0
              ? "A tu favor"
              : t.resultado
                ? "A pagar"
                : "Nada que pagar"}
          </small>
        </Link>
      ))}
    </nav>
  );
}
