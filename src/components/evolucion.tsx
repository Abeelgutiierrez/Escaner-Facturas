"use client";
import Link from "next/link";
import { useState } from "react";
import { euros } from "@/domain/dinero";
import type { Totales } from "@/domain/libro";
import type { Periodo } from "@/domain/trimestre";

export type Barra = Periodo & { id: number; nombre: string } & Pick<
    Totales,
    "repercutido" | "soportado" | "resultado"
  >;

/** Escala con números redondos: 0, 500, 1.000… */
function escala(max: number) {
  const bruto = Math.max(max, 100) / 100 / 3;
  const orden = 10 ** Math.floor(Math.log10(bruto));
  const paso = [1, 2, 2.5, 5, 10].find((p) => p * orden >= bruto)! * orden;
  const n = Math.ceil(max / 100 / paso) || 1;
  return Array.from({ length: n + 1 }, (_, i) => i * paso);
}
const redondo = (n: number) =>
  `${n.toLocaleString("es-ES", { useGrouping: "always" })} €`;

/** IVA repercutido y soportado de cada trimestre, lado a lado. La lista de debajo hace de tabla. */
export function Evolucion({ barras }: { barras: Barra[] }) {
  const [activa, setActiva] = useState<number | null>(null);
  const marcas = escala(
    Math.max(...barras.flatMap((b) => [b.repercutido, b.soportado])),
  );
  const tope = marcas.at(-1)! * 100;
  const alto = (v: number) => `${(Math.max(0, v) / tope) * 100}%`;
  return (
    <figure className="hoja evolucion">
      <figcaption>
        <h2>IVA por trimestre</h2>
        <ul className="leyenda">
          <li className="rep">Repercutido</li>
          <li className="sop">Soportado</li>
        </ul>
      </figcaption>
      <div className="grafico">
        <div className="eje" aria-hidden>
          {marcas.map((m) => (
            <span key={m} style={{ bottom: `${((m * 100) / tope) * 100}%` }}>
              {redondo(m)}
            </span>
          ))}
        </div>
        <ul className="columnas">
          {barras.map((b) => (
            <li key={b.id}>
              <Link
                href={`/trimestre/${b.id}`}
                onPointerEnter={() => setActiva(b.id)}
                onPointerLeave={() => setActiva(null)}
                onFocus={() => setActiva(b.id)}
                onBlur={() => setActiva(null)}
              >
                <span className="oculto">
                  {b.nombre}: repercutido {euros(b.repercutido)}, soportado{" "}
                  {euros(b.soportado)}
                </span>
                <span className="par" aria-hidden>
                  <i className="rep" style={{ height: alto(b.repercutido) }} />
                  <i className="sop" style={{ height: alto(b.soportado) }} />
                </span>
                <span aria-hidden>
                  {b.numero}T <span className="anio">{b.anio}</span>
                </span>
              </Link>
              {activa === b.id && (
                <dl className="globo" aria-hidden>
                  <div>
                    <dt className="rep">Repercutido</dt>
                    <dd>{euros(b.repercutido)}</dd>
                  </div>
                  <div>
                    <dt className="sop">Soportado</dt>
                    <dd>{euros(b.soportado)}</dd>
                  </div>
                  <div>
                    <dt>{b.resultado < 0 ? "A tu favor" : "A pagar"}</dt>
                    <dd>{euros(Math.abs(b.resultado))}</dd>
                  </div>
                </dl>
              )}
            </li>
          ))}
        </ul>
      </div>
    </figure>
  );
}
