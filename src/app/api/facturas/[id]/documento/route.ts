import fs from "node:fs";
import { rutaDocumento } from "@/server/db";
import { ErrorUsuario } from "@/server/errores";
import { factura } from "@/server/facturas";
import { descarga, ruta } from "@/server/http";

export const GET = ruta(async (_, { id }) => {
  const f = factura(id);
  if (!f.archivo || !f.mime)
    throw new ErrorUsuario("Esta factura no tiene archivo.", 404);
  const contenido = await fs.promises.readFile(rutaDocumento(f.archivo));
  return new Response(new Uint8Array(contenido), {
    headers: {
      "Content-Type": f.mime,
      "Content-Disposition": descarga(f.archivoNombre || f.archivo, "inline"),
      "Cache-Control": "private, max-age=3600",
    },
  });
});
