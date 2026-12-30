"use client";
import { ChevronDown, Plus } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { api, mensaje } from "@/lib/api";
import { Dialogo } from "./dialogo";

export type Anio = {
  anio: number;
  /** Los cuatro trimestres, del 1T al 4T. */
  estados: ("falta" | "abierto" | "finalizado" | "enviado")[];
};
const resumen = (e: Anio["estados"]) => {
  const n = (x: string) => e.filter((y) => y === x).length;
  const partes = [
    n("enviado") &&
      `${n("enviado")} ${n("enviado") > 1 ? "enviados" : "enviado"}`,
    n("finalizado") &&
      `${n("finalizado")} ${n("finalizado") > 1 ? "finalizados" : "finalizado"}`,
    n("abierto") &&
      `${n("abierto")} ${n("abierto") > 1 ? "abiertos" : "abierto"}`,
  ].filter(Boolean);
  return partes.join(", ");
};

/** Desplegable de años, con sus trimestres y el «+» para abrir otro. */
export function Anios({
  actual,
  anios,
  base,
}: {
  actual: number;
  anios: Anio[];
  /** Pantalla a la que se vuelve al elegir año: /registro o /impuestos. */
  base: string;
}) {
  const router = useRouter();
  const menu = useRef<HTMLDetailsElement>(null);
  const [abierto, setAbierto] = useState(false);
  const [anio, setAnio] = useState(0);
  const [error, setError] = useState("");
  const [enviando, setEnviando] = useState(false);
  const cerrar = () => menu.current?.removeAttribute("open");
  useEffect(() => {
    const fuera = (e: Event) => {
      if (!menu.current?.contains(e.target as Node)) cerrar();
    };
    const escape = (e: KeyboardEvent) => {
      if (e.key !== "Escape" || !menu.current?.open) return;
      cerrar();
      menu.current.querySelector("summary")?.focus();
    };
    document.addEventListener("pointerdown", fuera);
    document.addEventListener("keydown", escape);
    return () => {
      document.removeEventListener("pointerdown", fuera);
      document.removeEventListener("keydown", escape);
    };
  }, []);
  return (
    <>
      <details className="anios" ref={menu}>
        <summary>
          <span className="oculto">Año </span>
          {actual}
          <ChevronDown size={22} aria-hidden />
        </summary>
        <div>
          <ul>
            {anios.map((a) => (
              <li key={a.anio}>
                <Link
                  href={`${base}?anio=${a.anio}`}
                  aria-current={a.anio === actual ? "true" : undefined}
                  onClick={cerrar}
                >
                  <b>{a.anio}</b>
                  <span className="cuatro" aria-hidden>
                    {a.estados.map((e, i) => (
                      <i key={i} className={e} />
                    ))}
                  </span>
                  <small>{resumen(a.estados)}</small>
                </Link>
              </li>
            ))}
          </ul>
          <button
            type="button"
            onClick={() => {
              cerrar();
              const hay = new Set(anios.map((a) => a.anio));
              let libre = Math.max(...hay) + 1;
              // Si queda un hueco entre dos años, se propone antes.
              for (let y = Math.min(...hay); y < libre; y++)
                if (!hay.has(y)) libre = y;
              setAnio(libre);
              setError("");
              setAbierto(true);
            }}
          >
            <Plus size={20} aria-hidden /> Abrir otro año
          </button>
        </div>
      </details>
      <Dialogo
        abierto={abierto}
        alCerrar={() => setAbierto(false)}
        titulo="Abrir otro año"
      >
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            setEnviando(true);
            setError("");
            try {
              await api("POST", "anios", { anio });
              setAbierto(false);
              router.push(`${base}?anio=${anio}`);
              router.refresh();
            } catch (x) {
              setError(mensaje(x));
            }
            setEnviando(false);
          }}
        >
          <p>Se crean sus cuatro trimestres, vacíos. Los demás no cambian.</p>
          <label className="campo">
            Año
            <input
              type="number"
              min={2000}
              max={2100}
              required
              value={anio || ""}
              onChange={(e) => setAnio(Number(e.target.value))}
            />
          </label>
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
              Abrir {anio || "año"}
            </button>
          </footer>
        </form>
      </Dialogo>
    </>
  );
}
