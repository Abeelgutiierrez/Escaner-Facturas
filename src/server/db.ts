import Database from "better-sqlite3";
import fs from "node:fs";
import path from "node:path";

/** Carpeta con todo lo que hay que conservar: base de datos, facturas, trimestres y copias. */
export const carpetaDatos = () =>
  path.resolve(process.env.DATA_DIR || path.join(process.cwd(), "data"));
export const rutaDocumento = (archivo: string) =>
  path.join(carpetaDatos(), "documentos", path.basename(archivo));
export const rutaTrimestre = (carpeta: string) =>
  path.join(carpetaDatos(), "trimestres", path.basename(carpeta));

const MIGRACIONES = [
  `CREATE TABLE ajustes (clave TEXT PRIMARY KEY, valor TEXT NOT NULL) STRICT;
   CREATE TABLE trimestres (
     id INTEGER PRIMARY KEY,
     anio INTEGER NOT NULL,
     numero INTEGER NOT NULL CHECK (numero BETWEEN 1 AND 4),
     nombre TEXT NOT NULL,
     estado TEXT NOT NULL DEFAULT 'abierto' CHECK (estado IN ('abierto', 'cerrado')),
     creado TEXT NOT NULL,
     cerrado TEXT,
     carpeta TEXT,
     UNIQUE (anio, numero)
   ) STRICT;
   CREATE TABLE facturas (
     id TEXT PRIMARY KEY,
     trimestre_id INTEGER NOT NULL REFERENCES trimestres (id),
     estado TEXT NOT NULL CHECK (estado IN ('leyendo', 'por_revisar', 'error', 'importada')),
     datos TEXT NOT NULL,
     lectura TEXT,
     error TEXT,
     archivo TEXT,
     archivo_nombre TEXT,
     mime TEXT,
     sha256 TEXT,
     -- Copia normalizada de los datos, para detectar duplicadas.
     clave TEXT,
     creada TEXT NOT NULL,
     importada TEXT
   ) STRICT;
   CREATE INDEX facturas_trimestre ON facturas (trimestre_id, estado);
   CREATE INDEX facturas_clave ON facturas (clave);
   CREATE INDEX facturas_sha256 ON facturas (sha256);`,
];

export const VERSION_DB = MIGRACIONES.length;

export function abrir(archivo: string) {
  if (archivo !== ":memory:")
    fs.mkdirSync(path.dirname(archivo), { recursive: true });
  const db = new Database(archivo);
  db.pragma("journal_mode = WAL");
  db.pragma("busy_timeout = 5000");
  db.pragma("foreign_keys = ON");
  const version = db.pragma("user_version", { simple: true }) as number;
  for (let v = version; v < MIGRACIONES.length; v++)
    db.transaction(() => {
      db.exec(MIGRACIONES[v]);
      db.pragma(`user_version = ${v + 1}`);
    })();
  return db;
}

const memoria = globalThis as unknown as { anaxDb?: Database.Database };
export const rutaDb = () => path.join(carpetaDatos(), "facturas.db");
/** Una sola conexión por proceso (cada instalación da servicio a un negocio). */
export const db = () => {
  if (!memoria.anaxDb) {
    aplicarRestauracion();
    memoria.anaxDb = abrir(rutaDb());
  }
  return memoria.anaxDb;
};

/** Cambia la base de datos por la que dejó preparada scripts/restaurar.mjs. */
function aplicarRestauracion() {
  const preparada = `${rutaDb()}.restaurar`;
  if (!fs.existsSync(preparada)) return;
  const marca = new Date().toISOString().replace(/[:.]/g, "-");
  // Los -wal y -shm pertenecen a la base de datos anterior: se apartan con ella.
  for (const sufijo of ["", "-wal", "-shm"])
    if (fs.existsSync(rutaDb() + sufijo))
      fs.renameSync(rutaDb() + sufijo, `${rutaDb()}.antes-${marca}${sufijo}`);
  fs.renameSync(preparada, rutaDb());
}
/** Cierra la conexión (pruebas). */
export function cerrarDb() {
  memoria.anaxDb?.close();
  memoria.anaxDb = undefined;
}

export function ajuste(clave: string): string | null {
  const fila = db()
    .prepare("SELECT valor FROM ajustes WHERE clave = ?")
    .get(clave) as { valor: string } | undefined;
  return fila?.valor ?? null;
}
export function guardarAjuste(clave: string, valor: string) {
  db()
    .prepare(
      "INSERT INTO ajustes (clave, valor) VALUES (?, ?) ON CONFLICT (clave) DO UPDATE SET valor = excluded.valor",
    )
    .run(clave, valor);
}

/** Cliente o proveedor con el que ya se ha trabajado. */
export type Contacto = { nombre: string; nif: string };
export type Negocio = { nombre: string; nif: string };
export function negocio(): Negocio | null {
  const nombre = ajuste("negocio_nombre");
  return nombre ? { nombre, nif: ajuste("negocio_nif") || "" } : null;
}
