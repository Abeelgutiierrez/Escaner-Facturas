import { z } from "zod";
import { DatosSchema } from "@/domain/factura";
import { atenderCola } from "@/server/cola";
import { ErrorUsuario } from "@/server/errores";
import { importarFactura, MAX_BYTES, subirFactura } from "@/server/facturas";
import { ok, ruta } from "@/server/http";

const AMano = z.object({
  datos: DatosSchema,
  trimestreId: z.number().int(),
  aceptarDuplicada: z.boolean().optional(),
});

/** Con un formulario sube un archivo; con JSON importa una factura escrita a mano. */
export const POST = ruta(async (peticion) => {
  if (peticion.headers.get("content-type")?.startsWith("application/json"))
    return ok(importarFactura(null, AMano.parse(await peticion.json())));
  if (Number(peticion.headers.get("content-length") || 0) > MAX_BYTES + 100_000)
    throw new ErrorUsuario(
      "El archivo pesa más de 20 MB. Súbelo con menos calidad.",
      413,
    );
  const form = await peticion.formData();
  const archivo = form.get("archivo");
  if (!(archivo instanceof File)) throw new ErrorUsuario("Falta el archivo.");
  const f = subirFactura(
    Number(form.get("trimestre")),
    archivo.name,
    Buffer.from(await archivo.arrayBuffer()),
  );
  atenderCola();
  return ok({ id: f.id });
});
