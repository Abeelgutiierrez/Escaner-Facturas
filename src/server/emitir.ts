import { randomUUID } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import {
  cuentaDe,
  faltaEn,
  mencionesDe,
  numeracion,
  numeroDe,
  partirNumero,
  type Emision,
  type Numeracion,
  type Pedido,
} from "@/domain/emision";
import { datosVacios, type Datos, type Factura } from "@/domain/factura";
import { destinoEmitida, hoyEnMadrid } from "@/domain/trimestre";
import { carpetaDatos, db, negocio, rutaDocumento } from "./db";
import { ErrorUsuario } from "./errores";
import { clave, factura } from "./facturas";
import { crearPdf } from "./factura-pdf";
import { prepararVerifactu, registrarAlta } from "./verifactu";
import { guardarCliente } from "./clientes";
import { listarTrimestres, trimestreDelPeriodo } from "./trimestres";

type Anterior = { numero: string; fecha: string; rectificativa: number };
/** Números de las emitidas, también de las que aún están por comprobar. */
const emitidas = () =>
  db()
    .prepare(
      `SELECT datos ->> 'numero' AS numero, datos ->> 'fecha' AS fecha,
              coalesce(emision ->> 'rectifica' IS NOT NULL, 0) AS rectificativa
       FROM facturas WHERE datos ->> 'tipo' = 'emitida' AND estado IN ('importada', 'por_revisar')
         AND datos ->> 'fecha' <> ''`,
    )
    .all() as Anterior[];

/** El número que toca. `libre` si todavía se puede elegir por dónde empezar. */
export function numeracionActual(
  anio: number,
  rectificativa = false,
): Numeracion & { libre: boolean } {
  const n = numeracion(
    // Las rectificativas llevan su propia serie, aunque vengan de otro programa.
    emitidas().filter(
      (f) =>
        Boolean(
          f.rectificativa || /^(r|ab|fr|rect)[\s/-]?\d/i.test(f.numero),
        ) === rectificativa,
    ),
    anio,
    rectificativa,
  );
  const yaHay = db()
    .prepare("SELECT 1 FROM facturas WHERE emision IS NOT NULL AND serie = ?")
    .get(n.prefijo);
  return { ...n, libre: !rectificativa && !yaHay };
}

/**
 * Emite una factura: le da el número siguiente, crea su PDF y la guarda en
 * Ingresos. Con Verifactu, crea también su registro para Hacienda. Todo ocurre
 * de una vez: o queda entera o no se gasta el número.
 */
export function emitirFactura(
  p: Pedido,
  hoy = hoyEnMadrid(),
  momento = new Date(),
): Factura {
  const n = negocio()!;
  if (!n.nif || !n.domicilio)
    throw new ErrorUsuario(
      "Falta tu domicilio fiscal. Escríbelo en Ajustes: es obligatorio en las facturas.",
      422,
      "domicilio",
    );
  const original = p.rectifica ? factura(p.rectifica) : null;
  if (
    original &&
    (original.datos.tipo !== "emitida" || original.estado !== "importada")
  )
    throw new ErrorUsuario("Solo se rectifican facturas que has hecho tú.");
  const anio = Number(p.fecha.slice(0, 4));
  let archivo: string | null = null;
  try {
    return db()
      .transaction(() => {
        const num = numeracionActual(anio, Boolean(original));
        const [falta] = faltaEn(p, { hoy, desde: num.desde });
        if (falta) throw new ErrorUsuario(falta.texto, 422);
        if (original && p.trabajo)
          throw new ErrorUsuario(
            "Una rectificativa no lleva fecha del trabajo.",
            422,
          );
        if (!original && cuentaDe(p).base < 0)
          throw new ErrorUsuario(
            "El importe es negativo. Para devolver dinero, rectifica la factura original.",
            422,
          );
        if (p.numero && num.libre && p.numero !== numeroDe(num)) {
          const pedido = partirNumero(p.numero);
          if (!pedido)
            throw new ErrorUsuario(
              "El número tiene que acabar en una cifra.",
              422,
            );
          if (pedido.prefijo === num.prefijo && pedido.n < num.siguiente)
            throw new ErrorUsuario(
              `Ya tienes facturas hasta la ${numeroDe({ ...num, siguiente: num.siguiente - 1 })}. El siguiente es ${numeroDe(num)}.`,
              422,
            );
          Object.assign(num, {
            prefijo: pedido.prefijo,
            siguiente: pedido.n,
            ancho: pedido.ancho,
          });
        }
        const numero = numeroDe(num);
        const trabajo = p.trabajo === p.fecha ? undefined : p.trabajo;
        const destino = destinoEmitida(
          { fecha: p.fecha, trabajo },
          listarTrimestres(),
        );
        if (destino.bloqueo) throw new ErrorUsuario(destino.bloqueo, 409);
        const t = destino.trimestre ?? trimestreDelPeriodo(destino.periodo);

        const cliente = guardarCliente(p.cliente);
        const cuenta = cuentaDe(p);
        const emision: Emision = {
          emisor: n,
          cliente: {
            nombre: cliente.nombre,
            nif: cliente.nif,
            domicilio: cliente.domicilio,
            origen: cliente.origen,
            ...(cliente.pais ? { pais: cliente.pais } : {}),
          },
          conceptos: p.conceptos,
          retencion: p.retencion,
          serie: num.prefijo,
          correlativo: num.siguiente,
          rectifica: original && {
            id: original.id,
            numero: original.datos.numero,
            fecha: original.datos.fecha,
            motivo: p.motivo!,
            clase: p.clase ?? "R4",
          },
          menciones: mencionesDe(p, original && original.datos),
          ...(trabajo ? { trabajo } : {}),
        };
        const datos: Datos = {
          ...datosVacios("emitida"),
          nombre: cliente.nombre,
          nif: cliente.nif,
          origen: cliente.origen,
          numero,
          fecha: p.fecha,
          lineas: cuenta.lineas,
          retencion: cuenta.retencion,
          total: cuenta.total,
        };
        const repetida = db()
          .prepare("SELECT 1 FROM facturas WHERE clave = ?")
          .get(clave(datos));
        if (repetida)
          throw new ErrorUsuario(
            `Ya tienes una factura con el número ${numero}.`,
            409,
          );
        const verifactu = prepararVerifactu(emision, datos, momento);
        if (verifactu) emision.verifactu = verifactu;
        const id = randomUUID();
        archivo = `${id}.pdf`;
        fs.mkdirSync(path.join(carpetaDatos(), "documentos"), {
          recursive: true,
        });
        fs.writeFileSync(rutaDocumento(archivo), crearPdf(emision, datos));
        const ahora = new Date().toISOString();
        db()
          .prepare(
            `INSERT INTO facturas (id, trimestre_id, estado, datos, clave, archivo, archivo_nombre, mime, creada, importada, emision, serie, correlativo)
             VALUES (?, ?, 'importada', ?, ?, ?, ?, 'application/pdf', ?, ?, ?, ?, ?)`,
          )
          .run(
            id,
            t.id,
            JSON.stringify(datos),
            clave(datos),
            archivo,
            `Factura ${numero.replace(/[\\/:*?"<>|]/g, "-")}.pdf`,
            ahora,
            ahora,
            JSON.stringify(emision),
            num.prefijo,
            num.siguiente,
          );
        registrarAlta(id, emision, datos, momento);
        return factura(id);
      })
      .immediate();
  } catch (e) {
    if (archivo) fs.rmSync(rutaDocumento(archivo), { force: true });
    throw e;
  }
}
