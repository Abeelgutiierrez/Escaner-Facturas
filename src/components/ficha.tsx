import { CircleAlert } from "lucide-react";
import { euros, porcentaje } from "@/domain/dinero";
import { CATEGORIAS, ORIGENES } from "@/domain/gastos";
import { deducibleDe } from "@/domain/libro";
import { totalCalculado, type Campo, type Datos } from "@/domain/factura";
import { fechaCorta } from "@/domain/trimestre";

/** Los datos de una factura para leerlos de un vistazo. Con `notas`, señala los que hay que mirar. */
export function Ficha({
  d,
  notas = [],
  sello,
  trabajo,
  recordada = false,
}: {
  d: Datos;
  /** Cuándo se hizo el trabajo, si no fue el día de la factura. */
  trabajo?: string;
  /** La clase de gasto es la que se eligió en la factura anterior de este proveedor. */
  recordada?: boolean;
  notas?: { campo: Campo; texto: string }[];
  /** Lo que dice el sello: «Guardada» o «Anulada». */
  sello?: string;
}) {
  const filas: [Campo, string, string][] = [
    ["nombre", d.tipo === "emitida" ? "Cliente" : "Proveedor", d.nombre],
    ["nif", "NIF", d.nif || "Sin NIF"],
    ["numero", "Número", d.numero],
    ["fecha", "Fecha", fechaCorta(d.fecha)],
    ...(trabajo
      ? [
          ["tipo", "Fecha del trabajo", fechaCorta(trabajo)] as [
            Campo,
            string,
            string,
          ],
        ]
      : []),
    ...d.lineas.map((l): [Campo, string, string] => [
      "lineas",
      `IVA ${porcentaje(l.tipo ?? 0)}`,
      `${euros(l.cuota ?? 0)} sobre ${euros(l.base ?? 0)}`,
    ]),
    ...(d.origen !== "es"
      ? [["nif", "País", ORIGENES[d.origen]] as [Campo, string, string]]
      : []),
    ...(d.categoria
      ? [
          [
            "tipo",
            "Clase de gasto",
            `${CATEGORIAS[d.categoria]}${recordada ? ", como la última vez" : ""}`,
          ] as [Campo, string, string],
        ]
      : []),
    ...(d.tipo === "recibida" &&
    (d.dudoso || deducibleDe(d) < 100 || d.renta < 100)
      ? [
          [
            "tipo",
            "Se deduce",
            `${deducibleDe(d)} % del IVA y ${d.renta} % en el IRPF${d.dudoso ? ". Gasto dudoso: guarda pruebas" : ""}`,
          ] as [Campo, string, string],
        ]
      : []),
    ...(d.recargo
      ? [["recargo", "Recargo", euros(d.recargo)] as [Campo, string, string]]
      : []),
    ...(d.retencion
      ? [
          ["retencion", "Retención IRPF", euros(d.retencion)] as [
            Campo,
            string,
            string,
          ],
        ]
      : []),
    ["total", "Total", euros(d.total ?? totalCalculado(d))],
  ];
  return (
    <dl className="ficha">
      {filas.map(([campo, k, v], i) => {
        // Con varios tipos de IVA, el aviso va solo una vez, en el último.
        const suyas =
          filas[i + 1]?.[0] === campo
            ? []
            : notas.filter((n) => n.campo === campo);
        return (
          <div key={i} className={`f-${campo} ${suyas.length ? "mirar" : ""}`}>
            <dt>{k}</dt>
            <dd>
              {v}
              {sello && campo === "fecha" && (
                <span className="sello" aria-hidden>
                  {sello}
                </span>
              )}
              {suyas.map((n, j) => (
                <small key={j}>
                  <CircleAlert size={15} aria-hidden /> {n.texto}
                </small>
              ))}
            </dd>
          </div>
        );
      })}
    </dl>
  );
}
