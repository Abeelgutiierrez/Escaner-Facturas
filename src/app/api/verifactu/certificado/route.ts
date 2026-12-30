import {
  guardarCertificado,
  MAX_CERTIFICADO,
  quitarCertificado,
} from "@/server/certificado";
import { ErrorUsuario } from "@/server/errores";
import { ok, ruta } from "@/server/http";
import { enviarPendientes } from "@/server/verifactu";

/** Carga el certificado digital. La contraseña se usa aquí y no se guarda. */
export const POST = ruta(async (peticion) => {
  const datos = await peticion.formData();
  const archivo = datos.get("archivo");
  if (!(archivo instanceof File) || !archivo.size)
    throw new ErrorUsuario("Elige el archivo de tu certificado.");
  if (archivo.size > MAX_CERTIFICADO)
    throw new ErrorUsuario(
      "Ese archivo no es un certificado. Tiene que acabar en .p12 o .pfx.",
      422,
    );
  const c = guardarCertificado(
    Buffer.from(await archivo.arrayBuffer()),
    String(datos.get("contrasena") ?? ""),
  );
  void enviarPendientes({ yaMismo: true }).catch((e) =>
    console.error("[verifactu]", e),
  );
  return ok(c);
});
export const DELETE = ruta(() => {
  quitarCertificado();
  return ok();
});
