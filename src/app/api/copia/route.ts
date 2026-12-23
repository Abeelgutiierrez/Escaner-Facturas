import { copiaCompleta } from "@/server/copias";
import { descarga, ruta } from "@/server/http";
import { zipEnStreaming } from "@/server/zip";

export const GET = ruta(async () => {
  const dia = new Date().toISOString().slice(0, 10);
  return new Response(zipEnStreaming(await copiaCompleta()), {
    headers: {
      "Content-Type": "application/zip",
      "Content-Disposition": descarga(`Copia ANAX Facturas ${dia}.zip`),
      "Cache-Control": "no-store",
    },
  });
});
