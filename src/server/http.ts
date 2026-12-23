import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { COOKIE, crearSesion, DIAS_SESION, sesionValida } from "./auth";
import { ErrorUsuario } from "./errores";

type Contexto = { params: Promise<Record<string, string>> };
type Manejador = (
  peticion: NextRequest,
  params: Record<string, string>,
) => Promise<Response> | Response;

/** Las peticiones que cambian datos solo valen si salen de la propia web. */
export function mismoOrigen(peticion: NextRequest) {
  const sitio = peticion.headers.get("sec-fetch-site");
  if (sitio) return sitio === "same-origin";
  const origen = peticion.headers.get("origin");
  if (!origen) return false;
  const host =
    peticion.headers.get("x-forwarded-host") || peticion.headers.get("host");
  try {
    return new URL(origen).host === host;
  } catch {
    return false;
  }
}

/** Añade a la respuesta la cookie de una sesión nueva. */
export function conSesion(peticion: NextRequest, r: NextResponse) {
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

/** Exige sesión y mismo origen, y convierte los errores en respuestas claras. */
export const ruta =
  (manejador: Manejador) => async (peticion: NextRequest, ctx: Contexto) => {
    try {
      if (!sesionValida(peticion.cookies.get(COOKIE)?.value))
        throw new ErrorUsuario("Tu sesión ha caducado. Vuelve a entrar.", 401);
      if (peticion.method !== "GET" && !mismoOrigen(peticion))
        throw new ErrorUsuario("Petición no permitida.", 403);
      return await manejador(peticion, await ctx.params);
    } catch (e) {
      return respuestaError(e);
    }
  };

export function respuestaError(e: unknown) {
  if (e instanceof ErrorUsuario)
    return NextResponse.json(
      { error: e.message, codigo: e.codigo },
      { status: e.estado },
    );
  if (e instanceof z.ZodError || e instanceof SyntaxError)
    return NextResponse.json(
      { error: "Hay datos que no tienen el formato esperado." },
      { status: 400 },
    );
  console.error("[facturas]", e);
  return NextResponse.json(
    { error: "Algo ha fallado en el servidor. Vuelve a intentarlo." },
    { status: 500 },
  );
}

export const ok = (datos: object = {}) =>
  NextResponse.json(datos, { headers: { "Cache-Control": "no-store" } });

/** Cabecera de descarga con nombre en español (tildes, ñ). */
export function descarga(
  nombre: string,
  modo: "attachment" | "inline" = "attachment",
) {
  const ascii = nombre
    .normalize("NFD")
    .replace(/[^\x20-\x7e]/g, "")
    .replace(/["\\]/g, "");
  return `${modo}; filename="${ascii}"; filename*=UTF-8''${encodeURIComponent(nombre)}`;
}
