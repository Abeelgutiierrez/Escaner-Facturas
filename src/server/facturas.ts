import { createHash, randomUUID } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import {
  comprobar,
  datosVacios,
  totalCalculado,
  type Datos,
  type EstadoFactura,
  type Factura,
  type Lectura,
} from "@/domain/factura";
import { fechaCorta } from "@/domain/trimestre";
import { carpetaDatos, db, negocio, rutaDocumento, type Contacto } from "./db";
import { ErrorUsuario } from "./errores";
import { trimestre, trimestreAbierto } from "./trimestres";

type Registro = {
  id: string;
  trimestre_id: number;
  estado: EstadoFactura;
  datos: string;
  lectura: string | null;
  error: string | null;
  archivo: string | null;
  archivo_nombre: string | null;
  mime: string | null;
  creada: string;
  importada: string | null;
};
const deRegistro = (r: Registro): Factura => ({
  id: r.id,
  trimestreId: r.trimestre_id,
  estado: r.estado,
  datos: JSON.parse(r.datos) as Datos,
  lectura: r.lectura ? (JSON.parse(r.lectura) as Lectura) : null,
  error: r.error,
  archivo: r.archivo,
  archivoNombre: r.archivo_nombre,
  mime: r.mime,
  creada: r.creada,
  importada: r.importada,
});

export const facturasDe = (trimestreId: number) =>
  (
    db()
      .prepare(
        "SELECT * FROM facturas WHERE trimestre_id = ? ORDER BY creada, rowid",
      )
      .all(trimestreId) as Registro[]
  ).map(deRegistro);

export function buscarFactura(id: string): Factura | null {
  const r = db().prepare("SELECT * FROM facturas WHERE id = ?").get(id) as
    Registro | undefined;
  return r ? deRegistro(r) : null;
}
export function factura(id: string): Factura {
  const f = buscarFactura(id);
  if (!f) throw new ErrorUsuario("Esta factura ya no existe.", 404);
  return f;
}

/** Mismo tipo, mismo NIF (o nombre, si no hay) y mismo número: es la misma factura. */
function clave(d: Datos) {
  const numero = d.numero.toUpperCase().replace(/[^A-Z0-9]/g, "");
  const quien = d.nif || d.nombre.toUpperCase().replace(/\s+/g, " ").trim();
  if (!numero || !quien) return null;
  // Dos clientes pueden compartir nombre, pero tus números de factura no se repiten.
  return d.tipo === "emitida" ? `E|${numero}` : `R|${quien}|${numero}`;
}

export type Duplicada = { id: string; texto: string };
export function buscarDuplicada(
  d: Datos,
  excepto: string | null,
): Duplicada | null {
  const c = clave(d);
  if (!c) return null;
  const r = db()
    .prepare(
      "SELECT * FROM facturas WHERE clave = ? AND id <> ? AND estado = 'importada' LIMIT 1",
    )
    .get(c, excepto ?? "") as Registro | undefined;
  if (!r) return null;
  const f = deRegistro(r);
  return {
    id: f.id,
    texto: `Ya tienes importada la factura ${f.datos.numero} de ${f.datos.nombre}, del ${fechaCorta(f.datos.fecha)}, en «${trimestre(f.trimestreId).nombre}».`,
  };
}

/** Clientes y proveedores de las facturas importadas, con el último nombre usado. */
export function contactos(): (Contacto & { tipo: Datos["tipo"] })[] {
  return db()
    .prepare(
      `SELECT datos ->> 'nif' AS nif, datos ->> 'nombre' AS nombre, datos ->> 'tipo' AS tipo, max(importada)
       FROM facturas WHERE estado = 'importada' AND datos ->> 'nif' <> ''
       GROUP BY 1, 3 ORDER BY 2`,
    )
    .all() as (Contacto & { tipo: Datos["tipo"] })[];
}

/* ── Subida ─────────────────────────────────────────────────────────────── */

export const MAX_BYTES = 20 * 1024 * 1024;
const EXTENSION: Record<string, string> = {
  "application/pdf": "pdf",
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
};
/** Tipo real del archivo según su contenido, sin fiarse de la extensión. */
export function tipoReal(b: Buffer): string | null {
  // Algunos programas añaden bytes delante de la cabecera del PDF.
  if (b.subarray(0, 1024).includes("%PDF-")) return "application/pdf";
  if (b.length > 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff)
    return "image/jpeg";
  if (b.subarray(0, 8).equals(Buffer.from("89504e470d0a1a0a", "hex")))
    return "image/png";
  if (
    b.subarray(0, 4).toString("latin1") === "RIFF" &&
    b.subarray(8, 12).toString("latin1") === "WEBP"
  )
    return "image/webp";
  return null;
}

