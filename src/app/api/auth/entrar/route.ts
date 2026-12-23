import { NextRequest, NextResponse } from "next/server";
import {
  COOKIE,
  DIAS_SESION,
  contrasenaCorrecta,
  crearSesion,
  ip,
  olvidarIntentos,
  permitido,
} from "@/server/auth";
import { mismoOrigen } from "@/server/http";

// Redirección relativa: detrás de un proxy, request.url es la dirección interna.
const ir = (destino: string) =>
  new NextResponse(null, { status: 303, headers: { Location: destino } });

export async function POST(peticion: NextRequest) {
  if (!mismoOrigen(peticion)) return ir("/entrar");
  const clave = `entrar:${ip(peticion.headers)}`;
  if (!permitido(clave, 10, 15 * 60_000)) return ir("/entrar?error=espera");
  const form = await peticion.formData().catch(() => null);
  if (!contrasenaCorrecta(String(form?.get("contrasena") || "")))
    return ir("/entrar?error=clave");
  olvidarIntentos(clave);
  const r = ir("/");
  r.cookies.set({
    name: COOKIE,
    value: crearSesion(),
    httpOnly: true,
    sameSite: "lax",
    secure:
      peticion.nextUrl.protocol === "https:" ||
      peticion.headers.get("x-forwarded-proto")?.split(",")[0].trim() ===
        "https",
    path: "/",
    maxAge: DIAS_SESION * 86_400,
  });
  return r;
}
