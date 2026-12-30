import { PedidoSchema } from "@/domain/emision";
import { emitirFactura } from "@/server/emitir";
import { ok, ruta } from "@/server/http";
import { enviarPendientes } from "@/server/verifactu";

/** Hace una factura: número siguiente, PDF y registro, todo a la vez. */
export const POST = ruta(async (peticion) => {
  const { id } = emitirFactura(PedidoSchema.parse(await peticion.json()));
  // Sin esperar a Hacienda: si tarda o falla, la factura ya está hecha.
  void enviarPendientes().catch((e) => console.error("[verifactu]", e));
  return ok({ id });
});
