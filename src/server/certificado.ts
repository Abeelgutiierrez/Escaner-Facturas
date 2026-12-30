import {
  createCipheriv,
  createDecipheriv,
  randomBytes,
  X509Certificate,
} from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import forge from "node-forge";
import { ajuste, carpetaDatos, guardarAjuste } from "./db";
import { ErrorUsuario } from "./errores";

/**
 * Certificado digital con el que se envían los registros a Hacienda.
 *
 * Se guarda cifrado en su propio archivo y la llave, en la base de datos: ni la
 * copia de seguridad (que no lleva el archivo) ni el archivo suelto sirven por
 * separado. La contraseña del .p12 se usa una vez, al cargarlo, y no se guarda.
 */
export type Certificado = {
  /** A nombre de quién está: la persona o, si representa a una empresa, la empresa. */
  titular: string;
  nif: string;
  /** Último día que vale, en ISO. */
  caduca: string;
};
type Guardado = Certificado & { clave: string; cadena: string };

export const MAX_CERTIFICADO = 200 * 1024;
const ruta = () => path.join(carpetaDatos(), "certificado.bin");
const LLAVE = "llave_certificado";

const campo = (c: forge.pki.Certificate, oid: string) => {
  const v = c.subject.attributes.find((a) => a.type === oid)?.value;
  return typeof v === "string" ? forge.util.decodeUtf8(v) : "";
};
const texto = (c: forge.pki.Certificate, oid: string) => {
  try {
    return campo(c, oid);
  } catch {
    // Los certificados antiguos no usan UTF-8.
    const v = c.subject.attributes.find((a) => a.type === oid)?.value;
    return typeof v === "string" ? v : "";
  }
};
const NIF = /([A-Z]\d{7}[A-Z0-9]|\d{8}[A-Z])$/;

/** Abre el .p12 o .pfx. También los antiguos de la FNMT, que Node ya no admite. */
export function abrirP12(p12: Buffer, contrasena: string): Guardado {
  let bolsa: forge.pkcs12.Pkcs12Pfx;
  try {
    bolsa = forge.pkcs12.pkcs12FromAsn1(
      forge.asn1.fromDer(p12.toString("binary")),
      contrasena,
    );
  } catch (e) {
    throw new ErrorUsuario(
      /password|MAC/i.test(String(e))
        ? "La contraseña del certificado no es correcta."
        : "Ese archivo no es un certificado. Tiene que acabar en .p12 o .pfx.",
      422,
    );
  }
  const { pkcs8ShroudedKeyBag, keyBag, certBag } = forge.pki.oids;
  const sacar = (tipo: string) =>
    bolsa.getBags({ bagType: tipo })[tipo as keyof object] as
      forge.pkcs12.Bag[] | undefined;
  const privada = [
    ...(sacar(pkcs8ShroudedKeyBag) ?? []),
    ...(sacar(keyBag) ?? []),
  ].find((b) => b.key)?.key as forge.pki.rsa.PrivateKey | undefined;
  const certificados = (sacar(certBag) ?? []).flatMap((b) => b.cert ?? []);
  const suyo = certificados.find(
    (c) =>
      privada &&
      (c.publicKey as forge.pki.rsa.PublicKey).n?.equals(privada.n) === true,
  );
  if (!privada || !suyo)
    throw new ErrorUsuario(
      "El archivo no lleva la clave privada. Vuelve a exportar el certificado marcando «incluir la clave privada».",
      422,
    );
  if (suyo.validity.notAfter < new Date())
    throw new ErrorUsuario("El certificado está caducado.", 422);
  // Un certificado de representante lleva la empresa aparte de la persona.
  const empresa = NIF.exec(texto(suyo, "2.5.4.97"))?.[1];
  const persona = NIF.exec(texto(suyo, "2.5.4.5"))?.[1];
  return {
    titular:
      (empresa && texto(suyo, "2.5.4.10")) || texto(suyo, "2.5.4.3") || "",
    nif: empresa ?? persona ?? "",
    caduca: suyo.validity.notAfter.toISOString(),
    clave: forge.pki.privateKeyToPem(privada),
    cadena: [suyo, ...certificados.filter((c) => c !== suyo)]
      .map((c) => forge.pki.certificateToPem(c))
      .join(""),
  };
}

export function guardarCertificado(
  p12: Buffer,
  contrasena: string,
): Certificado {
  const c = abrirP12(p12, contrasena);
  // Falla aquí, y no al enviar, si Node no entiende el certificado.
  new X509Certificate(c.cadena);
  const llave = randomBytes(32);
  const iv = randomBytes(12);
  const cifra = createCipheriv("aes-256-gcm", llave, iv);
  const datos = Buffer.concat([
    cifra.update(JSON.stringify(c), "utf8"),
    cifra.final(),
  ]);
  fs.mkdirSync(carpetaDatos(), { recursive: true });
  const temporal = `${ruta()}.tmp`;
  fs.writeFileSync(temporal, Buffer.concat([iv, cifra.getAuthTag(), datos]), {
    mode: 0o600,
  });
  guardarAjuste(LLAVE, llave.toString("hex"));
  fs.renameSync(temporal, ruta());
  return publico(c);
}
const publico = ({ titular, nif, caduca }: Certificado): Certificado => ({
  titular,
  nif,
  caduca,
});

/** El certificado con su clave, solo para enviar. */
export function leerCertificado(): Guardado | null {
  const llave = ajuste(LLAVE);
  if (!llave || !fs.existsSync(ruta())) return null;
  try {
    const b = fs.readFileSync(ruta());
    const d = createDecipheriv(
      "aes-256-gcm",
      Buffer.from(llave, "hex"),
      b.subarray(0, 12),
    );
    d.setAuthTag(b.subarray(12, 28));
    return JSON.parse(
      Buffer.concat([d.update(b.subarray(28)), d.final()]).toString("utf8"),
    ) as Guardado;
  } catch {
    // Otra base de datos restaurada encima: hay que volver a cargarlo.
    return null;
  }
}
export function certificado(): Certificado | null {
  const c = leerCertificado();
  return c && publico(c);
}
export function quitarCertificado() {
  fs.rmSync(ruta(), { force: true });
}
