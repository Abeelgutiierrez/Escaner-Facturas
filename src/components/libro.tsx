"use client";
import Link from "next/link";
import { useState, type KeyboardEvent } from "react";
import { Search } from "lucide-react";
import { euros, numero, porcentaje } from "@/domain/dinero";
import {
  totalCalculado,
  type Factura,
  type TipoFactura,
} from "@/domain/factura";
import { filas, totales } from "@/domain/libro";
import { fechaCorta } from "@/domain/trimestre";

const HOJAS: { tipo: TipoFactura; nombre: string; quien: string }[] = [
  { tipo: "emitida", nombre: "IVA repercutido", quien: "Cliente" },
  { tipo: "recibida", nombre: "IVA soportado", quien: "Proveedor" },
];

type Hoja = TipoFactura | "resumen";
const PESTANAS: { hoja: Hoja; nombre: string }[] = [
  ...HOJAS.map((h) => ({ hoja: h.tipo, nombre: h.nombre })),
  { hoja: "resumen", nombre: "Resumen" },
];
const simple = (s: string) =>
  s
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase();

/** Las tres hojas del Excel, tal como quedarán al descargarlo. */
export function Libro({
  facturas,
  nueva,
}: {
  facturas: Factura[];
  /** Factura recién importada: se abre su hoja y se resalta su fila. */
  nueva?: string;
}) {
  const [hoja, setHoja] = useState<Hoja>(
    facturas.find((f) => f.id === nueva)?.datos.tipo ?? "emitida",
  );
  const [busca, setBusca] = useState("");
  const cuantas = (t: TipoFactura) =>
    facturas.filter((f) => f.datos.tipo === t).length;
  const teclas = (e: KeyboardEvent) => {
    if (e.key !== "ArrowRight" && e.key !== "ArrowLeft") return;
    const i = PESTANAS.findIndex((p) => p.hoja === hoja);
    const salto = e.key === "ArrowRight" ? 1 : PESTANAS.length - 1;
    const otra = PESTANAS[(i + salto) % PESTANAS.length].hoja;
    setHoja(otra);
    document.getElementById(`pestana-${otra}`)?.focus();
  };
  return (
    <div className="libro">
      <div className="libro-cabecera">
        <div className="pestanas" role="tablist" aria-label="Hojas del Excel">
          {PESTANAS.map((h) => (
            <button
              key={h.hoja}
              id={`pestana-${h.hoja}`}
              type="button"
              role="tab"
              aria-selected={hoja === h.hoja}
              aria-controls="hoja-iva"
              tabIndex={hoja === h.hoja ? 0 : -1}
              onClick={() => setHoja(h.hoja)}
              onKeyDown={teclas}
            >
              {h.nombre}{" "}
              {h.hoja !== "resumen" && (
                <span className="cuenta">{cuantas(h.hoja)}</span>
              )}
            </button>
          ))}
        </div>
        {facturas.length > 5 && hoja !== "resumen" && (
          <label className="buscar">
            <Search size={18} aria-hidden />
            <span className="oculto">Buscar en esta hoja</span>
            <input
              type="search"
              placeholder="Nombre, NIF o número"
              value={busca}
              onChange={(e) => setBusca(e.target.value)}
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
        {hoja === "resumen" ? (
          <Resumen facturas={facturas} />
        ) : (
          <HojaIva
            facturas={facturas}
            hoja={hoja}
            nueva={nueva}
            busca={simple(busca.trim())}
          />
        )}
      </div>
    </div>
  );
}

function HojaIva({
  facturas,
  hoja,
  nueva,
  busca,
}: {
  facturas: Factura[];
  hoja: TipoFactura;
  nueva?: string;
  busca: string;
}) {
  const { quien, nombre } = HOJAS.find((h) => h.tipo === hoja)!;
  const lista = filas(
    busca
      ? facturas.filter(({ datos: d }) =>
          simple(`${d.nombre} ${d.nif} ${d.numero}`).includes(busca),
        )
      : facturas,
    hoja,
  );
  const suma = (f: (x: (typeof lista)[number]) => number) =>
    lista.reduce((s, x) => s + f(x), 0);
  const parcial = lista.some((f) => f.factura.datos.deducible < 100);
  const base = suma((f) => f.base);
  const cuota = suma((f) => f.cuota);
  return lista.length ? (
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
            {busca ? "Total de la búsqueda" : "Total"}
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
                  ? (f.factura.datos.total ?? totalCalculado(f.factura.datos))
                  : 0,
              ),
            )}
          </td>
        </tr>
      </tfoot>
    </table>
  ) : (
    <p className="vacio">
      {busca
        ? "Ninguna factura coincide con la búsqueda."
        : hoja === "emitida"
          ? "Aquí irán las facturas que tú has emitido a tus clientes."
          : "Aquí irán las facturas de tus gastos y compras."}
    </p>
  );
}

/** Misma cuenta que la hoja «Resumen» del Excel: por tipo de IVA y la diferencia. */
function Resumen({ facturas }: { facturas: Factura[] }) {
  const t = totales(facturas);
  if (!t.porTipo.length)
    return (
      <p className="vacio">
        Aquí verás el IVA por porcentajes cuando importes facturas.
      </p>
    );
  return (
    <table role="table" className="resumen">
      <caption className="oculto">Resumen por tipo de IVA</caption>
      <thead role="rowgroup">
        <tr role="row">
          <th role="columnheader">Tipo de IVA</th>
          <th role="columnheader" className="num solo-ancho">
            Base repercutida
          </th>
          <th role="columnheader" className="num">
            Repercutido
          </th>
          <th role="columnheader" className="num solo-ancho">
            Base soportada
          </th>
          <th role="columnheader" className="num">
            Soportado
          </th>
        </tr>
      </thead>
      <tbody role="rowgroup">
        {t.porTipo.map((x) => (
          <tr role="row" key={x.tipo}>
            <th role="rowheader">{porcentaje(x.tipo)}</th>
            <td role="cell" className="num solo-ancho">
              {numero(x.baseRepercutida)}
            </td>
            <td role="cell" className="num">
              {numero(x.repercutido)}
            </td>
            <td role="cell" className="num solo-ancho">
              {numero(x.baseSoportada)}
            </td>
            <td role="cell" className="num">
              {numero(x.soportado)}
            </td>
          </tr>
        ))}
        {t.recargo !== 0 && (
          <tr role="row">
            <th role="rowheader">Recargo de equivalencia</th>
            <td role="cell" className="solo-ancho" />
            <td role="cell" className="num">
              {numero(t.recargo)}
            </td>
            <td role="cell" className="solo-ancho" />
            <td role="cell" />
          </tr>
        )}
      </tbody>
      <tfoot role="rowgroup">
        <tr role="row">
          <th role="rowheader">Total</th>
          <td role="cell" className="num solo-ancho">
            {numero(t.baseRepercutida)}
          </td>
          <td role="cell" className="num">
            {euros(t.repercutido)}
          </td>
          <td role="cell" className="num solo-ancho">
            {numero(t.baseSoportada)}
          </td>
          <td role="cell" className="num">
            {euros(t.soportado)}
          </td>
        </tr>
      </tfoot>
    </table>
  );
}
