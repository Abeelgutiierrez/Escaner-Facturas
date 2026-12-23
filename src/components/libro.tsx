"use client";
import Link from "next/link";
import { useState, type KeyboardEvent } from "react";
import { euros, numero, porcentaje } from "@/domain/dinero";
import {
  totalCalculado,
  type Factura,
  type TipoFactura,
} from "@/domain/factura";
import { filas } from "@/domain/libro";
import { fechaCorta } from "@/domain/trimestre";

const HOJAS: { tipo: TipoFactura; nombre: string; quien: string }[] = [
  { tipo: "emitida", nombre: "IVA repercutido", quien: "Cliente" },
  { tipo: "recibida", nombre: "IVA soportado", quien: "Proveedor" },
];

/** Las dos hojas del Excel, tal como quedarán al descargarlo. */
export function Libro({
  facturas,
  nueva,
}: {
  facturas: Factura[];
  /** Factura recién importada: se abre su hoja y se resalta su fila. */
  nueva?: string;
}) {
  const [hoja, setHoja] = useState<TipoFactura>(
    facturas.find((f) => f.id === nueva)?.datos.tipo ?? "emitida",
  );
  const cuantas = (t: TipoFactura) =>
    facturas.filter((f) => f.datos.tipo === t).length;
  const teclas = (e: KeyboardEvent) => {
    if (e.key !== "ArrowRight" && e.key !== "ArrowLeft") return;
    const otra = hoja === "emitida" ? "recibida" : "emitida";
    setHoja(otra);
    document.getElementById(`pestana-${otra}`)?.focus();
  };
  const { quien, nombre } = HOJAS.find((h) => h.tipo === hoja)!;
  const lista = filas(facturas, hoja);
  const suma = (f: (x: (typeof lista)[number]) => number) =>
    lista.reduce((s, x) => s + f(x), 0);
  const parcial = lista.some((f) => f.factura.datos.deducible < 100);
  const base = suma((f) => f.base);
  const cuota = suma((f) => f.cuota);
  return (
    <div className="libro">
      <div className="pestanas" role="tablist" aria-label="Hojas del Excel">
        {HOJAS.map((h) => (
          <button
            key={h.tipo}
            id={`pestana-${h.tipo}`}
            type="button"
            role="tab"
            aria-selected={hoja === h.tipo}
            aria-controls="hoja-iva"
            tabIndex={hoja === h.tipo ? 0 : -1}
            onClick={() => setHoja(h.tipo)}
            onKeyDown={teclas}
          >
            {h.nombre} <span className="cuenta">{cuantas(h.tipo)}</span>
          </button>
        ))}
      </div>
      <div
        className="cuadricula"
        id="hoja-iva"
        role="tabpanel"
        aria-labelledby={`pestana-${hoja}`}
      >
        {lista.length ? (
          <table role="table">
            <caption className="oculto">{nombre}</caption>
            <thead role="rowgroup">
              <tr role="row">
                <th role="columnheader">Fecha</th>
                <th role="columnheader">Nº factura</th>
                <th role="columnheader">{quien}</th>
                <th role="columnheader">NIF</th>
                <th role="columnheader" className="num">
                  Base imponible
                </th>
                <th role="columnheader" className="num">
                  % IVA
                </th>
                <th role="columnheader" className="num">
                  Importe IVA
                </th>
                {parcial && (
                  <th role="columnheader" className="num">
                    IVA deducible
                  </th>
                )}
                <th role="columnheader" className="num">
                  Total factura
                </th>
              </tr>
            </thead>
            <tbody role="rowgroup">
              {lista.map((f, i) => {
                const d = f.factura.datos;
                return (
                  <tr
                    role="row"
                    key={`${f.factura.id}-${i}`}
                    className={`${f.factura.id === nueva ? "nueva" : ""} ${f.primera ? "" : "sigue"}`}
                  >
                    <td role="cell" className="c-fecha">
                      {fechaCorta(d.fecha)}
                    </td>
                    <td role="cell" className="c-numero">
                      <Link href={`/factura/${f.factura.id}`}>{d.numero}</Link>
                    </td>
                    <td role="cell" className="c-nombre">
                      {d.nombre}
                    </td>
                    <td role="cell" className="c-nif">
                      {d.nif}
                    </td>
                    <td role="cell" className="num c-base">
                      {numero(f.base)}
                    </td>
                    <td role="cell" className="num c-tipo">
                      {porcentaje(f.tipo)}
                    </td>
                    <td role="cell" className="num c-cuota">
                      {numero(f.cuota)}
                    </td>
                    {parcial && (
                      <td role="cell" className="num c-deducible">
                        {numero(f.deducible)}
                      </td>
                    )}
                    <td role="cell" className="num c-total">
                      {f.primera ? numero(d.total ?? totalCalculado(d)) : ""}
                    </td>
                  </tr>
                );
              })}
            </tbody>
            <tfoot role="rowgroup">
              <tr role="row">
                <th role="rowheader" colSpan={4} className="c-fecha">
                  Total
                </th>
                <td role="cell" className="num c-base">
                  {numero(base)}
                </td>
                <td role="cell" className="c-tipo" />
                <td role="cell" className="num c-cuota">
                  {euros(cuota)}
                </td>
                {parcial && (
                  <td role="cell" className="num c-deducible">
                    {euros(suma((f) => f.deducible))}
                  </td>
                )}
                <td role="cell" className="num c-total">
                  {numero(
                    suma((f) =>
                      f.primera
                        ? (f.factura.datos.total ??
                          totalCalculado(f.factura.datos))
                        : 0,
                    ),
                  )}
                </td>
              </tr>
            </tfoot>
          </table>
        ) : (
          <p className="vacio">
            {hoja === "emitida"
              ? "Aquí irán las facturas que tú has emitido a tus clientes."
              : "Aquí irán las facturas de tus gastos y compras."}
          </p>
        )}
      </div>
    </div>
  );
}
