import fs from "node:fs";
import { negocio, rutaDocumento } from "./db";
import { ErrorUsuario } from "./errores";
import {
  buscarFactura,
  guardarFallo,
  guardarLectura,
  idsPorLeer,
} from "./facturas";
import { leer, lectorDisponible } from "./lector";

/**
 * Cola de lecturas dentro del propio proceso. Lo pendiente está en la base de
 * datos (estado «leyendo»), así que un reinicio no pierde nada: al arrancar se
 * vuelve a encolar.
 */
const SIMULTANEAS = 3;
const memoria = globalThis as unknown as { anaxCola?: Set<string> };
const enCurso = (memoria.anaxCola ??= new Set());

export function atenderCola() {
  for (const id of idsPorLeer()) {
    if (enCurso.size >= SIMULTANEAS) return;
    if (enCurso.has(id)) continue;
    enCurso.add(id);
    void leerFactura(id).finally(() => {
      enCurso.delete(id);
      atenderCola();
    });
  }
}

async function leerFactura(id: string) {
  try {
    const f = buscarFactura(id);
    if (!f?.archivo || !f.mime) return;
    if (!lectorDisponible())
      throw new ErrorUsuario(
        "La lectura automática no está configurada. Rellena los datos a mano.",
      );
    const contenido = await fs.promises.readFile(rutaDocumento(f.archivo));
    const { datos, lectura } = await leer(
      { contenido, mime: f.mime },
      negocio() ?? { nombre: "", nif: "" },
    );
    guardarLectura(id, datos, lectura);
  } catch (e) {
    if (!(e instanceof ErrorUsuario)) console.error("[cola]", e);
    guardarFallo(
      id,
      e instanceof ErrorUsuario
        ? e.message
        : "La lectura ha fallado. Vuelve a intentarlo o rellena los datos a mano.",
    );
  }
}
