import { carpetaAlDia, contenidoCarpeta, nombreSeguro } from "@/server/carpeta";
import { ErrorUsuario } from "@/server/errores";
import { descarga, ruta } from "@/server/http";
import { trimestre } from "@/server/trimestres";
import { zipEnStreaming } from "@/server/zip";

export const GET = ruta((_, { id }) => {
  const t = trimestre(Number(id));
  const cerrado = t.estado === "cerrado";
  const archivos = cerrado ? contenidoCarpeta(t) : carpetaAlDia(t);
  const carpeta = t.carpeta ?? nombreSeguro(t.nombre);
  if (!archivos.length)
    throw new ErrorUsuario("Este trimestre no tiene facturas guardadas.", 409);
  return new Response(
    zipEnStreaming(
      archivos.map((a) => ({ ...a, nombre: `${carpeta}/${a.nombre}` })),
    ),
    {
      headers: {
        "Content-Type": "application/zip",
        "Content-Disposition": descarga(`${carpeta}.zip`),
        "Cache-Control": "no-store",
      },
    },
  );
});
