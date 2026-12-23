/** Los importes se guardan siempre en céntimos (enteros) y los tipos de IVA en centésimas de punto (21 % = 2100). */

/** Redondeo comercial (la mitad se aleja de cero), igual que ROUND de Excel. */
export function redondear(valor: number) {
  const ajuste = Math.abs(valor) * (1 + Number.EPSILON * 4);
  return Math.sign(valor) * Math.round(ajuste) || 0;
}

/** De un número decimal (12.34) a céntimos (1234). */
export const aCentimos = (euros: number) => redondear(euros * 100);

/**
 * Lee un número escrito por una persona: «1.234,56», «1234.56», «1 234,56 €», «-20».
 * Devuelve las centésimas o `null` si no es un número.
 */
export function leerDecimal(texto: string): number | null {
  let t = texto.replace(/[\s €%]/g, "").replace(/^[−–]/, "-");
  if (!t) return null;
  const coma = t.lastIndexOf(",");
  const punto = t.lastIndexOf(".");
  if (coma >= 0 && punto >= 0) {
    // El separador que aparece más a la derecha es el decimal.
    t =
      coma > punto
        ? t.replace(/\./g, "").replace(",", ".")
        : t.replace(/,/g, "");
  } else if (coma >= 0) {
    t = t.replace(",", ".");
  } else if (/^-?[1-9]\d{0,2}(\.\d{3})+$/.test(t)) {
    // «1.234» es mil doscientos treinta y cuatro en España.
    t = t.replace(/\./g, "");
  }
  if (!/^-?(\d+(\.\d*)?|\.\d+)$/.test(t)) return null;
  return aCentimos(Number(t));
}

const formatoEuros = new Intl.NumberFormat("es-ES", {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
  useGrouping: "always",
});
/** «1.234,56 €» */
export const euros = (centimos: number) => `${numero(centimos)} €`;
/** «1.234,56» */
export const numero = (centimos: number) =>
  formatoEuros.format(centimos / 100).replace("-", "−");
/** «1234,56», para rellenar un campo de texto. */
export const paraCampo = (centesimas: number | null) =>
  centesimas === null
    ? ""
    : (centesimas / 100).toFixed(2).replace(".", ",");
/** «21 %» o «7,5 %» */
export const porcentaje = (centesimas: number) =>
  `${String(centesimas / 100).replace(".", ",")} %`;
/** «21» o «7,5», para rellenar un campo de texto. */
export const porcentajeParaCampo = (centesimas: number | null) =>
  centesimas === null ? "" : String(centesimas / 100).replace(".", ",");

/** Cuota de IVA en céntimos para una base en céntimos y un tipo en centésimas de punto. */
export const cuotaDe = (base: number, tipo: number) =>
  redondear((base * tipo) / 10000);
