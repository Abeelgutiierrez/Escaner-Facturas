import fs from "node:fs";
import path from "node:path";
import { carpetaDatos, db } from "./db";
import type { EntradaZip } from "./zip";

const CONSERVAR = 14;
const carpeta = () => path.join(carpetaDatos(), "copias");
const DIARIA = /^facturas-\d{4}-\d{2}-\d{2}\.db$/;

export const listarCopias = () =>
  fs.existsSync(carpeta())
    ? fs
        .readdirSync(carpeta())
        .filter((f) => DIARIA.test(f))
        .sort()
        .reverse()
    : [];

/** Copia consistente de la base de datos aunque se esté usando. */
export async function copiarBaseDeDatos(destino: string) {
  fs.mkdirSync(path.dirname(destino), { recursive: true });
  const temporal = `${destino}.tmp`;
  await db().backup(temporal);
  fs.renameSync(temporal, destino);
}

/** Hace la copia del día si falta y borra las más antiguas. */
export async function copiaDiaria(ahora = new Date()) {
  const nombre = `facturas-${ahora.toISOString().slice(0, 10)}.db`;
  if (!listarCopias().includes(nombre))
    await copiarBaseDeDatos(path.join(carpeta(), nombre));
  for (const vieja of listarCopias().slice(CONSERVAR))
    fs.rmSync(path.join(carpeta(), vieja), { force: true });
}

/** Todo lo necesario para restaurar en otro servidor: base de datos, facturas y trimestres. */
export async function copiaCompleta(): Promise<EntradaZip[]> {
  const reciente = path.join(carpeta(), "descarga.db");
  await copiarBaseDeDatos(reciente);
  const entradas: EntradaZip[] = [{ nombre: "facturas.db", ruta: reciente }];
  for (const sub of ["documentos", "trimestres"]) {
    const raiz = path.join(carpetaDatos(), sub);
    if (!fs.existsSync(raiz)) continue;
    for (const e of fs.readdirSync(raiz, {
      recursive: true,
      withFileTypes: true,
    }))
      if (e.isFile()) {
        const ruta = path.join(e.parentPath, e.name);
        entradas.push({
          nombre: path.relative(carpetaDatos(), ruta).split(path.sep).join("/"),
          ruta,
        });
      }
  }
  return entradas;
}

export function programarCopias() {
  const hacer = () => copiaDiaria().catch((e) => console.error("[copias]", e));
  void hacer();
  setInterval(hacer, 60 * 60 * 1000).unref();
}
