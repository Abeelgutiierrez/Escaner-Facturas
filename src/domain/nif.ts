const LETRAS = "TRWAGMYFPDXBNJZSQVHLCKE";

/** Quita espacios, guiones y puntos, y el prefijo ES del NIF-IVA español. */
export function normalizarNif(nif: string) {
  const limpio = nif.toUpperCase().replace(/[^A-Z0-9]/g, "");
  return /^ES[A-Z0-9]{9}$/.test(limpio) ? limpio.slice(2) : limpio;
}

/** Comprueba formato y dígito o letra de control de un NIF español (DNI, NIE o NIF de entidad). */
export function nifValido(nif: string) {
  const n = normalizarNif(nif);
  if (/^\d{8}[A-Z]$/.test(n))
    return LETRAS[Number(n.slice(0, 8)) % 23] === n[8];
  if (/^[XYZ]\d{7}[A-Z]$/.test(n))
    return LETRAS[Number("XYZ".indexOf(n[0]) + n.slice(1, 8)) % 23] === n[8];
  if (/^[KLM]\d{7}[A-Z]$/.test(n))
    return LETRAS[Number(n.slice(1, 8)) % 23] === n[8] || controlEntidad(n);
  if (/^[ABCDEFGHJNPQRSUVW]\d{7}[0-9A-J]$/.test(n)) return controlEntidad(n);
  return false;
}

function controlEntidad(n: string) {
  let suma = 0;
  for (let i = 1; i <= 7; i++) {
    const cifra = Number(n[i]);
    if (i % 2 === 0) suma += cifra;
    else suma += Math.floor((cifra * 2) / 10) + ((cifra * 2) % 10);
  }
  const control = (10 - (suma % 10)) % 10;
  return n[8] === String(control) || n[8] === "JABCDEFGHI"[control];
}

const UE =
  /^(AT|BE|BG|CY|CZ|DE|DK|EE|EL|FI|FR|HR|HU|IE|IT|LT|LU|LV|MT|NL|PL|PT|RO|SE|SI|SK)[A-Z0-9]*\d[A-Z0-9]*$/;
/** NIF-IVA de otro país de la Unión Europea. */
export const paisUe = (nif: string) => {
  const n = normalizarNif(nif);
  return !nifValido(n) && n.length >= 8 && UE.test(n);
};

/** NIF-IVA de otro país de la UE o identificador extranjero: no se puede comprobar aquí. */
export const pareceExtranjero = (nif: string) =>
  /^(AT|BE|BG|CY|CZ|DE|DK|EE|EL|FI|FR|HR|HU|IE|IT|LT|LU|LV|MT|NL|PL|PT|RO|SE|SI|SK|GB|XI|CHE|EU|US)[A-Z0-9]{5,}$/.test(
    normalizarNif(nif),
  );
