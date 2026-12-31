import type { TextoLeido } from "@/domain/texto-factura";
import type { Inventada } from "./facturas-al-azar";

const llano = (s: string | null | undefined) =>
  (s ?? "")
    .normalize("NFD")
    .replace(/[^A-Za-z0-9]/g, "")
    .toLowerCase();

/** Qué datos no coinciden y si la aplicación avisa de que duda de ellos. */
export function comparar(r: TextoLeido, f: Inventada) {
  const lineas = (v: Inventada["lineas"]) =>
    JSON.stringify(
      v
        .filter((l) => l.base)
        .map((l) => [l.tipo, l.base, l.cuota])
        .sort((a, b) => b[0] - a[0]),
    );
  const emitida = f.yo.nif === f.emisor.nif;
  const otro = emitida ? r.receptor : r.emisor;
  const bueno = emitida ? f.receptor! : f.emisor;
  const pares: [TextoLeido["dudas"][number], unknown, unknown][] = [
    ["nombre", llano(otro.nombre), llano(bueno.nombre)],
    ["nif", otro.nif, bueno.nif],
    ["numero", r.numero, f.numero],
    ["fecha", r.fecha, f.fecha],
    ["lineas", lineas(r.lineas), lineas(f.lineas)],
    ["recargo", r.recargo ?? 0, f.recargo],
    ["retencion", r.retencion ?? 0, f.retencion],
    ["total", r.total, f.total],
  ];
  return pares
    .filter(([, a, b]) => a !== b)
    .map(([campo, leido, pone]) => ({
      campo,
      leido,
      pone,
      avisa:
        r.dudas.includes(campo) ||
        (["recargo", "retencion"].includes(campo) &&
          r.dudas.some((d) => d === "lineas" || d === "total")),
    }));
}
