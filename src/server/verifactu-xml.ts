import { createHash } from "node:crypto";
import { cuentaDe, type Cuenta, type Emision } from "@/domain/emision";

/**
 * Registros de facturación de Verifactu: contenido, huella y mensajes.
 * Orden HAC/1177/2024 (BOE-A-2024-22138) y documentos técnicos de la AEAT:
 * huella 0.1.2, QR 0.5.0, servicio web 1.0.3 y validaciones 1.2.2.
 */
const BASE =
  "https://www2.agenciatributaria.gob.es/static_files/common/internet/dep/aplicaciones/es/aeat/tike/cont/ws/";
const ESPACIOS = `xmlns:sfLR="${BASE}SuministroLR.xsd" xmlns:sf="${BASE}SuministroInformacion.xsd"`;
export const MAX_REGISTROS = 1000;

export type Entorno = "pruebas" | "real";
export type Persona = { nombre: string; nif: string };
export type Sistema = Persona & { version: string; instalacion: string };
/** El registro inmediatamente anterior de la cadena. */
export type Anterior = Persona & {
  numero: string;
  fecha: string;
  huella: string;
};
type Comun = {
  /** Referencia propia: vuelve en la respuesta y dice de qué registro habla. */
  ref: string;
  emisor: Persona;
  numero: string;
  fecha: string;
  anterior: Omit<Anterior, "nombre"> | null;
  sistema: Sistema;
  generado: string;
};
export type Alta = Comun & {
  emision: Emision;
  /** Corrige un registro ya enviado. `rechazo` dice cómo fue el anterior. */
  subsana?: { rechazo: "N" | "S" | "X" };
  /** El cliente es español, pero su NIF no consta en Hacienda. */
  noCensado?: boolean;
};
export type Anulacion = Comun & {
  /** Hacienda nunca llegó a aceptar el alta. */
  sinRegistroPrevio: boolean;
  /** Ya se intentó anular y la rechazó. */
  rechazoPrevio: boolean;
};

const escapar = (s: string) =>
  s
    // Caracteres de control que XML no admite.

    .replace(/[\u0000-\u001f\u007f]+/g, " ")
    .trim()
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");
const desescapar = (s: string) =>
  s
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n)))
    .replace(/&amp;/g, "&");
const e = (nombre: string, valor: string) =>
  `<sf:${nombre}>${escapar(valor)}</sf:${nombre}>`;
const grupo = (nombre: string, ...dentro: string[]) =>
  `<sf:${nombre}>${dentro.join("")}</sf:${nombre}>`;
const corto = (s: string, max: number) => s.trim().slice(0, max).trim();

/** Céntimos con punto decimal: 12345 es «123.45». */
export const importe = (centimos: number) => (centimos / 100).toFixed(2);
/** AAAA-MM-DD como DD-MM-AAAA. */
export const fechaAeat = (f: string) => f.split("-").reverse().join("-");
/** Hora oficial de la península con su diferencia: 2026-12-30T18:05:00+01:00. */
export function horaConHuso(d: Date) {
  const p = Object.fromEntries(
    new Intl.DateTimeFormat("en-GB", {
      timeZone: "Europe/Madrid",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
      hourCycle: "h23",
      timeZoneName: "longOffset",
    })
      .formatToParts(d)
      .map((x) => [x.type, x.value]),
  );
  return `${p.year}-${p.month}-${p.day}T${p.hour}:${p.minute}:${p.second}${p.timeZoneName.replace("GMT", "") || "+00:00"}`;
}

/* ── Huella ─────────────────────────────────────────────────────────────── */

const DE_ALTA = [
  "IDEmisorFactura",
  "NumSerieFactura",
  "FechaExpedicionFactura",
  "TipoFactura",
  "CuotaTotal",
  "ImporteTotal",
  "Huella",
  "FechaHoraHusoGenRegistro",
] as const;
const DE_ANULACION = [
  "IDEmisorFacturaAnulada",
  "NumSerieFacturaAnulada",
  "FechaExpedicionFacturaAnulada",
  "Huella",
  "FechaHoraHusoGenRegistro",
] as const;
/** SHA-256 en mayúsculas de «campo=valor&campo=valor…», en el orden oficial. */
const huella = (campos: readonly string[], valores: Record<string, string>) =>
  createHash("sha256")
    .update(campos.map((c) => `${c}=${(valores[c] ?? "").trim()}`).join("&"))
    .digest("hex")
    .toUpperCase();
