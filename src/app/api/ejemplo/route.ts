import { atenderCola } from "@/server/cola";
import { borrarEjemplo, cargarEjemplo } from "@/server/ejemplo";
import { ok, ruta } from "@/server/http";

export const POST = ruta(() => {
  const r = cargarEjemplo();
  atenderCola();
  return ok(r);
});
export const DELETE = ruta(() => {
  borrarEjemplo();
  return ok();
});
