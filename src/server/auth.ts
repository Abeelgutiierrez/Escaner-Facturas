import {
  createHash,
  createHmac,
  randomBytes,
  timingSafeEqual,
} from "node:crypto";
import { ajuste, guardarAjuste } from "./db";

/**
 * Acceso con una contraseña por negocio (PANEL_PASSWORD).
 *
 * La cookie guarda una caducidad firmada. La clave de firma sale de un secreto
 * y de la contraseña: si cambia la contraseña, se cierran todas las sesiones.
 * El secreto es SESSION_SECRET o, si no se define, uno creado al primer
 * arranque y guardado en la base de datos.
 */
export const COOKIE = "anax_facturas";
export const DIAS_SESION = 30;

export const contrasena = () => process.env.PANEL_PASSWORD || "";
function secreto() {
  let s = process.env.SESSION_SECRET || ajuste("secreto_sesion");
  if (!s)
    guardarAjuste("secreto_sesion", (s = randomBytes(32).toString("hex")));
  return createHash("sha256").update(`${s}:${contrasena()}`).digest();
}
const firmar = (texto: string) =>
  createHmac("sha256", secreto()).update(texto).digest("base64url");
function iguales(a: string, b: string) {
  const x = createHash("sha256").update(a).digest();
  const y = createHash("sha256").update(b).digest();
  return timingSafeEqual(x, y);
}

export const contrasenaCorrecta = (candidata: string) =>
  Boolean(contrasena()) && iguales(candidata, contrasena());
export function crearSesion(ahora = Date.now()) {
  const caduca = String(ahora + DIAS_SESION * 86_400_000);
  return `${caduca}.${firmar(caduca)}`;
}
export function sesionValida(cookie: string | undefined, ahora = Date.now()) {
  if (!contrasena() || !cookie) return false;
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
