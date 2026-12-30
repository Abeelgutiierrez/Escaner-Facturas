import { ErrorUsuario } from "@/server/errores";
import { ok, ruta } from "@/server/http";
import { comprobarCadena, modo } from "@/server/verifactu";

/** Repasa las huellas de todos los registros. */
export const POST = ruta(() => {
  const m = modo();
  if (m === "no") throw new ErrorUsuario("Verifactu no está activado.", 409);
  return ok(comprobarCadena(m));
});
