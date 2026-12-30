import { ok, ruta } from "@/server/http";
import { enviarPendientes } from "@/server/verifactu";

/** Reintenta ahora lo que no se ha podido enviar. */
export const POST = ruta(async () => {
  await enviarPendientes({ yaMismo: true });
  return ok();
});
