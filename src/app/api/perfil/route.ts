import { PerfilSchema } from "@/domain/actividad";
import { exigirPremium } from "@/server/fiscal";
import { ok, ruta } from "@/server/http";
import { guardarPerfil } from "@/server/impuestos";

export const PUT = ruta(async (peticion) => {
  exigirPremium();
  guardarPerfil(PerfilSchema.parse(await peticion.json()));
  return ok();
});
