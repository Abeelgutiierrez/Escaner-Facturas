"use client";
import { Plus } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import {
  meses,
  nombrePropuesto,
  type NumeroTrimestre,
  type Periodo,
} from "@/domain/trimestre";
import { api, mensaje } from "@/lib/api";
import { Dialogo } from "./dialogo";

export function CampoPeriodo({
  periodo,
  alCambiar,
}: {
  periodo: Periodo;
  alCambiar: (p: Periodo) => void;
}) {
  return (
    <div className="dos-campos">
      <label className="campo">
        Trimestre
        <select
          value={periodo.numero}
          onChange={(e) =>
            alCambiar({
              ...periodo,
              numero: Number(e.target.value) as NumeroTrimestre,
            })
          }
        >
          {([1, 2, 3, 4] as const).map((n) => (
            <option key={n} value={n}>
              {n}.º, {meses({ anio: 0, numero: n })}
            </option>
          ))}
        </select>
      </label>
      <label className="campo">
        Año
        <input
          type="number"
          min={2000}
          max={2100}
          required
          value={periodo.anio || ""}
          onChange={(e) =>
            alCambiar({ ...periodo, anio: Number(e.target.value) })
          }
        />
      </label>
    </div>
  );
}

export function NuevoTrimestre({
  propuesto,
  clase = "boton",
}: {
  propuesto: Periodo;
  clase?: string;
}) {
  const router = useRouter();
  const [abierto, setAbierto] = useState(false);
  const [periodo, setPeriodo] = useState(propuesto);
  const [error, setError] = useState("");
  const [enviando, setEnviando] = useState(false);
  return (
    <>
      <button
        type="button"
        className={clase}
        onClick={() => {
          setPeriodo(propuesto);
          setError("");
          setAbierto(true);
        }}
      >
        <Plus size={18} aria-hidden /> Nuevo trimestre
      </button>
      <Dialogo
        abierto={abierto}
        alCerrar={() => setAbierto(false)}
        titulo="Nuevo trimestre"
      >
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            setEnviando(true);
            try {
              const { id } = await api<{ id: number }>(
                "POST",
                "trimestres",
                periodo,
              );
              setAbierto(false);
              router.push(`/trimestre/${id}`);
              router.refresh();
            } catch (x) {
              setError(mensaje(x));
            }
            setEnviando(false);
          }}
        >
          <p>
            Se creará «{nombrePropuesto(periodo)}» con el Excel en blanco. Los
            demás trimestres no cambian.
          </p>
          <CampoPeriodo periodo={periodo} alCambiar={setPeriodo} />
          {error && (
            <p className="error" role="alert">
              {error}
            </p>
          )}
          <footer>
            <button
              type="button"
              className="boton suave"
              onClick={() => setAbierto(false)}
            >
              Cancelar
            </button>
            <button className="boton" disabled={enviando}>
              Crear trimestre
            </button>
          </footer>
        </form>
      </Dialogo>
    </>
  );
}
