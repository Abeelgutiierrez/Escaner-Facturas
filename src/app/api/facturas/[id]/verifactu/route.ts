import { z } from "zod";
import { ok, ruta } from "@/server/http";
import {
  anularFactura,
  enviarPendientes,
  reenviarFactura,
} from "@/server/verifactu";

const Entrada = z.discriminatedUnion("accion", [
  z.object({ accion: z.literal("anular") }),
  z.object({ accion: z.literal("reenviar"), noCensado: z.boolean() }),
]);

/** Anula una factura en Hacienda o corrige y repite su registro. */
export const POST = ruta(async (peticion, { id }) => {
  const e = Entrada.parse(await peticion.json());
  if (e.accion === "anular") anularFactura(id);
  else reenviarFactura(id, e.noCensado);
  void enviarPendientes().catch((x) => console.error("[verifactu]", x));
  return ok();
});
