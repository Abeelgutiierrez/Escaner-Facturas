import { randomUUID } from "node:crypto";
import http from "node:http";
import https from "node:https";
import type { Emision } from "@/domain/emision";
import type { Datos, Factura } from "@/domain/factura";
import { nifValido, paisUe } from "@/domain/nif";
import { bloqueoDe, hoyEnMadrid } from "@/domain/trimestre";
import paquete from "../../package.json";
import { certificado, leerCertificado } from "./certificado";
import { ajuste, db, guardarAjuste, negocio } from "./db";
import { ErrorUsuario } from "./errores";
import { factura } from "./facturas";
import { trimestre } from "./trimestres";
import {
  archivoRegistros,
  crearAlta,
  crearAnulacion,
  horaConHuso,
  leerRespuesta,
  MAX_REGISTROS,
  mensajeEnvio,
  numeroAdmitido,
  repasar,
  totalVerifactu,
  urlQr,
  type Alta,
  type Entorno,
  type Hecho,
  type LineaRespuesta,
  type Persona,
} from "./verifactu-xml";

/**
 * Verifactu (Real Decreto 1007/2023), en su modalidad VERI*FACTU: cada factura
 * crea su registro a la vez que se hace, encadenado con el anterior, y se envía
 * enseguida a Hacienda.
 *
 * Lo activa quien instala la aplicación con la variable VERIFACTU: «pruebas» o
 * «real». Con registros reales ya no se puede apagar.
 */

/* ── Configuración ──────────────────────────────────────────────────────── */

const hay = (entorno: Entorno) =>
  Boolean(
    db()
      .prepare("SELECT 1 FROM registros WHERE entorno = ? LIMIT 1")
      .get(entorno),
  );
export function modo(): "no" | Entorno {
  // El negocio de ejemplo es inventado: nunca comunica nada.
  if (ajuste("ejemplo") === "1") return "no";
  if (hay("real")) return "real";
  const v = process.env.VERIFACTU?.trim().toLowerCase();
  return v === "real" || v === "pruebas" ? v : "no";
}
export type Productor = Persona & {
  domicilio: string;
  /** Fecha y lugar en que firmó la declaración responsable. */
  firma: string;
};
/** Quien fabrica y vende el programa, no quien lo usa. */
export function productor(): Productor {
  const v = (n: string) => process.env[n]?.trim() ?? "";
  return {
    nombre: v("PRODUCTOR_NOMBRE"),
    nif: v("PRODUCTOR_NIF").toUpperCase(),
    domicilio: v("PRODUCTOR_DOMICILIO"),
    firma: v("PRODUCTOR_FIRMA"),
  };
}
export const VERSION = paquete.version;
export function instalacion() {
  let n = ajuste("instalacion");
  if (!n) guardarAjuste("instalacion", (n = randomUUID()));
  return n;
}

