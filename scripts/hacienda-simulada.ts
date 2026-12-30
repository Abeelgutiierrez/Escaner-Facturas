/**
 * Hacienda de mentira para las pruebas. Recibe los envíos de Verifactu como el
 * servicio real, repasa su contenido por su cuenta (sin usar el código de la
 * aplicación) y contesta con el mismo formato.
 */
import { createHash } from "node:crypto";
import type { IncomingMessage, ServerResponse } from "node:http";
import forge from "node-forge";

type Nodo = { nombre: string; texto: string; hijos: Nodo[] };

/** Lee el XML de verdad: si no está bien formado, falla. */
function leer(xml: string): Nodo {
  const raiz: Nodo = { nombre: "", texto: "", hijos: [] };
  const pila = [raiz];
  for (const [, cierre, nombre, solo, texto] of xml
    .replace(/<\?xml[^>]*\?>/, "")
    .matchAll(/<(\/?)([\w:]+)[^>]*?(\/?)>|([^<]+)/g)) {
    const ahora = pila.at(-1)!;
    if (texto !== undefined) ahora.texto += texto;
    else if (cierre) {
      if (pila.pop()!.nombre !== nombre) throw new Error(`Sobra </${nombre}>`);
    } else {
      const n = { nombre, texto: "", hijos: [] };
      ahora.hijos.push(n);
      if (!solo) pila.push(n);
    }
  }
  if (pila.length !== 1) throw new Error("XML sin cerrar");
  return raiz.hijos[0];
}
const buscar = (n: Nodo | undefined, ...camino: string[]) =>
  camino.reduce<Nodo | undefined>(
    (x, c) => x?.hijos.find((h) => h.nombre.split(":")[1] === c),
    n,
  );
const valor = (n: Nodo | undefined, ...camino: string[]) =>
  (buscar(n, ...camino)?.texto ?? "")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&amp;/g, "&");

export type Hacienda = {
  /** Segundos que pide esperar entre un envío y otro. */
  espera: number;
  /** Lo que consta de cada factura. */
  constan: Map<string, "Correcta" | "AceptadaConErrores" | "Anulada">;
  /** Cuerpo de cada envío recibido. */
  envios: string[];
  /** Próximas respuestas forzadas: «caida» corta sin contestar después de anotar. */
  averias: ("caida" | "error500" | "fallo")[];
};
export const nuevaHacienda = (espera = 60): Hacienda => ({
  espera,
  constan: new Map(),
  envios: [],
  averias: [],
});

const env = (dentro: string) =>
  `<?xml version="1.0" encoding="UTF-8"?><env:Envelope xmlns:env="http://schemas.xmlsoap.org/soap/envelope/"><env:Body>${dentro}</env:Body></env:Envelope>`;

function atender(h: Hacienda, r: Nodo) {
  const alta = r.nombre.endsWith("RegistroAlta");
  const s = alta ? "" : "Anulada";
  const id = [
    `IDEmisorFactura${s}`,
    `NumSerieFactura${s}`,
    `FechaExpedicionFactura${s}`,
  ];
  const partes = id.map((c) => `${c}=${valor(r, "IDFactura", c)}`);
  const anterior = valor(r, "Encadenamiento", "RegistroAnterior", "Huella");
  if (alta)
    for (const c of ["TipoFactura", "CuotaTotal", "ImporteTotal"])
      partes.push(`${c}=${valor(r, c)}`);
  partes.push(
    `Huella=${anterior}`,
    `FechaHoraHusoGenRegistro=${valor(r, "FechaHoraHusoGenRegistro")}`,
  );
  const huella = createHash("sha256")
    .update(partes.join("&"))
    .digest("hex")
    .toUpperCase();
  const clave = id.map((c) => valor(r, "IDFactura", c)).join("|");
  const consta = h.constan.get(clave);
  const rechazo = valor(r, "RechazoPrevio");
  const nueva = alta
    ? valor(r, "Subsanacion") !== "S" || rechazo === "X"
    : valor(r, "SinRegistroPrevio") === "S";
  const destinatario = buscar(r, "Destinatarios", "IDDestinatario");
  let error: [string, string] | null = null;
  let duplicado = "";
  if (nueva && consta) {
    error = ["3000", "Registro de facturación duplicado."];
    duplicado = consta;
  } else if (!nueva && !consta)
    error = ["3002", "No existe el registro de facturación."];
  else if (/RECHAZAR/.test(valor(r, "DescripcionOperacion")) && rechazo !== "X")
    error = ["1100", "Valor o tipo incorrecto del campo."];
  let aviso: [string, string] | null = null;
  if (huella !== valor(r, "Huella"))
    aviso = ["2000", "El cálculo de la huella suministrada es incorrecta."];
  else if (valor(destinatario, "NIF") === "B99999997")
    aviso = ["2001", "El NIF del bloque Destinatarios no está identificado."];
  const estado = error
    ? "Incorrecto"
    : aviso
      ? "AceptadoConErrores"
      : "Correcto";
  if (!error)
    h.constan.set(
      clave,
      alta ? (aviso ? "AceptadaConErrores" : "Correcta") : "Anulada",
    );
  const [codigo, texto] = error ?? aviso ?? [];
  return {
    estado,
    xml: `<tikR:RespuestaLinea><tikR:IDFactura><tik:IDEmisorFactura>${valor(r, "IDFactura", id[0])}</tik:IDEmisorFactura></tikR:IDFactura><tikR:Operacion><tik:TipoOperacion>${alta ? "Alta" : "Anulacion"}</tik:TipoOperacion></tikR:Operacion><tikR:RefExterna>${valor(r, "RefExterna")}</tikR:RefExterna><tikR:EstadoRegistro>${estado}</tikR:EstadoRegistro>${codigo ? `<tikR:CodigoErrorRegistro>${codigo}</tikR:CodigoErrorRegistro><tikR:DescripcionErrorRegistro>${texto}</tikR:DescripcionErrorRegistro>` : ""}${duplicado ? `<tikR:RegistroDuplicado><tik:IdPeticionRegistroDuplicado>1</tik:IdPeticionRegistroDuplicado><tik:EstadoRegistroDuplicado>${duplicado}</tik:EstadoRegistroDuplicado></tikR:RegistroDuplicado>` : ""}</tikR:RespuestaLinea>`,
  };
}

