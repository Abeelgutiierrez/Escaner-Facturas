"use client";
import { useRouter } from "next/navigation";

/** Salta a cualquier trimestre, abierto o cerrado. */
export function OtroTrimestre({
  trimestres,
}: {
  trimestres: { id: number; nombre: string }[];
}) {
  const router = useRouter();
  return (
    <select
      className="otro-trimestre"
      aria-label="Ver otro trimestre"
      value=""
      onChange={(e) => router.push(`/trimestre/${e.target.value}`)}
    >
      <option value="" disabled>
        Ver otro trimestre
      </option>
      {trimestres.map((t) => (
        <option key={t.id} value={t.id}>
          {t.nombre}
        </option>
      ))}
    </select>
  );
}
