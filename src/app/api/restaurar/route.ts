import { atenderCola } from "@/server/cola";
import { ErrorUsuario } from "@/server/errores";
import { ok, ruta } from "@/server/http";
import { MAX_COPIA, restaurarCopia } from "@/server/restaurar";

/** Recibe el ZIP tal cual en el cuerpo de la petición. */
export const POST = ruta(async (peticion) => {
  if (Number(peticion.headers.get("content-length") || 0) > MAX_COPIA)
    throw new ErrorUsuario(
      "La copia pesa más de 1 GB. Cópiala a mano en la carpeta de datos del servidor.",
      413,
    );
  const r = restaurarCopia(new Uint8Array(await peticion.arrayBuffer()));
  atenderCola();
  return ok(r);
});