export function contestar(h: Hacienda, cuerpo: string): string {
  h.envios.push(cuerpo);
  let sobre: Nodo | undefined;
  try {
    sobre = buscar(leer(cuerpo), "Body", "RegFactuSistemaFacturacion");
  } catch {
    // Se contesta abajo, como a cualquier mensaje mal formado.
  }
  const nif = valor(sobre, "Cabecera", "ObligadoEmision", "NIF");
  if (!sobre || !nif || h.averias[0] === "fallo") {
    h.averias.shift();
    return env(
      "<env:Fault><faultcode>env:Client</faultcode><faultstring>Codigo[4102].El XML no cumple el esquema.</faultstring></env:Fault>",
    );
  }
  const lineas = sobre.hijos
    .filter((x) => x.nombre.endsWith(":RegistroFactura"))
    .map((x) => atender(h, x.hijos[0]));
  const mal = lineas.filter((l) => l.estado !== "Correcto").length;
  const todas = lineas.every((l) => l.estado === "Incorrecto");
  return env(
    `<tikR:RespuestaRegFactuSistemaFacturacion xmlns:tikR="urn:r" xmlns:tik="urn:i">${todas ? "" : `<tikR:CSV>A-SIMULADO${h.envios.length}</tikR:CSV>`}<tikR:TiempoEsperaEnvio>${h.espera}</tikR:TiempoEsperaEnvio><tikR:EstadoEnvio>${todas ? "Incorrecto" : mal ? "ParcialmenteCorrecto" : "Correcto"}</tikR:EstadoEnvio>${lineas.map((l) => l.xml).join("")}</tikR:RespuestaRegFactuSistemaFacturacion>`,
  );
}

/** Para http.createServer o https.createServer. */
export const servidor =
  (h: Hacienda) => (peticion: IncomingMessage, respuesta: ServerResponse) => {
    const trozos: Buffer[] = [];
    peticion.on("data", (x: Buffer) => trozos.push(x));
    peticion.on("end", () => {
      if (h.averias[0] === "error500") {
        h.averias.shift();
        respuesta.writeHead(500).end("<html>Error</html>");
        return;
      }
      const texto = contestar(h, Buffer.concat(trozos).toString("utf8"));
      if (h.averias[0] === "caida") {
        h.averias.shift();
        peticion.socket.destroy();
        return;
      }
      respuesta.writeHead(200, { "Content-Type": "text/xml" }).end(texto);
    });
  };

/** Certificado inventado, como los de la FNMT. No sirve fuera de las pruebas. */
export function certificadoDePrueba({
  nombre = "SOLER VIDAL MARINA - 12345678Z",
  nif = "12345678Z",
  empresa,
  contrasena = "clave-del-certificado",
  dias = 365,
  algoritmo = "3des",
}: {
  nombre?: string;
  nif?: string;
  empresa?: { nombre: string; nif: string };
  contrasena?: string;
  dias?: number;
  algoritmo?: "3des" | "aes256";
} = {}) {
  const claves = forge.pki.rsa.generateKeyPair(2048);
  const c = forge.pki.createCertificate();
  c.publicKey = claves.publicKey;
  c.serialNumber = "01";
  c.validity.notBefore = new Date(Date.now() - 400 * 86_400_000);
  c.validity.notAfter = new Date(Date.now() + dias * 86_400_000);
  c.setSubject([
    { name: "commonName", value: nombre },
    { type: "2.5.4.5", value: `IDCES-${nif}` },
    ...(empresa
      ? [
          { name: "organizationName", value: empresa.nombre },
          { type: "2.5.4.97", value: `VATES-${empresa.nif}` },
        ]
      : []),
  ]);
  c.setIssuer(c.subject.attributes);
  c.setExtensions([
    { name: "basicConstraints", cA: true },
    {
      name: "subjectAltName",
      altNames: [{ type: 7, ip: "127.0.0.1" }],
    },
  ]);
  c.sign(claves.privateKey, forge.md.sha256.create());
  const p12 = forge.asn1
    .toDer(
      forge.pkcs12.toPkcs12Asn1(claves.privateKey, [c], contrasena, {
        algorithm: algoritmo,
      }),
    )
    .getBytes();
  return {
    p12: Buffer.from(p12, "binary"),
    contrasena,
    clave: forge.pki.privateKeyToPem(claves.privateKey),
    certificado: forge.pki.certificateToPem(c),
  };
}
