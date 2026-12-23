import { z } from "zod";
import { ok, ruta } from "@/server/http";
import { crearTrimestre } from "@/server/trimestres";

const Entrada = z.object({
  anio: z.number().int().min(2000).max(2100),
  numero: z.union([z.literal(1), z.literal(2), z.literal(3), z.literal(4)]),
  nombre: z.string().max(80).optional(),
});

export const POST = ruta(async (peticion) => {
  const { nombre, ...periodo } = Entrada.parse(await peticion.json());
  return ok({ id: crearTrimestre(periodo, nombre).id });
});
