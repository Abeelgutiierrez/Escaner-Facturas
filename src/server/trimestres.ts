import {
  bloqueoDe,
  comparar,
  enCurso,
  hoyEnMadrid,
  nombrePropuesto,
  siguiente,
  trimestreDe,
  type Periodo,
  type Trimestre,
} from "@/domain/trimestre";
import { db } from "./db";
import { ErrorUsuario } from "./errores";

const COLUMNAS =
  "id, anio, numero, nombre, estado, creado, cerrado, carpeta, enviado";

/** Todos los trimestres, del más reciente al más antiguo. */
export const listarTrimestres = () =>
  db()
    .prepare(
      `SELECT ${COLUMNAS} FROM trimestres ORDER BY anio DESC, numero DESC`,
    )
    .all() as Trimestre[];

/** El trimestre que se está haciendo ahora, donde entran las facturas nuevas. */
export const trimestreActual = (hoy = hoyEnMadrid()) =>
  enCurso(
    listarTrimestres().filter((t) => t.estado === "abierto"),
    hoy,
  );
/** El que contiene ese periodo; si no existe, se crea. */
export const trimestreDelPeriodo = (p: Periodo): Trimestre =>
  listarTrimestres().find((t) => comparar(t, p) === 0) ?? crearTrimestre(p);

export function trimestre(id: number): Trimestre {
  const t = db()
    .prepare(`SELECT ${COLUMNAS} FROM trimestres WHERE id = ?`)
    .get(id) as Trimestre | undefined;
  if (!t) throw new ErrorUsuario("Este trimestre no existe.", 404);
  return t;
}
export function trimestreAbierto(id: number): Trimestre {
  const t = trimestre(id);
  if (t.estado !== "abierto")
    throw new ErrorUsuario(
      t.enviado
        ? bloqueoDe(t)!
        : "Este trimestre está finalizado. Reábrelo para hacer cambios.",
      409,
    );
  return t;
}

/** El siguiente al último creado o, si no hay ninguno, el actual. */
export function periodoPropuesto(ahora = new Date()): Periodo {
  const [ultimo] = listarTrimestres();
  return ultimo ? siguiente(ultimo) : trimestreDe(ahora);
}

export const limpiarNombre = (nombre: string) =>
  nombre.replace(/\s+/g, " ").trim().slice(0, 80);

export function crearTrimestre(p: Periodo, nombre?: string): Trimestre {
  const existe = db()
    .prepare("SELECT 1 FROM trimestres WHERE anio = ? AND numero = ?")
    .get(p.anio, p.numero);
  if (existe)
    throw new ErrorUsuario(
      `Ya tienes creado el ${nombrePropuesto(p).toLowerCase()}.`,
      409,
    );
  const { lastInsertRowid } = db()
    .prepare(
      "INSERT INTO trimestres (anio, numero, nombre, creado) VALUES (?, ?, ?, ?)",
    )
    .run(
      p.anio,
      p.numero,
      limpiarNombre(nombre || "") || nombrePropuesto(p),
      new Date().toISOString(),
    );
  return trimestre(Number(lastInsertRowid));
}

/** Abre un año con sus cuatro trimestres; si ya había alguno, crea los que faltan. */
export function crearAnio(anio: number) {
  const hay = new Set(
    listarTrimestres()
      .filter((t) => t.anio === anio)
      .map((t) => t.numero),
  );
  if (hay.size === 4)
    throw new ErrorUsuario(`El año ${anio} ya está abierto.`, 409);
  db().transaction(() => {
    for (const numero of [1, 2, 3, 4] as const)
      if (!hay.has(numero)) crearTrimestre({ anio, numero });
  })();
}

/** Borra un trimestre creado por error; solo si no tiene ninguna factura. */
export function borrarTrimestre(id: number) {
  trimestreAbierto(id);
  const n = db()
    .prepare("SELECT count(*) AS n FROM facturas WHERE trimestre_id = ?")
    .get(id) as { n: number };
  if (n.n)
    throw new ErrorUsuario(
      "Solo se puede borrar un trimestre sin facturas.",
      409,
    );
  db().prepare("DELETE FROM trimestres WHERE id = ?").run(id);
}
