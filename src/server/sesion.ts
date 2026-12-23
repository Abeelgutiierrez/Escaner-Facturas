import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { COOKIE, sesionValida } from "./auth";
import { negocio, type Negocio } from "./db";

export const haySesion = async () =>
  sesionValida((await cookies()).get(COOKIE)?.value);

/** Para cada página privada: exige sesión y negocio configurado. */
export async function exigirSesion(): Promise<Negocio> {
  if (!(await haySesion())) redirect("/entrar");
  return negocio() ?? redirect("/inicio");
}
