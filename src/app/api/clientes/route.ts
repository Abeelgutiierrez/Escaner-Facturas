import { z } from "zod";
import { ClienteSchema } from "@/domain/emision";
import { guardarCliente } from "@/server/clientes";
import { ok, ruta } from "@/server/http";

const Entrada = ClienteSchema.extend({ id: z.number().int().nullable() });

/** Da de alta un cliente o cambia el que ya existe. */
export const POST = ruta(async (peticion) => {
  const { id, ...datos } = Entrada.parse(await peticion.json());
  return ok(guardarCliente(datos, id));
});
