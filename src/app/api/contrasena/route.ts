import { z } from "zod";
import {
  contrasenaCorrecta,
  guardarContrasena,
  ip,
  modoAcceso,
  olvidarIntentos,
  permitido,
} from "@/server/auth";
import { ErrorUsuario } from "@/server/errores";
import { conSesion, ok, ruta } from "@/server/http";

const Entrada = z.object({
  actual: z.string().max(500),
  nueva: z.string().max(500),
});

/** Cambia la contraseña. Cierra las demás sesiones y renueva esta. */
export const PUT = ruta(async (peticion) => {
  if (modoAcceso() !== "guardada")
    throw new ErrorUsuario(
      "La contraseña se cambia en el servidor, en la variable PANEL_PASSWORD.",
      409,
    );
  const clave = `cambiar:${ip(peticion.headers)}`;
  if (!permitido(clave, 10, 15 * 60_000))
    throw new ErrorUsuario("Demasiados intentos. Espera 15 minutos.", 429);
  const { actual, nueva } = Entrada.parse(await peticion.json());
  if (!contrasenaCorrecta(actual))
    throw new ErrorUsuario("La contraseña actual no es correcta.");
  guardarContrasena(nueva);
  olvidarIntentos(clave);
  return conSesion(peticion, ok());
});