export const huellaAlta = (
  v: Partial<Record<(typeof DE_ALTA)[number], string>>,
) => huella(DE_ALTA, v);
export const huellaAnulacion = (
  v: Partial<Record<(typeof DE_ANULACION)[number], string>>,
) => huella(DE_ANULACION, v);

/* ── Registros ──────────────────────────────────────────────────────────── */

const encadenar = (a: Comun["anterior"]) =>
  grupo(
    "Encadenamiento",
    a
      ? grupo(
          "RegistroAnterior",
          e("IDEmisorFactura", a.nif),
          e("NumSerieFactura", a.numero),
          e("FechaExpedicionFactura", fechaAeat(a.fecha)),
          e("Huella", a.huella),
        )
      : e("PrimerRegistro", "S"),
  );
const cierre = (r: Comun, h: string) =>
  grupo(
    "SistemaInformatico",
    e("NombreRazon", corto(r.sistema.nombre, 120)),
    e("NIF", r.sistema.nif),
    e("NombreSistemaInformatico", NOMBRE_SISTEMA),
    e("IdSistemaInformatico", ID_SISTEMA),
    e("Version", r.sistema.version),
    e("NumeroInstalacion", r.sistema.instalacion),
    // Solo funciona enviando a Hacienda, y cada instalación es de un negocio.
    e("TipoUsoPosibleSoloVerifactu", "S"),
    e("TipoUsoPosibleMultiOT", "N"),
    e("IndicadorMultiplesOT", "N"),
  ) +
  e("FechaHoraHusoGenRegistro", r.generado) +
  e("TipoHuella", "01") +
  e("Huella", h);
export const NOMBRE_SISTEMA = "ANAX Facturas";
export const ID_SISTEMA = "AF";

/** Total de la factura para Hacienda: base más IVA. La retención de IRPF no se resta. */
export const totalVerifactu = (c: Pick<Cuenta, "base" | "iva">) =>
  c.base + c.iva;

function destinatario({ emision: { cliente: c }, noCensado }: Alta) {
  const otro = (tipo: string, pais?: string) =>
    grupo(
      "IDOtro",
      ...(pais ? [e("CodigoPais", pais)] : []),
      e("IDType", tipo),
      e("ID", corto(c.nif, 20)),
    );
  return grupo(
    "Destinatarios",
    grupo(
      "IDDestinatario",
      e("NombreRazon", corto(c.nombre, 120)),
      c.origen === "ue"
        ? otro("02")
        : c.origen === "fuera"
          ? otro("04", c.pais)
          : noCensado
            ? otro("07", "ES")
            : e("NIF", c.nif),
    ),
  );
}
function desglose({ emision }: Alta, { lineas }: Cuenta) {
  return grupo(
    "Desglose",
    ...lineas.map((l) =>
      grupo(
        "DetalleDesglose",
        e("Impuesto", "01"),
        e("ClaveRegimen", "01"),
        ...(l.tipo
          ? [
              e("CalificacionOperacion", "S1"),
              e("TipoImpositivo", importe(l.tipo)),
              e("BaseImponibleOimporteNoSujeto", importe(l.base)),
              e("CuotaRepercutida", importe(l.cuota)),
            ]
          : [
              // Sin IVA: a España, exenta por el artículo 20; fuera, no sujeta por localización.
              emision.cliente.origen === "es"
                ? e("OperacionExenta", "E1")
                : e("CalificacionOperacion", "N2"),
              e("BaseImponibleOimporteNoSujeto", importe(l.base)),
            ]),
      ),
    ),
  );
}

