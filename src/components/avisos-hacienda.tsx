import { CircleAlert } from "lucide-react";
import Link from "next/link";
import type { Aviso } from "@/server/verifactu";

/** Lo que hay que atender de Verifactu. No se puede cerrar: se va cuando se arregla. */
export function AvisosHacienda({ avisos }: { avisos: Aviso[] }) {
  if (!avisos.length) return null;
  return (
    <ul className="avisos-hacienda" aria-label="Avisos de Verifactu">
      {avisos.map((a) => (
        <li key={a.texto} className={a.tipo}>
          <CircleAlert size={18} aria-hidden />
          <span>{a.texto}</span>
          {a.enlace && <Link href={a.enlace}>Ver</Link>}
        </li>
      ))}
    </ul>
  );
}
