import {
  createHash,
  createHmac,
  randomBytes,
  scryptSync,
  timingSafeEqual,
} from "node:crypto";
import { ajuste, guardarAjuste, negocio } from "./db";
import { ErrorUsuario } from "./errores";

/**
 * Acceso con una contraseña por negocio. Se crea al abrir la aplicación por
 * primera vez y se guarda cifrada (scrypt). Si existe PANEL_PASSWORD, manda
 * ella: sirve para fijarla al desplegar o para volver a entrar si se olvida.
 *
 * La cookie guarda una caducidad firmada. La clave de firma sale de un secreto
 * y de la contraseña: si cambia la contraseña, se cierran todas las sesiones.
 * El secreto es SESSION_SECRET o, si no se define, uno creado al primer
 * arranque y guardado en la base de datos.
 */
export const COOKIE = "anax_facturas";
export const DIAS_SESION = 30;
export const MIN_CONTRASENA = 8;

const deEntorno = () => process.env.PANEL_PASSWORD || "";
const guardada = () => ajuste("contrasena");
/**
 * - «entorno»: la fija PANEL_PASSWORD.
 * - «guardada»: la creó la persona al estrenar la aplicación.
 * - «crear»: instalación sin estrenar; quien entra la crea.
 * - «falta»: hay datos y ninguna contraseña. No se deja crear una, para que
 *   nadie se quede con los datos de otro.
 */
export function modoAcceso(): "entorno" | "guardada" | "crear" | "falta" {
  if (deEntorno()) return "entorno";
  if (guardada()) return "guardada";
  return negocio() ? "falta" : "crear";
}
const cifrar = (clave: string, sal: string) =>
  scryptSync(clave.normalize("NFC"), sal, 32).toString("hex");
export function guardarContrasena(nueva: string) {
  if (nueva.length < MIN_CONTRASENA)
    throw new ErrorUsuario(
      `La contraseña debe tener al menos ${MIN_CONTRASENA} caracteres.`,
    );
  if (nueva.length > 200)
    throw new ErrorUsuario("La contraseña es demasiado larga.");
  const sal = randomBytes(16).toString("hex");
  guardarAjuste("contrasena", `${sal}:${cifrar(nueva, sal)}`);
}

function secreto() {
  let s = process.env.SESSION_SECRET || ajuste("secreto_sesion");
  if (!s)
    guardarAjuste("secreto_sesion", (s = randomBytes(32).toString("hex")));
  return createHash("sha256")
    .update(`${s}:${deEntorno() || guardada() || ""}`)
    .digest();
}
const firmar = (texto: string) =>
  createHmac("sha256", secreto()).update(texto).digest("base64url");
function iguales(a: string, b: string) {
  const x = createHash("sha256").update(a).digest();
  const y = createHash("sha256").update(b).digest();
  return timingSafeEqual(x, y);
}

export function contrasenaCorrecta(candidata: string) {
  if (deEntorno()) return iguales(candidata, deEntorno());
  const [sal, cifrada] = (guardada() ?? "").split(":");
  return (
    Boolean(cifrada) && iguales(cifrar(candidata.slice(0, 200), sal), cifrada)
  );
}
export function crearSesion(ahora = Date.now()) {
  const caduca = String(ahora + DIAS_SESION * 86_400_000);
  return `${caduca}.${firmar(caduca)}`;
}
export function sesionValida(cookie: string | undefined, ahora = Date.now()) {
  if (!cookie || !(deEntorno() || guardada())) return false;
  const [caduca, firma] = cookie.split(".");
  if (!caduca || !firma || !(Number(caduca) > ahora)) return false;
  return iguales(firma, firmar(caduca));
}

/** Límite de intentos en memoria: basta con un proceso por instalación. */
const intentos = new Map<string, number[]>();
export function permitido(clave: string, max: number, ventana: number) {
  const ahora = Date.now();
  const recientes = (intentos.get(clave) || []).filter(
    (t) => ahora - t < ventana,
  );
  if (recientes.length >= max) return false;
  recientes.push(ahora);
  intentos.set(clave, recientes);
  if (intentos.size > 10_000) intentos.clear();
  return true;
}
export const olvidarIntentos = (clave: string) => intentos.delete(clave);
export const ip = (h: Headers) =>
  h.get("x-forwarded-for")?.split(",").at(-1)?.trim() || "local";
