import fs from "node:fs";
import path from "node:path";
import type { NumeroTrimestre } from "@/domain/trimestre";
import { finalizarTrimestre } from "./carpeta";
import {
  ajuste,
  db,
  guardarAjuste,
  negocio,
  rutaDocumento,
  rutaTrimestre,
} from "./db";
import { ErrorUsuario } from "./errores";
import { guardarLectura, importarFactura, subirFactura } from "./facturas";
import { interpretar, type Respuesta } from "./lector";
import { crearTrimestre, listarTrimestres } from "./trimestres";

/**
 * Negocio de ejemplo para enseñar la aplicación con datos: tres trimestres de
 * una diseñadora ficticia. Las facturas ya importadas llevan sus datos; las que
 * quedan por revisar se leen de verdad.
 */
const CARPETA = () => path.join(process.cwd(), "ejemplos");
const NEGOCIO = { nombre: "Marina Soler Vidal", nif: "12345678Z" };
type Ejemplo = {
  archivo: string;
  periodo: string;
  revisar: boolean;
  datos: Respuesta;
};

export const esEjemplo = () => ajuste("ejemplo") === "1";

export function cargarEjemplo() {
  if (negocio() || listarTrimestres().length)
    throw new ErrorUsuario("Esta instalación ya tiene datos.", 409);
  const lista = (
    JSON.parse(
      fs.readFileSync(path.join(CARPETA(), "datos.json"), "utf8"),
    ) as Ejemplo[]
  ).filter((e) => e.archivo.startsWith("negocio/"));
  guardarAjuste("ejemplo", "1");
  guardarAjuste("negocio_nombre", NEGOCIO.nombre);
  guardarAjuste("negocio_nif", NEGOCIO.nif);
  try {
    const periodos = [...new Set(lista.map((e) => e.periodo))];
    let ultimo = 0;
    periodos.forEach((p, i) => {
      const [anio, numero] = p.split("-").map(Number);
      const t = crearTrimestre({ anio, numero: numero as NumeroTrimestre });
      for (const e of lista.filter((x) => x.periodo === p)) {
        const { id } = subirFactura(
          t.id,
          path.basename(e.archivo),
          fs.readFileSync(path.join(CARPETA(), e.archivo)),
        );
        if (e.revisar) continue;
        const { datos, lectura } = interpretar(e.datos, NEGOCIO, "local");
        guardarLectura(id, datos, lectura);
        importarFactura(id, { datos, trimestreId: t.id });
      }
      if (i < periodos.length - 1) finalizarTrimestre(t.id, t.nombre);
      ultimo = t.id;
    });
    return { trimestreId: ultimo };
  } catch (e) {
    borrarEjemplo();
    throw e;
  }
}

/** Deja la instalación sin estrenar. Solo funciona con el ejemplo, nunca con un negocio real. */
export function borrarEjemplo() {
  if (!esEjemplo())
    throw new ErrorUsuario("Este negocio no es el de ejemplo.", 409);
  const archivos = db()
    .prepare("SELECT archivo FROM facturas WHERE archivo IS NOT NULL")
    .all() as { archivo: string }[];
  const carpetas = listarTrimestres().flatMap((t) => t.carpeta ?? []);
  db().transaction(() => {
    db().exec(
      "DELETE FROM facturas; DELETE FROM trimestres; DELETE FROM ajustes WHERE clave IN ('ejemplo', 'negocio_nombre', 'negocio_nif')",
    );
  })();
  for (const { archivo } of archivos)
    fs.rmSync(rutaDocumento(archivo), { force: true });
  for (const c of carpetas)
    fs.rmSync(rutaTrimestre(c), { recursive: true, force: true });
}
