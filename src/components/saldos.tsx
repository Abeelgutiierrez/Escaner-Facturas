import { euros } from "@/domain/dinero";
import type { FilaSaldo, Saldos } from "@/domain/modelos";

/** Sumas y saldos del año: ingresos y gastos agrupados, y lo que queda. */
export function TablaSaldos({ s, anio }: { s: Saldos; anio: number }) {
  const fila = (f: FilaSaldo, clase = "") => (
    <tr key={f.texto} className={clase}>
      <th scope="row">{f.texto}</th>
      {f.trimestres.map((v, i) => (
        <td key={i} className="de-trimestre">
          {v ? euros(v) : "–"}
        </td>
      ))}
      <td>{euros(f.total)}</td>
    </tr>
  );
  const grupo = (titulo: string, filas: FilaSaldo[], total: FilaSaldo) => (
    <tbody>
      <tr className="grupo">
        <th scope="colgroup" colSpan={6}>
          {titulo}
        </th>
      </tr>
      {filas.map((f) => fila(f))}
      {fila(total, "suma-fila")}
    </tbody>
  );
  return (
    <div className="hoja dientes saldos">
      <div tabIndex={0} role="region" aria-label={`Sumas y saldos de ${anio}`}>
        <table>
          <thead>
            <tr>
              <td />
              {[1, 2, 3, 4].map((n) => (
                <th key={n} scope="col" className="de-trimestre">
                  {n}T
                </th>
              ))}
              <th scope="col">Año</th>
            </tr>
          </thead>
          {grupo("Ingresos, sin IVA", s.ingresos, s.totalIngresos)}
          {grupo("Gastos que cuentan en el IRPF", s.gastos, s.totalGastos)}
          <tbody>
            {fila(s.diferencia, "resultado")}
            {s.noCuenta.total !== 0 && fila(s.noCuenta, "aparte")}
          </tbody>
        </table>
      </div>
    </div>
  );
}
