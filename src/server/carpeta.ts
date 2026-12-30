import fs from "node:fs";
import path from "node:path";
import type { Factura } from "@/domain/factura";
import type { Guardados } from "@/domain/modelos";
import type { Trimestre } from "@/domain/trimestre";
import { carpetaDatos, db, negocio, rutaDocumento, rutaTrimestre } from "./db";
import { ErrorUsuario } from "./errores";
import { crearExcel } from "./excel";
import { facturasDe } from "./facturas";
import { calcularModelos } from "./impuestos";
import { limpiarNombre, trimestre, trimestreAbierto } from "./trimestres";
import type { EntradaZip } from "./zip";

/** Nombre válido en Windows, macOS y Linux. */
export const nombreSeguro = (s: string, max = 80) =>
  s
    .replace(/[<>:"/\\|?*\u0000-\u001f]/g, "-")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, max)
    .replace(/[. ]+$/, "")
    .replace(/^(con|prn|aux|nul|com\d|lpt\d)$/i, "$1_") || "sin nombre";

export const nombreExcel = (t: Trimestre) =>
  `IVA ${nombreSeguro(t.nombre)}.xlsx`;

/** Dónde queda cada factura dentro de la carpeta: «Facturas emitidas/2026-01-12 F-001 Cliente.pdf». */
export function rutasEnCarpeta(facturas: Factura[]) {
  const rutas = new Map<string, string>();
  const usadas = new Set<string>();
  for (const f of facturas) {
    if (!f.archivo || f.estado !== "importada") continue;
    const sub =
      f.datos.tipo === "emitida" ? "Facturas emitidas" : "Facturas recibidas";
    const base = nombreSeguro(
      `${f.datos.fecha} ${f.datos.numero} ${f.datos.nombre}`,
      100,
    );
    const ext = path.extname(f.archivo);
    let ruta = `${sub}/${base}${ext}`;
    for (let n = 2; usadas.has(ruta.toLowerCase()); n++)
      ruta = `${sub}/${base} (${n})${ext}`;
    usadas.add(ruta.toLowerCase());
    rutas.set(f.id, ruta);
  }
  return rutas;
}

/**
 * Finaliza el trimestre: crea la carpeta con el Excel y las facturas y lo deja
 * bloqueado. La carpeta se prepara aparte y solo se da por buena si está completa.
 */
export function finalizarTrimestre(id: number, nombre: string): Trimestre {
  const t = trimestreAbierto(id);
  const facturas = facturasDe(id);
  const pendientes = facturas.filter((f) => f.estado !== "importada").length;
  if (pendientes)
    throw new ErrorUsuario(
      pendientes === 1
        ? "Queda 1 factura por comprobar. Guárdala o bórrala antes de finalizar."
        : `Quedan ${pendientes} facturas por comprobar. Guárdalas o bórralas antes de finalizar.`,
      409,
    );
  if (!facturas.length)
    throw new ErrorUsuario("Este trimestre no tiene ninguna factura.", 409);
  t.nombre = limpiarNombre(nombre) || t.nombre;

  const raiz = path.join(carpetaDatos(), "trimestres");
  fs.mkdirSync(raiz, { recursive: true });
  // Sin distinguir mayúsculas, como Windows y macOS, donde acabarán las carpetas.
  const ocupadas = new Set(fs.readdirSync(raiz).map((c) => c.toLowerCase()));
  const deseada = nombreSeguro(t.nombre);
  let carpeta = deseada;
  if (ocupadas.has(carpeta.toLowerCase()))
    carpeta = `${deseada} (${t.numero}T ${t.anio})`;
  for (let n = 2; ocupadas.has(carpeta.toLowerCase()); n++)
    carpeta = `${deseada} (${n})`;
  const temporal = path.join(raiz, `.preparando-${id}`);
  fs.rmSync(temporal, { recursive: true, force: true });
  try {
    for (const sub of ["Facturas emitidas", "Facturas recibidas"])
      fs.mkdirSync(path.join(temporal, sub), { recursive: true });
    const rutas = rutasEnCarpeta(facturas);
    for (const f of facturas) {
      const ruta = rutas.get(f.id);
      if (ruta)
        fs.copyFileSync(rutaDocumento(f.archivo!), path.join(temporal, ruta));
    }
    fs.writeFileSync(
      path.join(temporal, nombreExcel(t)),
      crearExcel(t, negocio()!, facturas, rutas),
    );
    // Solo puede existir si un cierre anterior se cortó: se rehace.
    fs.rmSync(rutaTrimestre(carpeta), { recursive: true, force: true });
    fs.renameSync(temporal, rutaTrimestre(carpeta));
  } catch (e) {
    fs.rmSync(temporal, { recursive: true, force: true });
    throw e;
  }
  db()
    .prepare(
      "UPDATE trimestres SET estado = 'cerrado', nombre = ?, cerrado = ?, carpeta = ? WHERE id = ?",
    )
    .run(t.nombre, new Date().toISOString(), carpeta, id);
  return trimestre(id);
}

/** Vuelve a abrir el trimestre. La carpeta se borra: se creará de nuevo al finalizarlo. */
export function reabrirTrimestre(id: number): Trimestre {
  const t = trimestre(id);
  if (t.estado !== "cerrado")
    throw new ErrorUsuario("Este trimestre ya está abierto.", 409);
  if (t.enviado)
    throw new ErrorUsuario(
      "Este trimestre ya está enviado a Hacienda: no se puede reabrir.",
      409,
    );
  db()
    .prepare(
      "UPDATE trimestres SET estado = 'abierto', cerrado = NULL, carpeta = NULL WHERE id = ?",
    )
    .run(id);
  if (t.carpeta)
    fs.rmSync(rutaTrimestre(t.carpeta), { recursive: true, force: true });
  return trimestre(id);
}

/**
 * Marca el trimestre como presentado en Hacienda y guarda sus modelos. No tiene
 * vuelta atrás: desde aquí solo se puede consultar y descargar.
 */
export function enviarTrimestre(id: number, devolucion = false): Trimestre {
  const t = trimestre(id);
  if (t.enviado) throw new ErrorUsuario("Este trimestre ya está enviado.", 409);
  if (t.estado !== "cerrado")
    throw new ErrorUsuario("Finaliza el trimestre antes de enviarlo.", 409);
  const guardados: Guardados = {
    modelos: calcularModelos().get(id)!,
    devolucion: devolucion && t.numero === 4,
  };
  db()
    .prepare("UPDATE trimestres SET enviado = ?, modelos = ? WHERE id = ?")
    .run(new Date().toISOString(), JSON.stringify(guardados), id);
  return trimestre(id);
}

/** La misma carpeta que al finalizar, preparada al vuelo con lo guardado hasta ahora. */
export function carpetaAlDia(t: Trimestre): EntradaZip[] {
  const facturas = facturasDe(t.id).filter((f) => f.estado === "importada");
  if (!facturas.length) return [];
  const rutas = rutasEnCarpeta(facturas);
  return [
    {
      nombre: nombreExcel(t),
      datos: new Uint8Array(crearExcel(t, negocio()!, facturas, rutas)),
    },
    ...facturas.flatMap((f) => {
      const ruta = rutas.get(f.id);
      return ruta ? [{ nombre: ruta, ruta: rutaDocumento(f.archivo!) }] : [];
    }),
  ];
}

/** Archivos de la carpeta de un trimestre finalizado, con su ruta relativa. */
export function contenidoCarpeta(
  t: Trimestre,
): { nombre: string; ruta: string }[] {
  if (!t.carpeta) return [];
  const raiz = rutaTrimestre(t.carpeta);
  if (!fs.existsSync(raiz)) return [];
  return fs
    .readdirSync(raiz, { recursive: true, withFileTypes: true })
    .filter((e) => e.isFile())
    .map((e) => {
      const ruta = path.join(e.parentPath, e.name);
      return {
        nombre: path.relative(raiz, ruta).split(path.sep).join("/"),
        ruta,
      };
    })
    .sort((a, b) => a.nombre.localeCompare(b.nombre, "es", { numeric: true }));
}
