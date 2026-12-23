import { nombreExcel } from "@/server/carpeta";
import { negocio } from "@/server/db";
import { crearExcel, MIME_XLSX } from "@/server/excel";
import { facturasDe } from "@/server/facturas";
import { descarga, ruta } from "@/server/http";
import { trimestre } from "@/server/trimestres";

/** El Excel se genera en cada descarga: siempre lleva lo último importado. */
export const GET = ruta((_, { id }) => {
  const t = trimestre(Number(id));
  const libro = crearExcel(
    t,
    negocio() ?? { nombre: "", nif: "" },
    facturasDe(t.id),
  );
  return new Response(new Uint8Array(libro), {
    headers: {
      "Content-Type": MIME_XLSX,
      "Content-Disposition": descarga(nombreExcel(t)),
      "Cache-Control": "no-store",
    },
  });
});
