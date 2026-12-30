import { exigirPremium } from "@/server/fiscal";
import { ok, ruta } from "@/server/http";
import { buscarIae } from "@/server/iae";

export const GET = ruta((peticion) => {
  exigirPremium();
  return ok(buscarIae(peticion.nextUrl.searchParams.get("q") ?? ""));
});
