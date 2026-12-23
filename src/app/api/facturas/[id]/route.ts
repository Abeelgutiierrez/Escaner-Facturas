import { z } from "zod";
import { DatosSchema } from "@/domain/factura";
import { eliminarFactura, importarFactura } from "@/server/facturas";
import { ok, ruta } from "@/server/http";

const Entrada = z.object({
  datos: DatosSchema,
  trimestreId: z.number().int(),
  aceptarDuplicada: z.boolean().optional(),
});

export const PUT = ruta(async (peticion, { id }) =>
  ok(importarFactura(id, Entrada.parse(await peticion.json()))),
);
export const DELETE = ruta((_, { id }) => {
  eliminarFactura(id);
  return ok();
});
