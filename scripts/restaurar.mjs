/**
 * Vuelve a la copia diaria de otro día. Se ejecuta en el servidor:
 *   node scripts/restaurar.mjs               lista las copias
 *   node scripts/restaurar.mjs 2026-03-14    prepara esa copia
 * El cambio se hace al reiniciar la aplicación. La base de datos actual se guarda aparte.
 */
import Database from "better-sqlite3";
import fs from "node:fs";
import path from "node:path";

const datos = path.resolve(process.env.DATA_DIR || "data");
const carpeta = path.join(datos, "copias");
const copias = fs.existsSync(carpeta)
  ? fs
      .readdirSync(carpeta)
      .map((f) => /^facturas-(\d{4}-\d{2}-\d{2})\.db$/.exec(f)?.[1])
      .filter(Boolean)
      .sort()
  : [];
const dia = process.argv[2];
if (!dia) {
  console.log(
    copias.length ? copias.join("\n") : `No hay copias en ${carpeta}`,
  );
  process.exit(0);
}
if (!copias.includes(dia)) {
  console.error(`No hay copia del ${dia}. Disponibles: ${copias.join(", ")}`);
  process.exit(1);
}
const origen = path.join(carpeta, `facturas-${dia}.db`);
const copia = new Database(origen, { readonly: true });
const bien = copia.pragma("integrity_check", { simple: true }) === "ok";
const { n } = copia.prepare("SELECT count(*) AS n FROM facturas").get();
copia.close();
if (!bien) {
  console.error("La copia está dañada. Prueba con la de otro día.");
  process.exit(1);
}
fs.copyFileSync(origen, path.join(datos, "facturas.db.restaurar"));
console.log(
  `Copia del ${dia} preparada (${n} facturas). Reinicia la aplicación para aplicarla.`,
);
