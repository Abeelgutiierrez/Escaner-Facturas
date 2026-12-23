import { euros, porcentaje } from "@/domain/dinero";
import type { Datos } from "@/domain/factura";
import { fechaCorta } from "@/domain/trimestre";

/** Datos de una factura de un trimestre finalizado: solo lectura. */
export function Ficha({ d }: { d: Datos }) {
  const filas: [string, string][] = [
    [d.tipo === "emitida" ? "Cliente" : "Proveedor", d.nombre],
    ["NIF", d.nif || "Sin NIF"],
    ["Número", d.numero],
    ["Fecha", fechaCorta(d.fecha)],
    ...d.lineas.map((l): [string, string] => [
      `IVA ${porcentaje(l.tipo ?? 0)}`,
      `${euros(l.cuota ?? 0)} sobre ${euros(l.base ?? 0)}`,
    ]),
    ...(d.deducible < 100
      ? [["IVA deducible", `${d.deducible} %`] as [string, string]]
      : []),
    ...(d.recargo ? [["Recargo", euros(d.recargo)] as [string, string]] : []),
    ...(d.retencion
      ? [["Retención IRPF", euros(d.retencion)] as [string, string]]
      : []),
    ["Total", euros(d.total ?? 0)],
  ];
  return (
    <dl className="ficha">
      {filas.map(([k, v], i) => (
        <div key={i}>
          <dt>{k}</dt>
          <dd>{v}</dd>
        </div>
      ))}
    </dl>
  );
}