export type Hecho = { xml: string; huella: string };
export function crearAlta(r: Alta): Hecho {
  const cuenta = cuentaDe(r.emision);
  const { rectifica } = r.emision;
  const valores = {
    IDEmisorFactura: r.emisor.nif,
    NumSerieFactura: r.numero,
    FechaExpedicionFactura: fechaAeat(r.fecha),
    TipoFactura: rectifica ? (rectifica.clase ?? "R4") : "F1",
    CuotaTotal: importe(cuenta.iva),
    ImporteTotal: importe(totalVerifactu(cuenta)),
    Huella: r.anterior?.huella ?? "",
    FechaHoraHusoGenRegistro: r.generado,
  };
  const h = huellaAlta(valores);
  const id = (nombre: string, numero: string, fecha: string) =>
    grupo(
      nombre,
      e("IDEmisorFactura", r.emisor.nif),
      e("NumSerieFactura", numero),
      e("FechaExpedicionFactura", fechaAeat(fecha)),
    );
  const xml = grupo(
    "RegistroAlta",
    e("IDVersion", "1.0"),
    id("IDFactura", r.numero, r.fecha),
    e("RefExterna", r.ref),
    e("NombreRazonEmisor", corto(r.emisor.nombre, 120)),
    ...(r.subsana
      ? [e("Subsanacion", "S"), e("RechazoPrevio", r.subsana.rechazo)]
      : []),
    e("TipoFactura", valores.TipoFactura),
    ...(rectifica
      ? [
          // Por diferencias: la rectificativa lleva solo lo que cambia.
          e("TipoRectificativa", "I"),
          grupo(
            "FacturasRectificadas",
            id("IDFacturaRectificada", rectifica.numero, rectifica.fecha),
          ),
        ]
      : []),
    ...(r.emision.trabajo
      ? [e("FechaOperacion", fechaAeat(r.emision.trabajo))]
      : []),
    e(
      "DescripcionOperacion",
      corto(r.emision.conceptos.map((c) => c.texto).join("; "), 500),
    ),
    destinatario(r),
    desglose(r, cuenta),
    e("CuotaTotal", valores.CuotaTotal),
    e("ImporteTotal", valores.ImporteTotal),
    encadenar(r.anterior),
    cierre(r, h),
  );
  return { xml, huella: h };
}
export function crearAnulacion(r: Anulacion): Hecho {
  const h = huellaAnulacion({
    IDEmisorFacturaAnulada: r.emisor.nif,
    NumSerieFacturaAnulada: r.numero,
    FechaExpedicionFacturaAnulada: fechaAeat(r.fecha),
    Huella: r.anterior?.huella,
    FechaHoraHusoGenRegistro: r.generado,
  });
  const xml = grupo(
    "RegistroAnulacion",
    e("IDVersion", "1.0"),
    grupo(
      "IDFactura",
      e("IDEmisorFacturaAnulada", r.emisor.nif),
      e("NumSerieFacturaAnulada", r.numero),
      e("FechaExpedicionFacturaAnulada", fechaAeat(r.fecha)),
    ),
    e("RefExterna", r.ref),
    ...(r.sinRegistroPrevio ? [e("SinRegistroPrevio", "S")] : []),
    ...(r.rechazoPrevio ? [e("RechazoPrevio", "S")] : []),
    encadenar(r.anterior),
    cierre(r, h),
  );
  return { xml, huella: h };
}

/* ── Lectura ────────────────────────────────────────────────────────────── */

/** Primer valor de una etiqueta, lleve el prefijo que lleve. */
export function valor(xml: string, nombre: string): string | null {
  const m = new RegExp(`<(?:[\\w.-]+:)?${nombre}(?:\\s[^>]*)?>([^<]*)<`).exec(
    xml,
  );
  return m && desescapar(m[1]).trim();
}
const bloque = (xml: string, nombre: string) =>
  new RegExp(
    `<(?:[\\w.-]+:)?${nombre}(?:\\s[^>]*)?>([\\s\\S]*?)</(?:[\\w.-]+:)?${nombre}>`,
  ).exec(xml)?.[1] ?? null;

/** Vuelve a calcular la huella con lo que dice el propio registro. */
export function repasar(xml: string) {
  const encadenamiento = bloque(xml, "Encadenamiento") ?? "";
  const anterior = valor(encadenamiento, "Huella") ?? "";
  const sinCadena = xml.replace(encadenamiento, "");
  const anulacion = xml.startsWith("<sf:RegistroAnulacion>");
  const calculada = huella(
    anulacion ? DE_ANULACION : DE_ALTA,
    Object.fromEntries(
      (anulacion ? DE_ANULACION : DE_ALTA).map((c) => [
        c,
        c === "Huella" ? anterior : (valor(sinCadena, c) ?? ""),
      ]),
    ),
  );
  return { anterior, escrita: valor(sinCadena, "Huella"), calculada };
}

