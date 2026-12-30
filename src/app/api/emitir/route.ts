import { PedidoSchema } from "@/domain/emision";
import { emitirFactura } from "@/server/emitir";
import { ok, ruta } from "@/server/http";

/** Hace una factura: número siguiente, PDF y registro, todo a la vez. */
export const POST = ruta(async (peticion) =>
  ok({ id: emitirFactura(PedidoSchema.parse(await peticion.json())).id }),
);
