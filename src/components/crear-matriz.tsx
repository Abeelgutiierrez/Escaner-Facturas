"use client";
import { Plus } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import type { Periodo } from "@/domain/trimestre";
import { api, mensaje } from "@/lib/api";

/** Hueco de un trimestre que aún no existe: al pulsarlo, se crea. */
export function CrearMatriz({
  periodo,
  base,
}: {
  periodo: Periodo;
  base: string;
}) {
  const router = useRouter();
  const [enviando, setEnviando] = useState(false);
  const [error, setError] = useState("");
  return (
    <button
      type="button"
      disabled={enviando}
      onClick={async () => {
        setEnviando(true);
        setError("");
        try {
          const { id } = await api<{ id: number }>(
            "POST",
            "trimestres",
            periodo,
          );
          router.push(`${base}${id}`);
          router.refresh();
        } catch (e) {
          setError(mensaje(e));
        }
        setEnviando(false);
      }}
    >
      <b>
        {periodo.numero}T {periodo.anio}
      </b>
      <span>
        <Plus size={18} aria-hidden /> Crear
      </span>
      {error && <small role="alert">{error}</small>}
    </button>
  );
}
