import { ok, ruta } from "@/server/http";
import { borrarTrimestre } from "@/server/trimestres";

export const DELETE = ruta((_, { id }) => {
  borrarTrimestre(Number(id));
  return ok();
});
