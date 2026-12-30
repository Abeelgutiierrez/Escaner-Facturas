import { euros, numero, porcentaje } from "@/domain/dinero";
import {
  cuentaDe,
  importeDe,
  mencionesDe,
  type Emisor,
  type Pedido,
} from "@/domain/emision";
import { fechaCorta } from "@/domain/trimestre";

/** La factura tal como saldrá en el PDF, mientras se escribe. */
export function FacturaPapel({
  emisor,
  pedido: p,
  numero: n,
  rectificada,
  verifactu,
}: {
  emisor: Emisor;
  pedido: Pedido;
  numero: string;
  rectificada: { numero: string; fecha: string } | null;
  verifactu: "no" | "pruebas" | "real";
}) {
  const cuenta = cuentaDe(p);
  const falta = (texto: string) => <span className="hueco">{texto}</span>;
  return (
    <article className="hoja dientes factura-papel" aria-label="Así quedará">
      {verifactu !== "no" && (
        <div className="sitio-qr">
          QR tributario:
          <span>Sale al hacerla</span>
          <b>VERI*FACTU</b>
          {verifactu === "pruebas" && <b>Factura de prueba, sin validez</b>}
        </div>
      )}
      <header>
        <h2>{rectificada ? "Factura rectificativa" : "Factura"}</h2>
        <p>
          <b>Número {n}</b>
          Fecha {p.fecha ? fechaCorta(p.fecha) : falta("sin poner")}
          {p.trabajo !== undefined && p.trabajo !== p.fecha && (
            <>
              <br />
              Fecha de operación{" "}
              {p.trabajo ? fechaCorta(p.trabajo) : falta("sin poner")}
            </>
          )}
        </p>
      </header>
      <div className="partes">
        <p>
          <small>De</small>
          <b>{emisor.nombre}</b>
          NIF {emisor.nif}
          <br />
          {emisor.domicilio || falta("Falta tu domicilio")}
        </p>
        <p>
          <small>Cliente</small>
          {p.cliente.nombre ? (
            <>
              <b>{p.cliente.nombre}</b>
              NIF {p.cliente.nif}
              <br />
              {p.cliente.domicilio}
            </>
          ) : (
            falta("Elige un cliente")
          )}
        </p>
      </div>
      <table>
        <thead>
          <tr>
            <th>Concepto</th>
            <th>IVA</th>
            <th>Importe</th>
          </tr>
        </thead>
        <tbody>
          {p.conceptos.map((c, i) => (
            <tr key={i}>
              <td>
                {c.texto || falta("Lo que has hecho")}
                {c.cantidad !== 100 && (
                  <small>
                    {numero(c.cantidad).replace(/,00$/, "")} × {euros(c.precio)}
                  </small>
                )}
              </td>
              <td>{porcentaje(c.tipo)}</td>
              <td>{euros(importeDe(c))}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <dl>
        {cuenta.lineas.map((l) => (
          <div key={l.tipo}>
            <dt>
              IVA {porcentaje(l.tipo)} de {euros(l.base)}
            </dt>
            <dd>{euros(l.cuota)}</dd>
          </div>
        ))}
        {p.retencion > 0 && (
          <div>
            <dt>Retención IRPF {porcentaje(p.retencion)}</dt>
            <dd>{euros(0 - cuenta.retencion)}</dd>
          </div>
        )}
        <div className="suma">
          <dt>Total</dt>
          <dd>{euros(cuenta.total)}</dd>
        </div>
      </dl>
      <footer>
        {mencionesDe({ ...p, motivo: p.motivo || "…" }, rectificada).map(
          (m) => (
            <p key={m}>{m}</p>
          ),
        )}
        {verifactu !== "no" && p.retencion > 0 && (
          <p>
            Importe comunicado a Hacienda, sin restar la retención:{" "}
            {euros(cuenta.base + cuenta.iva)}.
          </p>
        )}
        {emisor.pago && cuenta.total > 0 && <p>Forma de pago: {emisor.pago}</p>}
      </footer>
    </article>
  );
}