/** Guarda el archivo y deja la factura en espera de lectura. */
export function subirFactura(
  trimestreId: number,
  nombre: string,
  contenido: Buffer,
): Factura {
  trimestreAbierto(trimestreId);
  if (!contenido.length)
    throw new ErrorUsuario(
      "El archivo está vacío. Vuelve a guardarlo y súbelo otra vez.",
    );
  if (contenido.length > MAX_BYTES)
    throw new ErrorUsuario(
      "El archivo pesa más de 20 MB. Súbelo con menos calidad.",
    );
  const mime = tipoReal(contenido);
  if (!mime)
    throw new ErrorUsuario(
      "Formato no admitido. Sube un PDF o una foto JPG, PNG o WEBP.",
    );
  if (
    mime === "application/pdf" &&
    // Un PDF con contraseña declara /Encrypt en su índice final.
    contenido.subarray(-4096).includes("/Encrypt")
  )
    throw new ErrorUsuario(
      "Este PDF está protegido. Guárdalo sin contraseña y vuelve a subirlo.",
    );
  const sha256 = createHash("sha256").update(contenido).digest("hex");
  const repetida = db()
    .prepare("SELECT trimestre_id FROM facturas WHERE sha256 = ?")
    .get(sha256) as { trimestre_id: number } | undefined;
  if (repetida)
    throw new ErrorUsuario(
      `Este archivo ya está subido en «${trimestre(repetida.trimestre_id).nombre}».`,
      409,
      "repetido",
    );
  const id = randomUUID();
  const archivo = `${id}.${EXTENSION[mime]}`;
  fs.mkdirSync(path.join(carpetaDatos(), "documentos"), { recursive: true });
  fs.writeFileSync(rutaDocumento(archivo), contenido);
  db()
    .prepare(
      `INSERT INTO facturas (id, trimestre_id, estado, datos, archivo, archivo_nombre, mime, sha256, creada)
       VALUES (?, ?, 'leyendo', ?, ?, ?, ?, ?, ?)`,
    )
    .run(
      id,
      trimestreId,
      JSON.stringify(datosVacios()),
      archivo,
      path.basename(nombre).slice(0, 200) || `factura.${EXTENSION[mime]}`,
      mime,
      sha256,
      new Date().toISOString(),
    );
  return factura(id);
}

/* ── Lectura ────────────────────────────────────────────────────────────── */

/** Guarda la lectura, salvo que mientras tanto la factura se haya borrado o rellenado a mano. */
export function guardarLectura(id: string, datos: Datos, lectura: Lectura) {
  db()
    .prepare(
      "UPDATE facturas SET estado = 'por_revisar', datos = ?, lectura = ?, error = NULL WHERE id = ? AND estado = 'leyendo'",
    )
    .run(JSON.stringify(datos), JSON.stringify(lectura), id);
}
export function guardarFallo(id: string, mensaje: string) {
  db()
    .prepare(
      "UPDATE facturas SET estado = 'error', error = ? WHERE id = ? AND estado = 'leyendo'",
    )
    .run(mensaje, id);
}
export function volverALeer(id: string) {
  const f = factura(id);
  trimestreAbierto(f.trimestreId);
  if (!f.archivo)
    throw new ErrorUsuario(
      "Esta factura se añadió a mano: no hay archivo que leer.",
    );
  if (f.estado === "importada")
    throw new ErrorUsuario("Esta factura ya está importada.", 409);
  db()
    .prepare(
      "UPDATE facturas SET estado = 'leyendo', error = NULL WHERE id = ?",
    )
    .run(id);
}
export const idsPorLeer = () =>
  (
    db()
      .prepare(
        "SELECT id FROM facturas WHERE estado = 'leyendo' ORDER BY creada, rowid",
      )
      .all() as { id: string }[]
  ).map((r) => r.id);

/* ── Revisión ───────────────────────────────────────────────────────────── */

export type Guardar = {
  datos: Datos;
  trimestreId: number;
  /** La persona ya ha visto el aviso de duplicada y quiere importarla igual. */
  aceptarDuplicada?: boolean;
};

/**
 * Importa al Excel una factura revisada. Con `id` nulo crea una factura a mano;
 * si ya estaba importada, guarda la corrección.
 */
export function importarFactura(id: string | null, g: Guardar): Factura {
  const destino = trimestreAbierto(g.trimestreId);
  const actual = id ? factura(id) : null;
  if (actual) trimestreAbierto(actual.trimestreId);
  const datos: Datos = {
    ...g.datos,
    deducible: g.datos.tipo === "recibida" ? g.datos.deducible : 100,
  };
  const { errores } = comprobar(datos, {
    periodo: destino,
    nifNegocio: negocio()?.nif || "",
  });
  if (errores.length) throw new ErrorUsuario(errores[0].texto, 422);
  datos.total ??= totalCalculado(datos);
  if (!g.aceptarDuplicada) {
    const d = buscarDuplicada(datos, id);
    if (d) throw new ErrorUsuario(d.texto, 409, "duplicada");
  }
  const ahora = new Date().toISOString();
  const json = JSON.stringify(datos);
  if (actual) {
    db()
      .prepare(
        `UPDATE facturas SET estado = 'importada', trimestre_id = ?, datos = ?, clave = ?, error = NULL,
         importada = coalesce(importada, ?) WHERE id = ?`,
      )
      .run(destino.id, json, clave(datos), ahora, actual.id);
    return factura(actual.id);
  }
  const nuevo = randomUUID();
  db()
    .prepare(
      `INSERT INTO facturas (id, trimestre_id, estado, datos, clave, creada, importada)
       VALUES (?, ?, 'importada', ?, ?, ?, ?)`,
    )
    .run(nuevo, destino.id, json, clave(datos), ahora, ahora);
  return factura(nuevo);
}

export function eliminarFactura(id: string) {
  const f = factura(id);
  trimestreAbierto(f.trimestreId);
  db().prepare("DELETE FROM facturas WHERE id = ?").run(id);
  if (f.archivo) fs.rmSync(rutaDocumento(f.archivo), { force: true });
}
