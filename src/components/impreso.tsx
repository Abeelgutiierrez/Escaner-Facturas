"use client";
import { Check, ChevronDown, CircleAlert, ExternalLink } from "lucide-react";
import { useState } from "react";
import { euros, numero, porcentaje } from "@/domain/dinero";
import type { Casilla, Modelo, NumeroModelo } from "@/domain/modelos";

/** Ficha de cada modelo en la Sede electrónica de la Agencia Tributaria. */
const SEDE: Record<NumeroModelo, string> = {
  "303": "G414",
  "130": "G601",
  "111": "GH01",
  "115": "GH02",
};

/** Un modelo de Hacienda con sus casillas numeradas, como el impreso de verdad. */
export function Impreso({
  m,
  abierto,
  enviado,
}: {
  m: Modelo;
  abierto: boolean;
  enviado: boolean;
}) {
  return (
    <details className={`impreso ${m.toca ? "" : "no-toca"}`} open={abierto}>
      <summary>
        <span className="modelo">
          <small>Modelo</small>
          {m.numero}
        </span>
        <span className="que">
          <b>{m.nombre}</b>
          <small>{m.veredicto}</small>
        </span>
        {m.toca && (
          <span className="cuanto">{euros(Math.abs(m.resultado))}</span>
        )}
        <ChevronDown size={24} aria-hidden />
      </summary>
      <div className="impreso-dentro">
        {m.toca &&
          !enviado &&
          m.avisos.map((a) => (
            <p key={a} className="cinta">
              <CircleAlert size={18} aria-hidden /> <span>{a}</span>
            </p>
          ))}
        {m.bloques.map((b) => {
          // Como en el impreso, lo que está a cero no se rellena.
          const filas = b.filas.filter(
            (f) =>
              f.suma ||
              f.casillas.some((c) => c.unidad !== "tipo" && c.valor !== 0),
          );
          return (
            filas.length > 0 && (
              <section key={b.titulo}>
                <h3>{b.titulo}</h3>
                {filas.map((f) => (
                  <div key={f.texto} className={f.suma ? "fila suma" : "fila"}>
                    <span>{f.texto}</span>
                    <span className="casillas">
                      {f.casillas.map((c) => (
                        <UnaCasilla key={c.n} c={c} />
                      ))}
                    </span>
                  </div>
                ))}
              </section>
            )
          );
        })}
        {m.toca && !enviado && (
          <p className="nota">
            Pulsa una casilla para copiar su importe. Las que no salen van a
            cero.{" "}
            <a
              href={`https://sede.agenciatributaria.gob.es/Sede/procedimientoini/${SEDE[m.numero]}.shtml`}
              target="_blank"
              rel="noreferrer"
            >
              Presentarlo en Hacienda <ExternalLink size={15} aria-hidden />
            </a>
          </p>
        )}
      </div>
    </details>
  );
}

function UnaCasilla({ c }: { c: Casilla }) {
  const [copiada, setCopiada] = useState(false);
  const texto =
    c.unidad === "personas"
      ? String(c.valor)
      : c.unidad === "tipo"
        ? porcentaje(c.valor)
        : numero(c.valor);
  if (c.unidad === "tipo")
    return (
      <span className="casilla tipo">
        <i>{c.n}</i>
        <span>{texto}</span>
      </span>
    );
  return (
    <button
      type="button"
      className="casilla"
      onClick={async () => {
        try {
          // Sin puntos de miles: así lo admite el formulario de Hacienda.
          await navigator.clipboard.writeText(texto.replaceAll(".", ""));
          setCopiada(true);
          setTimeout(() => setCopiada(false), 1400);
        } catch {
          // Sin permiso para copiar, el importe sigue a la vista.
        }
      }}
    >
      <span className="oculto">Copiar la casilla </span>
      <i>{copiada ? <Check size={16} aria-hidden /> : c.n}</i>
      <span>{copiada ? "Copiada" : texto}</span>
      <span className="oculto" role="status">
        {copiada && `Casilla ${c.n} copiada`}
      </span>
    </button>
  );
}
