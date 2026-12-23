import { z } from "zod";
import { finalizarTrimestre } from "@/server/carpeta";
import { ok, ruta } from "@/server/http";

export const POST = ruta(async (peticion, { id }) => {
  const { nombre } = z
    .object({ nombre: z.string().max(80) })
    .parse(await peticion.json());
  return ok({ id: finalizarTrimestre(Number(id), nombre).id });
});
