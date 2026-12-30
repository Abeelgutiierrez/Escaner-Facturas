import { z } from "zod";
import { cambiarPlan } from "@/server/fiscal";
import { ok, ruta } from "@/server/http";

export const PUT = ruta(async (peticion) => {
  const { plan } = z
    .object({ plan: z.enum(["basico", "premium"]) })
    .parse(await peticion.json());
  cambiarPlan(plan);
  return ok();
});
