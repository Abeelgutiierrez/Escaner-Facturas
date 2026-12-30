import { z } from "zod";
import { ok, ruta } from "@/server/http";
import { crearAnio } from "@/server/trimestres";

const Entrada = z.object({ anio: z.number().int().min(2000).max(2100) });

/** Abre un año con sus cuatro trimestres. */
export const POST = ruta(async (peticion) => {
  const { anio } = Entrada.parse(await peticion.json());
  crearAnio(anio);
  return ok({ anio });
});
