import Database from "better-sqlite3";
import { unzipSync } from "fflate";
import fs from "node:fs";
import path from "node:path";
import {
  ajuste,
  carpetaDatos,
  cerrarDb,
  db,
  guardarAjuste,
  negocio,
  rutaDb,
  VERSION_DB,
} from "./db";
import { ErrorUsuario } from "./errores";

export const MAX_COPIA = 1024 * 1024 * 1024;
const PERMITIDO = /^(facturas\.db|documentos\/[^/\\]+|trimestres\/[^\\]+)$/;
const NO_VALE = "Ese archivo no es una copia completa de ANAX Facturas.";

/** Abre la base de datos de la copia aparte y comprueba que está entera. */
function comprobarBase(archivo: string) {
  let copia: Database.Database | undefined;
  try {
    copia = new Database(archivo, { readonly: true, fileMustExist: true });
    const integra = copia.pragma("integrity_check", { simple: true }) === "ok";
    const version = copia.pragma("user_version", { simple: true }) as number;
    copia.prepare("SELECT count(*) FROM facturas").get();
    copia.prepare("SELECT count(*) FROM trimestres").get();
    if (!integra || version < 1) throw new Error("incompleta");
    if (version > VERSION_DB)
      throw new ErrorUsuario(
        "La copia es de una versión más nueva. Actualiza antes esta instalación.",
      );
  } catch (e) {
    if (e instanceof ErrorUsuario) throw e;
    throw new ErrorUsuario(NO_VALE);
  } finally {
    copia?.close();
  }
}

/**
 * Restaura la copia completa que se descarga en Ajustes. Solo en una
 * instalación sin configurar: así nunca puede pisar datos de un negocio.
 */
export function restaurarCopia(zip: Uint8Array) {
  if (negocio())
    throw new ErrorUsuario(
      "Esta instalación ya tiene datos. Restaura la copia en una nueva.",
      409,
    );
  let archivos: Record<string, Uint8Array>;
  try {
    archivos = unzipSync(zip);
  } catch {
    throw new ErrorUsuario(NO_VALE);
  }
  const raiz = carpetaDatos();
  const nombres = Object.keys(archivos);
  const seguro = (n: string) =>
    PERMITIDO.test(n) && !n.split("/").some((p) => p === ".." || p === ".");
  if (!archivos["facturas.db"] || !nombres.every(seguro))
    throw new ErrorUsuario(NO_VALE);

  const temporal = path.join(raiz, "restaurando.db");
  fs.writeFileSync(temporal, archivos["facturas.db"]);
  try {
    comprobarBase(temporal);
  } catch (e) {
    fs.rmSync(temporal, { force: true });
    throw e;
  }
  for (const n of nombres) {
    if (n === "facturas.db") continue;
    const destino = path.join(raiz, ...n.split("/"));
    fs.mkdirSync(path.dirname(destino), { recursive: true });
    fs.writeFileSync(destino, archivos[n]);
  }
  // Conserva el acceso de esta instalación: la contraseña no cambia ni se cierra la sesión.
  const acceso = ["secreto_sesion", "contrasena"].map(
    (clave) => [clave, ajuste(clave)] as const,
  );
  cerrarDb();
  for (const sufijo of ["-wal", "-shm"])
    fs.rmSync(rutaDb() + sufijo, { force: true });
  fs.renameSync(temporal, rutaDb());
  for (const [clave, valor] of acceso) if (valor) guardarAjuste(clave, valor);
  return db().prepare("SELECT count(*) AS facturas FROM facturas").get() as {
    facturas: number;
  };
}
