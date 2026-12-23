import { NextRequest, NextResponse } from "next/server";
import {
  contrasenaCorrecta,
  guardarContrasena,
  ip,
  modoAcceso,
  olvidarIntentos,
  permitido,
} from "@/server/auth";
import { conSesion, mismoOrigen } from "@/server/http";

// Redirección relativa: detrás de un proxy, request.url es la dirección interna.
const ir = (destino: string) =>
  new NextResponse(null, { status: 303, headers: { Location: destino } });

export async function POST(peticion: NextRequest) {
  if (!mismoOrigen(peticion)) return ir("/entrar");
  const clave = `entrar:${ip(peticion.headers)}`;
  if (!permitido(clave, 10, 15 * 60_000)) return ir("/entrar?error=espera");
  const form = await peticion.formData().catch(() => null);
  const contrasena = String(form?.get("contrasena") || "");
  // Instalación sin estrenar: la primera persona que entra pone la contraseña.
  if (modoAcceso() === "crear") {
    try {
      guardarContrasena(contrasena);
    } catch {
      return ir("/entrar?error=corta");
    }
  } else if (!contrasenaCorrecta(contrasena)) return ir("/entrar?error=clave");
  olvidarIntentos(clave);
  return conSesion(peticion, ir("/"));
}
