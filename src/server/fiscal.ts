import { PERFIL_VACIO, PerfilSchema, type Perfil } from "@/domain/actividad";
import { ajuste, guardarAjuste } from "./db";
import { ErrorUsuario } from "./errores";

/** Básico: facturas en su sitio y facturar. Premium: además, preparar los impuestos. */
export type Plan = "basico" | "premium";
/** Quien instala la aplicación puede fijar el plan con la variable PLAN. */
export const planFijado = (): Plan | null =>
  process.env.PLAN === "premium" || process.env.PLAN === "basico"
    ? process.env.PLAN
    : null;
export const plan = (): Plan =>
  planFijado() ?? (ajuste("plan") === "premium" ? "premium" : "basico");
export const esPremium = () => plan() === "premium";

export function cambiarPlan(nuevo: Plan) {
  if (planFijado())
    throw new ErrorUsuario(
      "El plan lo fija quien instaló la aplicación. Pídele el cambio.",
      409,
    );
  guardarAjuste("plan", nuevo);
}
export function exigirPremium() {
  if (!esPremium())
    throw new ErrorUsuario("Esto es del plan Premium.", 403, "premium");
}

/** La actividad del negocio. En el plan Básico cuenta como si no se hubiera dicho. */
export function perfil(): Perfil {
  const guardado = esPremium() && ajuste("perfil");
  return guardado
    ? { ...PERFIL_VACIO, ...PerfilSchema.partial().parse(JSON.parse(guardado)) }
    : PERFIL_VACIO;
}
