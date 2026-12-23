"use client";
import { Search } from "lucide-react";
import Link from "next/link";
import { useState, type KeyboardEvent } from "react";
import { euros } from "@/domain/dinero";
import {
  totalCalculado,
  type Factura,
  type TipoFactura,
} from "@/domain/factura";
import { ivaDe, ordenadas, SITIO } from "@/domain/libro";
import { fechaCorta } from "@/domain/trimestre";

const HOJAS: TipoFactura[] = ["emitida", "recibida"];
const simple = (s: string) =>
  s
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase();

/** Facturas guardadas, una por renglón. El detalle por tipo de IVA está en el Excel. */
export function Libro({
  facturas,
  nueva,
}: {
  facturas: Factura[];
  /** Factura recién guardada: se abre su lista y se resalta. */
  nueva?: string;
}) {
  const [hoja, setHoja] = useState<TipoFactura>(
    facturas.find((f) => f.id === nueva)?.datos.tipo ??
      (facturas.some((f) => f.datos.tipo === "emitida")
        ? "emitida"
        : "recibida"),
  );
  const [texto, setTexto] = useState("");
  const busca = simple(texto.trim());
  const deHoja = ordenadas(facturas, hoja);
  const lista = busca
    ? deHoja.filter(({ datos: d }) =>
        simple(`${d.nombre} ${d.nif} ${d.numero}`).includes(busca),
      )
    : deHoja;
  const teclas = (e: KeyboardEvent) => {
    if (e.key !== "ArrowRight" && e.key !== "ArrowLeft") return;
    const otra = hoja === "emitida" ? "recibida" : "emitida";
    setHoja(otra);
    document.getElementById(`pestana-${otra}`)?.focus();
  };
  return (
    <div className="libro">
      <div className="libro-cabecera">
        <div className="pestanas" role="tablist" aria-label="Facturas">
          {HOJAS.map((h) => (
            <button
              key={h}
              id={`pestana-${h}`}
              type="button"
              role="tab"
              aria-selected={hoja === h}
              aria-controls="hoja-iva"
              tabIndex={hoja === h ? 0 : -1}
              onClick={() => setHoja(h)}
              onKeyDown={teclas}
            >
              {SITIO[h]}{" "}
              <span className="cuenta">
                {facturas.filter((f) => f.datos.tipo === h).length}
              </span>
            </button>
          ))}
        </div>
        {facturas.length > 7 && (
          <label className="buscar">
            <Search size={18} aria-hidden />
            <span className="oculto">Buscar factura</span>
            <input
              type="search"
              placeholder="Buscar"
              value={texto}
              onChange={(e) => setTexto(e.target.value)}
            />
          </label>
        )}
      </div>
      <div
        className="cuadricula"
        id="hoja-iva"
        role="tabpanel"
        aria-labelledby={`pestana-${hoja}`}
      >
        {lista.length ? (
          <table>
            <caption className="oculto">{SITIO[hoja]}</caption>
            <thead>
              <tr>
                <th className="c-fecha">Fecha</th>
                <th>{hoja === "emitida" ? "Cliente" : "Proveedor"}</th>
                <th className="num">IVA</th>
                <th className="num c-total">Total</th>
              </tr>
            </thead>
            <tbody>
              {lista.map((f) => {
                const d = f.datos;
                return (
                  <tr key={f.id} className={f.id === nueva ? "nueva" : ""}>
                    <td className="c-fecha">{fechaCorta(d.fecha)}</td>
                    <td className="c-nombre">
                      <Link href={`/factura/${f.id}`}>{d.nombre}</Link>
                      <small>
                        <span className="solo-corto">
                          {fechaCorta(d.fecha)},{" "}
                        </span>
                        {d.numero}
                      </small>
                    </td>
                    <td className="num">{euros(ivaDe(f))}</td>
                    <td className="num c-total">
                      {euros(d.total ?? totalCalculado(d))}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        ) : (
          <p className="vacio">
            {busca
              ? "Ninguna factura coincide."
              : hoja === "emitida"
                ? "Aquí aparecerán las facturas que haces a tus clientes."
                : "Aquí aparecerán las facturas y tickets que pagas."}
          </p>
        )}
      </div>
    </div>
  );
}