/** Lo que impide hacer facturas con Verifactu activado, o nada. */
export function impedimento(ahora = new Date()): string | null {
  const m = modo();
  if (m === "no") return null;
  const p = productor();
  if (!p.nombre || !nifValido(p.nif))
    return "Falta configurar Verifactu en el servidor: los datos del fabricante.";
  if (m === "real" && (!p.domicilio || !p.firma))
    return "El fabricante aún no ha firmado la declaración responsable: esta versión no puede facturar de verdad.";
  if (m === "real" && hay("pruebas"))
    return "Esta instalación tiene facturas de prueba. Para facturar de verdad hace falta una instalación nueva.";
  const c = certificado();
  if (!c)
    return "Falta tu certificado digital. Cárgalo en Ajustes para poder facturar.";
  if (new Date(c.caduca) < ahora)
    return "Tu certificado digital ha caducado. Carga el nuevo en Ajustes para poder facturar.";
  return null;
}
/** Se comprueba antes de dar número a una factura. Devuelve lo que llevará su QR. */
export function prepararVerifactu(
  emision: Emision,
  datos: Datos,
  ahora = new Date(),
): Emision["verifactu"] {
  const entorno = modo();
  if (entorno === "no") return undefined;
  const no = (texto: string) => {
    throw new ErrorUsuario(texto, 422);
  };
  const mal = impedimento(ahora);
  if (mal) no(mal);
  if (datos.fecha !== hoyEnMadrid(ahora))
    no("Con Verifactu, la factura lleva la fecha de hoy.");
  if (!nifValido(emision.emisor.nif)) no("Tu NIF no es correcto.");
  if (!numeroAdmitido(datos.numero))
    no(
      "Hacienda no admite ese número: usa solo letras sin tilde, cifras, guiones y barras.",
    );
  const { cliente } = emision;
  if (cliente.origen === "ue" && !paisUe(cliente.nif))
    no(
      "Para un cliente de la UE hace falta su NIF-IVA con las letras del país, como FR12345678901.",
    );
  if (cliente.origen === "fuera" && !cliente.pais)
    no("Elige el país del cliente: Hacienda lo pide.");
  if (cliente.nif.length > 20) no("El NIF del cliente es demasiado largo.");
  const total = totalVerifactu({
    base: datos.lineas.reduce((s, l) => s + (l.base ?? 0), 0),
    iva: datos.lineas.reduce((s, l) => s + (l.cuota ?? 0), 0),
  });
  if (Math.abs(total) >= 1e10)
    no("El importe es demasiado alto para esta aplicación.");
  return {
    entorno,
    url: urlQr(entorno, {
      nif: emision.emisor.nif,
      numero: datos.numero,
      fecha: datos.fecha,
      total,
    }),
  };
}

/* ── Registros ──────────────────────────────────────────────────────────── */

export type EstadoEnvio =
  "pendiente" | "aceptado" | "con_errores" | "rechazado";
export type Registro = {
  id: number;
  entorno: Entorno;
  clase: "alta" | "anulacion";
  factura_id: string;
  nif: string;
  nombre: string;
  numero: string;
  fecha: string;
  generado: string;
  huella: string;
  xml: string;
  estado: EstadoEnvio;
  intentos: number;
  respondido: string | null;
  csv: string | null;
  codigo: string | null;
  error: string | null;
};
const TODO = `SELECT r.*, e.estado, e.intentos, e.respondido, e.csv, e.codigo, e.error
  FROM registros r JOIN envios e ON e.registro_id = r.id`;
export const registrosDe = (facturaId: string) =>
  db()
    .prepare(`${TODO} WHERE r.factura_id = ? ORDER BY r.id`)
    .all(facturaId) as Registro[];

