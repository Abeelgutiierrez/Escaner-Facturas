import { atenderCola } from "@/server/cola";
import { volverALeer } from "@/server/facturas";
import { ok, ruta } from "@/server/http";

export const POST = ruta((_, { id }) => {
  volverALeer(id);
  atenderCola();
  return ok();
});
