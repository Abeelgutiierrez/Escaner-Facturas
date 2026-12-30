import { fechaReal } from "@/domain/trimestre";
import { ErrorUsuario } from "@/server/errores";
import { descarga, ruta } from "@/server/http";
import { exportarRegistros } from "@/server/verifactu";

/** Descarga los registros de facturación de un periodo, en XML. */
export const GET = ruta((peticion) => {
  const desde = peticion.nextUrl.searchParams.get("desde") ?? "";
  const hasta = peticion.nextUrl.searchParams.get("hasta") ?? "";
  if (!fechaReal(desde) || !fechaReal(hasta) || desde > hasta)
    throw new ErrorUsuario("Revisa las fechas.");
  return new Response(exportarRegistros(desde, hasta), {
    headers: {
      "Content-Type": "application/xml; charset=utf-8",
      "Content-Disposition": descarga(
        `Registros Verifactu ${desde} a ${hasta}.xml`,
      ),
      "Cache-Control": "no-store",
    },
  });
});
