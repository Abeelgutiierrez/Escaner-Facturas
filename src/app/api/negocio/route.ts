import { z } from "zod";
import { nifValido, normalizarNif } from "@/domain/nif";
import { db, guardarAjuste, negocio } from "@/server/db";
import { ErrorUsuario } from "@/server/errores";
import { ok, ruta } from "@/server/http";
import { crearTrimestre, listarTrimestres } from "@/server/trimestres";

const Entrada = z.object({
  nombre: z.string().trim().max(200),
  nif: z.string().max(30),
  domicilio: z.string().trim().max(250).optional(),
  pago: z.string().trim().max(200).optional(),
  /** Solo en la configuración inicial. */
  periodo: z
    .object({
      anio: z.number().int().min(2000).max(2100),
      numero: z.union([z.literal(1), z.literal(2), z.literal(3), z.literal(4)]),
    })
    .optional(),
});

export const PUT = ruta(async (peticion) => {
  const { nombre, nif, periodo, domicilio, pago } = Entrada.parse(
    await peticion.json(),
  );
  if (!nombre) throw new ErrorUsuario("Escribe el nombre del negocio.");
  if (!nifValido(nif))
    throw new ErrorUsuario(
      "El NIF no es correcto. Revisa los números y la letra.",
    );
  const trimestreId = db().transaction(() => {
    const primeraVez = !negocio();
    guardarAjuste("negocio_nombre", nombre);
    guardarAjuste("negocio_nif", normalizarNif(nif));
    if (domicilio !== undefined) guardarAjuste("negocio_domicilio", domicilio);
    if (pago !== undefined) guardarAjuste("negocio_pago", pago);
    return primeraVez && periodo && !listarTrimestres().length
      ? crearTrimestre(periodo).id
      : null;
  })();
  return ok({ trimestreId });
});
