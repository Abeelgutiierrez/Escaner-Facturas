import { reabrirTrimestre } from "@/server/carpeta";
import { ok, ruta } from "@/server/http";

export const POST = ruta((_, { id }) =>
  ok({ id: reabrirTrimestre(Number(id)).id }),
);
