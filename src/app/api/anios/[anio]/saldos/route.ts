import { negocio } from "@/server/db";
import { crearExcelAnual, MIME_XLSX } from "@/server/excel";
import { exigirPremium } from "@/server/fiscal";
import { descarga, ruta } from "@/server/http";
import { calcularModelos, saldos } from "@/server/impuestos";
import { listarTrimestres } from "@/server/trimestres";

/** Excel del año: sumas y saldos, y las casillas de cada modelo. */
export const GET = ruta((_, params) => {
  exigirPremium();
  const anio = Number(params.anio);
  const modelos = calcularModelos();
  const libro = crearExcelAnual(
    anio,
    negocio() ?? { nombre: "", nif: "" },
    saldos(anio),
    listarTrimestres()
      .filter((t) => t.anio === anio)
      .map((trimestre) => ({ trimestre, modelos: modelos.get(trimestre.id)! })),
  );
  return new Response(new Uint8Array(libro), {
    headers: {
      "Content-Type": MIME_XLSX,
      "Content-Disposition": descarga(`Sumas y saldos ${anio}.xlsx`),
      "Cache-Control": "no-store",
    },
  });
});
