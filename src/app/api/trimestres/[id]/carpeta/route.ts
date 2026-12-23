import { contenidoCarpeta } from "@/server/carpeta";
import { ErrorUsuario } from "@/server/errores";
import { descarga, ruta } from "@/server/http";
import { trimestre } from "@/server/trimestres";
import { zipEnStreaming } from "@/server/zip";

export const GET = ruta((_, { id }) => {
  const t = trimestre(Number(id));
  const archivos = contenidoCarpeta(t);
  if (!archivos.length)
    throw new ErrorUsuario("Finaliza el trimestre para crear su carpeta.", 409);
  return new Response(
    zipEnStreaming(
      archivos.map((a) => ({ ...a, nombre: `${t.carpeta}/${a.nombre}` })),
    ),
    {
      headers: {
        "Content-Type": "application/zip",
        "Content-Disposition": descarga(`${t.carpeta}.zip`),
        "Cache-Control": "no-store",
      },
    },
  );
});