/** Añade un registro al final de la cadena. Siempre dentro de una transacción. */
function anotar(
  f: { id: string; numero: string; fecha: string },
  entorno: Entorno,
  clase: Registro["clase"],
  emisor: Persona,
  crear: (comun: Omit<Alta, "emision">) => Hecho,
  ahora: Date,
) {
  const ultimo = db()
    .prepare(
      `${TODO} WHERE r.entorno = ? AND r.nif = ? ORDER BY r.id DESC LIMIT 1`,
    )
    .get(entorno, emisor.nif) as Registro | undefined;
  // Antes de enganchar otro eslabón, se mira que el último siga entero.
  if (ultimo && !sano(ultimo)) apuntarAlarma([ultimo]);
  const { seq } = db()
    .prepare(
      "SELECT coalesce((SELECT seq FROM sqlite_sequence WHERE name = 'registros'), 0) + 1 AS seq",
    )
    .get() as { seq: number };
  const { nombre, nif } = productor();
  const generado = horaConHuso(ahora);
  const hecho = crear({
    ref: String(seq),
    emisor,
    numero: f.numero,
    fecha: f.fecha,
    anterior: ultimo ?? null,
    sistema: {
      nombre,
      nif,
      version: VERSION,
      instalacion: instalacion(),
    },
    generado,
  });
  db()
    .prepare(
      `INSERT INTO registros (id, entorno, factura_id, clase, nif, nombre, numero, fecha, generado, huella, xml)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    )
    .run(
      seq,
      entorno,
      f.id,
      clase,
      emisor.nif,
      emisor.nombre,
      f.numero,
      f.fecha,
      generado,
      hecho.huella,
      hecho.xml,
    );
  db().prepare("INSERT INTO envios (registro_id) VALUES (?)").run(seq);
}

/** Registro de alta de una factura recién hecha. */
export function registrarAlta(
  id: string,
  emision: Emision,
  datos: Datos,
  ahora = new Date(),
) {
  if (!emision.verifactu) return;
  const { nombre, nif } = emision.emisor;
  anotar(
    { id, numero: datos.numero, fecha: datos.fecha },
    emision.verifactu.entorno,
    "alta",
    { nombre, nif },
    (c) => crearAlta({ ...c, emision }),
    ahora,
  );
}

const llego = (r: Registro) =>
  r.estado === "aceptado" || r.estado === "con_errores";
/** La factura y sus registros, si se puede hacer algo con ella en Hacienda. */
function deHacienda(id: string) {
  const f = factura(id);
  const registros = registrosDe(id);
  const entorno = f.emision?.verifactu?.entorno;
  if (!entorno || !registros.length)
    throw new ErrorUsuario("Esta factura no se comunicó a Hacienda.", 409);
  const mal = impedimento();
  if (mal) throw new ErrorUsuario(mal, 422);
  if (registros.some((r) => r.estado === "pendiente"))
    throw new ErrorUsuario(
      "Aún se está enviando a Hacienda. Espera a que responda.",
      409,
    );
  return { f, emision: f.emision!, entorno, registros };
}

/**
 * Vuelve a comunicar una factura rechazada o aceptada con errores. El registro
 * anterior se queda como está: se añade otro que lo corrige.
 */
export function reenviarFactura(id: string, noCensado: boolean) {
  db()
    .transaction(() => {
      const { f, emision, entorno, registros } = deHacienda(id);
      const ultimo = registros.at(-1)!;
      if (ultimo.estado === "aceptado")
        throw new ErrorUsuario("Hacienda ya la tiene bien.", 409);
      const dato = { id, numero: f.datos.numero, fecha: f.datos.fecha };
      // Mismo NIF que en la factura; el nombre, como esté ahora en Ajustes.
      const actual = negocio()!;
      const emisor = {
        nif: emision.emisor.nif,
        nombre:
          actual.nif === emision.emisor.nif
            ? actual.nombre
            : emision.emisor.nombre,
      };
      if (ultimo.clase === "anulacion")
        return anular(dato, entorno, emisor, registros);
      const altas = registros.filter((r) => r.clase === "alta");
      anotar(
        dato,
        entorno,
        "alta",
        emisor,
        (c) =>
          crearAlta({
            ...c,
            emision,
            noCensado: noCensado && emision.cliente.origen === "es",
            subsana: {
              rechazo: !altas.some(llego)
                ? "X"
                : ultimo.estado === "rechazado"
                  ? "S"
                  : "N",
            },
          }),
        new Date(),
      );
    })
    .immediate();
}

function anular(
  f: { id: string; numero: string; fecha: string },
  entorno: Entorno,
  emisor: Persona,
  registros: Registro[],
) {
  anotar(
    f,
    entorno,
    "anulacion",
    emisor,
    (c) =>
      crearAnulacion({
        ...c,
        sinRegistroPrevio: !registros.some(llego),
        rechazoPrevio: registros.at(-1)!.clase === "anulacion",
      }),
    new Date(),
  );
}
/** Deja sin efecto una factura que no debió hacerse. Su número no se vuelve a usar. */
export function anularFactura(id: string) {
  db()
    .transaction(() => {
      const { f, emision, entorno, registros } = deHacienda(id);
      if (f.estado === "anulada")
        throw new ErrorUsuario("Esta factura ya está anulada.", 409);
      const t = trimestre(f.trimestreId);
      const bloqueo =
        bloqueoDe(t) ??
        (t.estado === "cerrado"
          ? `${t.nombre} está finalizado. Reábrelo para anular la factura.`
          : null);
      if (bloqueo) throw new ErrorUsuario(bloqueo, 409);
      const rectificada = db()
        .prepare(
          "SELECT datos ->> 'numero' AS numero FROM facturas WHERE emision ->> '$.rectifica.id' = ? AND anulada IS NULL",
        )
        .get(id) as { numero: string } | undefined;
      if (rectificada)
        throw new ErrorUsuario(
          `Ya la rectificaste con la ${rectificada.numero}: no hace falta anularla.`,
          409,
        );
      db()
        .prepare("UPDATE facturas SET anulada = ? WHERE id = ?")
        .run(new Date().toISOString(), id);
      anular(
        { id, numero: f.datos.numero, fecha: f.datos.fecha },
        entorno,
        { nif: emision.emisor.nif, nombre: emision.emisor.nombre },
        registros,
      );
    })
    .immediate();
}

/* ── Cadena ─────────────────────────────────────────────────────────────── */

function sano(r: Registro) {
  const { escrita, calculada } = repasar(r.xml);
  return calculada === escrita && escrita === r.huella;
}
function apuntarAlarma(malos: Registro[]) {
  guardarAjuste(
    "verifactu_alarma",
    malos.length
      ? JSON.stringify([...new Set(malos.map((r) => r.numero))].slice(0, 20))
      : "",
  );
}
/** Comprueba la huella de cada registro y que cada uno enlaza con el anterior. */
export function comprobarCadena(entorno: Entorno) {
  const anteriores = new Map<string, string>();
  const malos: Registro[] = [];
  let total = 0;
  for (const r of db()
    .prepare(`${TODO} WHERE r.entorno = ? ORDER BY r.id`)
    .iterate(entorno) as IterableIterator<Registro>) {
    total++;
    if (!sano(r) || repasar(r.xml).anterior !== (anteriores.get(r.nif) ?? ""))
      malos.push(r);
    anteriores.set(r.nif, r.huella);
  }
  apuntarAlarma(malos);
  return { total, malos: [...new Set(malos.map((r) => r.numero))] };
}

/** Los registros generados entre dos días, en XML, para guardarlos fuera. */
export function exportarRegistros(desde: string, hasta: string) {
  const m = modo();
  const lista = db()
    .prepare(
      `${TODO} WHERE r.entorno = ? AND substr(r.generado, 1, 10) BETWEEN ? AND ? ORDER BY r.id`,
    )
    .all(m, desde, hasta) as Registro[];
  if (!lista.length)
    throw new ErrorUsuario("No hay registros entre esas fechas.", 404);
  const { nombre, nif } = lista.at(-1)!;
  return archivoRegistros(
    { nombre, nif },
    lista.filter((r) => r.nif === nif).map((r) => r.xml),
  );
}

/* ── Envío ──────────────────────────────────────────────────────────────── */

const SERVICIO: Record<Entorno, string> = {
  pruebas:
    "https://prewww1.aeat.es/wlpl/TIKE-CONT/ws/SistemaFacturacion/VerifactuSOAP",
  real: "https://www1.agenciatributaria.gob.es/wlpl/TIKE-CONT/ws/SistemaFacturacion/VerifactuSOAP",
};
/** En pruebas se puede apuntar a un servidor simulado; en real, nunca. */
const servicio = (e: Entorno) =>
  (e === "pruebas" && process.env.VERIFACTU_SERVIDOR) || SERVICIO[e];

/** La norma pide reintentar al menos cada hora; se hace bastante antes. */
const REINTENTO = 5 * 60_000;
const REINTENTO_LARGO = 60 * 60_000;

export type Transporte = (
  url: string,
  cuerpo: string,
  certificado: { clave: string; cadena: string },
) => Promise<{ estado: number; texto: string }>;
export const porHttps =
  (extra: https.RequestOptions = {}): Transporte =>
  (url, cuerpo, c) =>
    new Promise((resolver, rechazar) => {
      const datos = Buffer.from(cuerpo, "utf8");
      const p = (url.startsWith("http://") ? http : https).request(
        url,
        {
          method: "POST",
          key: c.clave,
          cert: c.cadena,
          minVersion: "TLSv1.2",
          headers: {
            "Content-Type": "text/xml; charset=utf-8",
            "Content-Length": datos.length,
            SOAPAction: '""',
          },
          ...extra,
        },
        (r) => {
          const trozos: Buffer[] = [];
          r.on("data", (x: Buffer) => trozos.push(x));
          r.on("error", rechazar);
          r.on("end", () =>
            resolver({
              estado: r.statusCode ?? 0,
              texto: Buffer.concat(trozos).toString("utf8"),
            }),
          );
        },
      );
      p.setTimeout(45_000, () => p.destroy(new Error("sin respuesta")));
      p.on("error", rechazar);
      p.end(datos);
    });

export type Incidencia = { desde: string; texto: string };
function incidencia(): Incidencia | null {
  const v = ajuste("verifactu_incidencia");
  return v ? (JSON.parse(v) as Incidencia) : null;
}
function apuntarIncidencia(texto: string, espera: number, ahora: Date) {
  guardarAjuste(
    "verifactu_incidencia",
    JSON.stringify({
      desde: incidencia()?.desde ?? ahora.toISOString(),
      texto,
    }),
  );
  esperar(espera, ahora);
}
const esperar = (ms: number, ahora: Date) =>
  guardarAjuste(
    "verifactu_siguiente",
    new Date(ahora.getTime() + ms).toISOString(),
  );

function anotarRespuesta(
  r: Registro,
  l: LineaRespuesta,
  csv: string | null,
  ahora: Date,
) {
  // Repetido tras un envío cuya respuesta se perdió: Hacienda ya lo tenía.
  const yaEstaba =
    l.estado === "Incorrecto" && l.duplicado !== null && r.intentos > 0;
  const estado: EstadoEnvio =
    l.estado === "Correcto" || (yaEstaba && !/errores/i.test(l.duplicado!))
      ? "aceptado"
      : l.estado === "AceptadoConErrores" || yaEstaba
        ? "con_errores"
        : "rechazado";
  db()
    .prepare(
      `UPDATE envios SET estado = ?, intentos = intentos + 1, respondido = ?, csv = ?, codigo = ?, error = ?
       WHERE registro_id = ? AND estado = 'pendiente'`,
    )
    .run(
      estado,
      ahora.toISOString(),
      csv,
      estado === "aceptado" ? null : l.codigo,
      estado === "aceptado" ? null : l.error,
      r.id,
    );
}

const comun = globalThis as unknown as { anaxEnviando?: Promise<void> };
/**
 * Envía lo pendiente, por orden. No hace nada si no toca todavía: Hacienda
 * marca cuánto hay que esperar entre un envío y el siguiente.
 */
export function enviarPendientes({
  transporte = porHttps(),
  ahora = () => new Date(),
  yaMismo = false,
}: {
  transporte?: Transporte;
  ahora?: () => Date;
  /** Reintenta sin esperar si lo último que pasó fue una incidencia. */
  yaMismo?: boolean;
} = {}): Promise<void> {
  // Uno cada vez, aunque lo pidan a la vez el reloj y una factura nueva.
  return (comun.anaxEnviando ??= envio(transporte, ahora, yaMismo).finally(
    () => {
      comun.anaxEnviando = undefined;
    },
  ));
}
async function envio(
  transporte: Transporte,
  ahora: () => Date,
  yaMismo: boolean,
) {
  const entorno = modo();
  if (entorno === "no") return;
  const pendientes = db()
    .prepare(
      `${TODO} WHERE e.estado = 'pendiente' AND r.entorno = ? ORDER BY r.id LIMIT ?`,
    )
    .all(entorno, MAX_REGISTROS) as Registro[];
  if (!pendientes.length) return;
  const previa = incidencia();
  const siguiente = ajuste("verifactu_siguiente");
  if (siguiente && new Date(siguiente) > ahora() && !(yaMismo && previa))
    return;
  const c = leerCertificado();
  if (!c || new Date(c.caduca) < ahora())
    return apuntarIncidencia(
      c
        ? "Tu certificado digital ha caducado. Carga el nuevo en Ajustes."
        : "Falta tu certificado digital. Cárgalo en Ajustes.",
      REINTENTO,
      ahora(),
    );
  // Cada envío es de un solo NIF.
  const { nif } = pendientes[0];
  const corte = pendientes.findIndex((r) => r.nif !== nif);
  const lote = corte < 0 ? pendientes : pendientes.slice(0, corte);
  const { nombre } = lote.at(-1)!;

  let r: { estado: number; texto: string };
  try {
    r = await transporte(
      servicio(entorno),
      mensajeEnvio(
        { nombre, nif },
        lote.map((x) => x.xml),
        previa !== null,
      ),
      c,
    );
  } catch (e) {
    console.error("[verifactu] sin conexión:", (e as Error).message);
    sumarIntento(lote);
    return apuntarIncidencia(
      "No hay conexión con Hacienda. Se reintenta solo.",
      REINTENTO,
      ahora(),
    );
  }
  const respuesta = leerRespuesta(r.texto);
  if (!respuesta) {
    console.error(`[verifactu] respuesta ${r.estado} sin el formato esperado`);
    sumarIntento(lote);
    return apuntarIncidencia(
      r.estado === 401 || r.estado === 403
        ? "Hacienda no acepta tu certificado. Comprueba en Ajustes que es el tuyo y que no está caducado."
        : "La web de Hacienda no responde bien. Se reintenta solo.",
      REINTENTO,
      ahora(),
    );
  }
  if (respuesta.fallo !== null) {
    console.error("[verifactu] envío no admitido:", respuesta.fallo);
    sumarIntento(lote);
    return apuntarIncidencia(
      `Hacienda no ha admitido el envío: ${respuesta.fallo}`,
      REINTENTO_LARGO,
      ahora(),
    );
  }
  let sinRespuesta = lote.length;
  db().transaction(() => {
    for (const l of respuesta.lineas) {
      const suyo = lote.find((x) => String(x.id) === l.ref);
      if (!suyo) continue;
      anotarRespuesta(suyo, l, respuesta.csv, ahora());
      sinRespuesta--;
    }
  })();
  if (sinRespuesta > 0) {
    sumarIntento(lote);
    return apuntarIncidencia(
      "Hacienda no ha contestado sobre todas las facturas. Se reintenta solo.",
      REINTENTO,
      ahora(),
    );
  }
  guardarAjuste("verifactu_incidencia", "");
  esperar(respuesta.espera * 1000, ahora());
}
const sumarIntento = (lote: Registro[]) => {
  const s = db().prepare(
    "UPDATE envios SET intentos = intentos + 1 WHERE registro_id = ? AND estado = 'pendiente'",
  );
  for (const r of lote) s.run(r.id);
};

/** Mira cada poco si hay algo que enviar y, una vez al día, repasa la cadena. */
export function programarEnvios() {
  const enviar = () =>
    enviarPendientes().catch((e) => console.error("[verifactu]", e));
  const repasarCadena = () => {
    try {
      const m = modo();
      if (m !== "no") comprobarCadena(m);
    } catch (e) {
      console.error("[verifactu]", e);
    }
  };
  repasarCadena();
  void enviar();
  setInterval(enviar, 15_000).unref();
  setInterval(repasarCadena, 24 * 60 * 60_000).unref();
}

/* ── Lo que se enseña ───────────────────────────────────────────────────── */

export type Aviso = {
  tipo: "alarma" | "aviso";
  texto: string;
  enlace?: string;
};
/** Avisos que se ven en todas las pantallas mientras haya algo que atender. */
export function avisosVerifactu(ahora = new Date()): Aviso[] {
  const m = modo();
  if (m === "no") return [];
  const avisos: Aviso[] = [];
  const alarma = ajuste("verifactu_alarma");
  if (alarma)
    avisos.push({
      tipo: "alarma",
      texto: `Los registros de Verifactu están alterados (factura ${(JSON.parse(alarma) as string[]).join(", ")}). No sigas facturando y avisa a quien te instaló la aplicación.`,
      enlace: "/ajustes#verifactu",
    });
  const { n } = db()
    .prepare(
      "SELECT count(*) AS n FROM envios e JOIN registros r ON r.id = e.registro_id WHERE e.estado = 'pendiente' AND r.entorno = ?",
    )
    .get(m) as { n: number };
  const i = incidencia();
  if (n && i)
    avisos.push({
      tipo: "aviso",
      texto: `${n === 1 ? "Falta 1 factura" : `Faltan ${n} facturas`} por enviar a Hacienda. ${i.texto}`,
      enlace: "/ajustes#verifactu",
    });
  const malas = db()
    .prepare(
      `SELECT r.factura_id AS id, r.numero, e.estado FROM registros r JOIN envios e ON e.registro_id = r.id
       WHERE r.entorno = ? AND e.estado IN ('rechazado', 'con_errores')
         AND r.id = (SELECT max(id) FROM registros WHERE factura_id = r.factura_id)
       ORDER BY r.id LIMIT 5`,
    )
    .all(m) as { id: string; numero: string; estado: EstadoEnvio }[];
  for (const f of malas)
    avisos.push({
      tipo: "aviso",
      texto:
        f.estado === "rechazado"
          ? `Hacienda ha rechazado la factura ${f.numero}.`
          : `Hacienda ha encontrado un error en la factura ${f.numero}.`,
      enlace: `/factura/${f.id}`,
    });
  const falta = impedimento(ahora);
  if (falta && !(n && i))
    avisos.push({ tipo: "aviso", texto: falta, enlace: "/ajustes#verifactu" });
  else if (!falta) {
    const dias = Math.floor(
      (new Date(certificado()!.caduca).getTime() - ahora.getTime()) /
        86_400_000,
    );
    if (dias <= 30)
      avisos.push({
        tipo: "aviso",
        texto: `Tu certificado digital caduca en ${dias} ${dias === 1 ? "día" : "días"}. Renuévalo y carga el nuevo.`,
        enlace: "/ajustes#verifactu",
      });
  }
  return avisos;
}
/** Cuántas facturas se han comunicado y cuántas quedan por enviar. */
export function resumenVerifactu(entorno: Entorno) {
  const { total, faltan } = db()
    .prepare(
      `SELECT count(*) AS total, coalesce(sum(e.estado = 'pendiente'), 0) AS faltan
       FROM registros r JOIN envios e ON e.registro_id = r.id WHERE r.entorno = ?`,
    )
    .get(entorno) as { total: number; faltan: number };
  return {
    total,
    faltan,
    incidencia: incidencia() !== null,
    frase: !total
      ? "Todavía no hay ninguna factura comunicada."
      : faltan
        ? `${faltan === 1 ? "Falta 1 registro" : `Faltan ${faltan} registros`} por enviar, de ${total}.`
        : total === 1
          ? "Hay 1 registro, enviado."
          : `Hay ${total} registros, todos enviados.`,
  };
}
export type SituacionFactura = {
  estado: EstadoEnvio;
  clase: Registro["clase"];
  entorno: Entorno;
  codigo: string | null;
  error: string | null;
  csv: string | null;
  respondido: string | null;
};
export function situacionDe(f: Factura): SituacionFactura | null {
  const r = registrosDe(f.id).at(-1);
  return r
    ? {
        estado: r.estado,
        clase: r.clase,
        entorno: r.entorno,
        codigo: r.codigo,
        error: r.error,
        csv: r.csv,
        respondido: r.respondido,
      }
    : null;
}
