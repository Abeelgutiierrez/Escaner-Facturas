import { z } from "zod";
import { enviarTrimestre } from "@/server/carpeta";
import { ok, ruta } from "@/server/http";

/** Marca el trimestre como presentado en Hacienda. No se puede deshacer. */
export const POST = ruta(async (peticion, { id }) => {
  const { devolucion } = z
    .object({ devolucion: z.boolean().default(false) })
    .parse(await peticion.json());
  return ok({ id: enviarTrimestre(Number(id), devolucion).id });
});