/* ── Mensajes ───────────────────────────────────────────────────────────── */

const cuerpo = (emisor: Persona, registros: string[], incidencia: boolean) =>
  `<sfLR:Cabecera>${grupo(
    "ObligadoEmision",
    e("NombreRazon", corto(emisor.nombre, 120)),
    e("NIF", emisor.nif),
  )}${
    incidencia ? grupo("RemisionVoluntaria", e("Incidencia", "S")) : ""
  }</sfLR:Cabecera>${registros
    .map((r) => `<sfLR:RegistroFactura>${r}</sfLR:RegistroFactura>`)
    .join("")}`;
export const mensajeEnvio = (
  emisor: Persona,
  registros: string[],
  incidencia: boolean,
) =>
  `<?xml version="1.0" encoding="UTF-8"?><soapenv:Envelope xmlns:soapenv="http://schemas.xmlsoap.org/soap/envelope/" ${ESPACIOS}><soapenv:Header/><soapenv:Body><sfLR:RegFactuSistemaFacturacion>${cuerpo(emisor, registros, incidencia)}</sfLR:RegFactuSistemaFacturacion></soapenv:Body></soapenv:Envelope>`;
/** Los registros tal como se guardaron, para conservarlos fuera de la aplicación. */
export const archivoRegistros = (emisor: Persona, registros: string[]) =>
  `<?xml version="1.0" encoding="UTF-8"?>\n<sfLR:RegFactuSistemaFacturacion ${ESPACIOS}>${cuerpo(emisor, registros, false)}</sfLR:RegFactuSistemaFacturacion>\n`;

export type LineaRespuesta = {
  ref: string | null;
  estado: "Correcto" | "AceptadoConErrores" | "Incorrecto";
  codigo: string | null;
  error: string | null;
  /** Cómo está en Hacienda el registro con el que choca, si es repetido. */
  duplicado: string | null;
};
export type Respuesta =
  | { fallo: string }
  | {
      fallo: null;
      csv: string | null;
      espera: number;
      lineas: LineaRespuesta[];
    };
export function leerRespuesta(xml: string): Respuesta | null {
  const fallo = valor(xml, "faultstring");
  if (fallo !== null)
    return { fallo: fallo || "Hacienda no ha podido leer el envío." };
  if (!valor(xml, "EstadoEnvio")) return null;
  const lineas = [
    ...xml.matchAll(
      /<(?:[\w.-]+:)?RespuestaLinea(?:\s[^>]*)?>([\s\S]*?)<\/(?:[\w.-]+:)?RespuestaLinea>/g,
    ),
  ].map(([, l]): LineaRespuesta => {
    const duplicado = bloque(l, "RegistroDuplicado");
    const propio = duplicado ? l.replace(duplicado, "") : l;
    return {
      ref: valor(propio, "RefExterna"),
      estado: valor(propio, "EstadoRegistro") as LineaRespuesta["estado"],
      codigo: valor(propio, "CodigoErrorRegistro"),
      error: valor(propio, "DescripcionErrorRegistro"),
      duplicado: duplicado && valor(duplicado, "EstadoRegistroDuplicado"),
    };
  });
  return {
    fallo: null,
    csv: valor(xml, "CSV"),
    espera: Number(valor(xml, "TiempoEsperaEnvio")) || 60,
    lineas,
  };
}

/* ── QR ─────────────────────────────────────────────────────────────────── */

const COTEJO: Record<Entorno, string> = {
  pruebas: "https://prewww2.aeat.es/wlpl/TIKE-CONT/ValidarQR",
  real: "https://www2.agenciatributaria.gob.es/wlpl/TIKE-CONT/ValidarQR",
};
export const urlQr = (
  entorno: Entorno,
  f: { nif: string; numero: string; fecha: string; total: number },
) =>
  `${COTEJO[entorno]}?${[
    ["nif", f.nif],
    ["numserie", f.numero],
    ["fecha", fechaAeat(f.fecha)],
    ["importe", importe(f.total)],
  ]
    .map(([k, v]) => `${k}=${encodeURIComponent(v)}`)
    .join("&")}`;
/** Lo que admite Hacienda en un número de factura. */
export const numeroAdmitido = (n: string) =>
  n.length <= 60 && /^[\x20-\x7e]+$/.test(n) && !/["'<>=]/.test(n);
