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
  // 2.0: trimestres enviados, facturas hechas aquí y clientes.
  `ALTER TABLE trimestres ADD COLUMN enviado TEXT;
   ALTER TABLE trimestres ADD COLUMN modelos TEXT;
   ALTER TABLE facturas ADD COLUMN emision TEXT;
   ALTER TABLE facturas ADD COLUMN serie TEXT;
   ALTER TABLE facturas ADD COLUMN correlativo INTEGER;
   CREATE UNIQUE INDEX facturas_correlativo ON facturas (serie, correlativo) WHERE emision IS NOT NULL;
   CREATE TABLE clientes (
     id INTEGER PRIMARY KEY,
     nombre TEXT NOT NULL,
     nif TEXT NOT NULL UNIQUE,
     domicilio TEXT NOT NULL,
     origen TEXT NOT NULL DEFAULT 'es' CHECK (origen IN ('es', 'ue', 'fuera')),
     creado TEXT NOT NULL
   ) STRICT;
   -- Lo enviado a Hacienda y lo emitido no se toca, tampoco por un fallo del programa.
   -- El negocio de ejemplo sí se puede borrar entero.
   CREATE TRIGGER enviado_alta BEFORE INSERT ON facturas
   WHEN (SELECT enviado FROM trimestres WHERE id = NEW.trimestre_id) IS NOT NULL
   BEGIN SELECT RAISE(ABORT, 'El trimestre ya está enviado'); END;
   CREATE TRIGGER enviado_cambio BEFORE UPDATE ON facturas
   WHEN EXISTS (SELECT 1 FROM trimestres WHERE id IN (OLD.trimestre_id, NEW.trimestre_id) AND enviado IS NOT NULL)
   BEGIN SELECT RAISE(ABORT, 'El trimestre ya está enviado'); END;
   CREATE TRIGGER enviado_baja BEFORE DELETE ON facturas
   WHEN (SELECT enviado FROM trimestres WHERE id = OLD.trimestre_id) IS NOT NULL
     AND NOT EXISTS (SELECT 1 FROM ajustes WHERE clave = 'ejemplo')
   BEGIN SELECT RAISE(ABORT, 'El trimestre ya está enviado'); END;
   CREATE TRIGGER enviado_trimestre BEFORE UPDATE ON trimestres WHEN OLD.enviado IS NOT NULL
   BEGIN SELECT RAISE(ABORT, 'El trimestre ya está enviado'); END;
   CREATE TRIGGER enviado_trimestre_baja BEFORE DELETE ON trimestres
   WHEN OLD.enviado IS NOT NULL AND NOT EXISTS (SELECT 1 FROM ajustes WHERE clave = 'ejemplo')
   BEGIN SELECT RAISE(ABORT, 'El trimestre ya está enviado'); END;
   CREATE TRIGGER emitida_cambio BEFORE UPDATE ON facturas WHEN OLD.emision IS NOT NULL
   BEGIN SELECT RAISE(ABORT, 'Una factura emitida no se cambia'); END;
   CREATE TRIGGER emitida_baja BEFORE DELETE ON facturas
   WHEN OLD.emision IS NOT NULL AND NOT EXISTS (SELECT 1 FROM ajustes WHERE clave = 'ejemplo')
   BEGIN SELECT RAISE(ABORT, 'Una factura emitida no se borra'); END;`,
  // 2.1: Verifactu. Los registros no se tocan nunca; cómo va su envío se apunta aparte.
  `ALTER TABLE clientes ADD COLUMN pais TEXT;
   ALTER TABLE facturas ADD COLUMN anulada TEXT;
   CREATE TABLE registros (
     id INTEGER PRIMARY KEY AUTOINCREMENT,
     entorno TEXT NOT NULL CHECK (entorno IN ('pruebas', 'real')),
     factura_id TEXT NOT NULL REFERENCES facturas (id),
     clase TEXT NOT NULL CHECK (clase IN ('alta', 'anulacion')),
     nif TEXT NOT NULL,
     nombre TEXT NOT NULL,
     numero TEXT NOT NULL,
     fecha TEXT NOT NULL,
     generado TEXT NOT NULL,
     huella TEXT NOT NULL,
     xml TEXT NOT NULL
   ) STRICT;
   CREATE INDEX registros_factura ON registros (factura_id);
   CREATE TABLE envios (
     registro_id INTEGER PRIMARY KEY REFERENCES registros (id),
     estado TEXT NOT NULL DEFAULT 'pendiente'
       CHECK (estado IN ('pendiente', 'aceptado', 'con_errores', 'rechazado')),
     intentos INTEGER NOT NULL DEFAULT 0,
     respondido TEXT,
     csv TEXT,
     codigo TEXT,
     error TEXT
   ) STRICT;
   CREATE INDEX envios_estado ON envios (estado);
   CREATE TRIGGER registro_cambio BEFORE UPDATE ON registros
   BEGIN SELECT RAISE(ABORT, 'Un registro de facturación no se cambia'); END;
   CREATE TRIGGER registro_baja BEFORE DELETE ON registros
   BEGIN SELECT RAISE(ABORT, 'Un registro de facturación no se borra'); END;
   -- A una factura emitida solo se le puede apuntar, una vez, que está anulada.
   DROP TRIGGER emitida_cambio;
   CREATE TRIGGER emitida_cambio BEFORE UPDATE ON facturas
   WHEN OLD.emision IS NOT NULL AND NOT (
     OLD.anulada IS NULL AND NEW.anulada IS NOT NULL
     AND NEW.id = OLD.id AND NEW.trimestre_id = OLD.trimestre_id AND NEW.estado = OLD.estado
     AND NEW.datos = OLD.datos AND NEW.emision IS OLD.emision AND NEW.archivo IS OLD.archivo
     AND NEW.clave IS OLD.clave AND NEW.serie IS OLD.serie AND NEW.correlativo IS OLD.correlativo
   )
   BEGIN SELECT RAISE(ABORT, 'Una factura emitida no se cambia'); END;`,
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
export type Negocio = {
  nombre: string;
  nif: string;
  /** Hacen falta para emitir facturas. */
  domicilio: string;
  pago: string;
};
export function negocio(): Negocio | null {
  const nombre = ajuste("negocio_nombre");
  return nombre
    ? {
        nombre,
        nif: ajuste("negocio_nif") || "",
        domicilio: ajuste("negocio_domicilio") || "",
        pago: ajuste("negocio_pago") || "",
      }
    : null;
}
