import { leerIae, rasgos, type Perfil } from "./actividad";
import { euros } from "./dinero";
import { nifValido, normalizarNif, paisUe, pareceExtranjero } from "./nif";
import {
  LEY_IRPF,
  LEY_IVA,
  LEY_SOCIEDADES,
  REGLAMENTO_IRPF,
  type Norma,
} from "./normas";

/** Clases de gasto, con el nombre que se ve en pantalla y en sumas y saldos. */
export const CATEGORIAS = {
  compras: "Material y mercancías",
  equipos: "Ordenadores, muebles y máquinas",
  programas: "Programas y suscripciones",
  profesionales: "Servicios de profesionales",
  alquiler: "Alquiler del local",
  suministros: "Luz, agua, teléfono e internet",
  viajes: "Viajes y transporte",
  comidas: "Comidas",
  combustible: "Combustible",
  coche: "Coche: compra, taller y aparcamiento",
  publicidad: "Publicidad",
  formacion: "Cursos y libros",
  seguros: "Seguros",
  banco: "Banco",
  ropa: "Ropa y complementos",
  regalos: "Regalos a clientes",
  personal: "Casa y uso personal",
  otros: "Otros gastos",
} as const;
export type Categoria = keyof typeof CATEGORIAS;
export const LISTA_CATEGORIAS = Object.keys(CATEGORIAS) as [
  Categoria,
  ...Categoria[],
];

const simple = (s: string) =>
  s
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase();

/** Se prueban en orden: primero lo más reconocible. */
const POR_NOMBRE: [Categoria, RegExp][] = [
  [
    "combustible",
    /estacion de servicio|gasoliner|carburant|combustible|\b(repsol|cepsa|moeve|galp|petronor|petroprix|ballenoil|plenoil|shell|avia|campsa|bp oil)\b/,
  ],
  [
    "ropa",
    /\b(zara|inditex|mango|h ?& ?m|hennes|primark|bershka|pull ?& ?bear|stradivarius|massimo dutti|oysho|uniqlo|zalando|shein|cortefiel|springfield|bimba y lola|desigual|nike|adidas|foot locker|calzados?|zapater\w*|moda|boutique|lenceria|sastreria|confecciones)\b/,
  ],
  [
    "personal",
    /\b(mercadona|carrefour|lidl|aldi|consum|eroski|alcampo|hipercor|supermercad\w*|netflix|hbo|disney|spotify|playstation|nintendo|gimnasio|cine\w*|peluqueria|perfumeria|sephora|druni|jugueteria|farmacia)\b/,
  ],
  [
    "comidas",
    /\b(restaurante?|taverna|taberna|bar|cafeteria|cafe|cerveceria|pizzeria|hamburgueseria|asador|bodegon|mcdonald\w*|burger|starbucks|glovo|uber eats|just eat|rostidor)\b/,
  ],
  [
    "coche",
    /\b(taller(es)? (mecanico|auto)\w*|automovil\w*|neumatic\w*|norauto|midas|feu vert|aparcamiento|parking|autopista\w*|peaje\w*|itv|concesionari\w*|motor)\b/,
  ],
  [
    "viajes",
    /\b(renfe|ouigo|iryo|avlo|vueling|iberia|ryanair|easyjet|air europa|hotel\w*|hostal|booking|airbnb|taxi\w*|cabify|uber|bolt|alsa|metro|viajes)\b/,
  ],
  [
    "programas",
    /\b(google|openai|chatgpt|anthropic|microsoft|adobe|canva|figma|notion|dropbox|github|slack|zoom|atlassian|apple|amazon web services|aws|vercel|hetzner|ovh\w*|ionos|hostinger|godaddy|software|cloud|hosting|saas|holded|mailchimp|shopify)\b/,
  ],
  [
    "suministros",
    /\b(energia|endesa|iberdrola|naturgy|totalenergies|electric\w*|aigues|aguas|canal de isabel|gas natural|telefon\w*|movistar|vodafone|orange|masorange|digi|yoigo|o2|telecom\w*|fibra)\b/,
  ],
  [
    "alquiler",
    /\b(coworking|inmobiliaria|alquiler\w*|arrendamiento\w*|lloguer\w*)\b/,
  ],
  [
    "profesionales",
    /\b(gestoria|asesoria|abogad\w*|notari\w*|consultor\w*|procurador\w*|freelance|traduc\w*|arquitect\w*)\b/,
  ],
  [
    "publicidad",
    /\b(meta platforms|facebook|linkedin|tiktok|publicidad|imprenta|impremta|rotul\w*|marketing|grafiques|graficas)\b/,
  ],
  [
    "formacion",
    /\b(academia|escuela|formacion|curso\w*|udemy|domestika|librer\w*|llibreria|editorial|universi\w*|colegio)\b/,
  ],
  [
    "seguros",
    /\b(seguros?|mapfre|axa|allianz|generali|mutua|sanitas|adeslas|asisa|dkv)\b/,
  ],
  [
    "banco",
    /\b(banco|bank|caixabank|bbva|santander|sabadell|kutxabank|unicaja|stripe|paypal|sumup)\b/,
  ],
  [
    "equipos",
    /\b(informatica|pccomponentes|mediamarkt|media markt|fnac|worten|ikea|fotolab|fotografia|muebles?|electronica|maquinaria|dell|lenovo|hp)\b/,
  ],
  [
    "compras",
    /\b(papeleri\w*|suministros|ferreteri\w*|leroy merlin|material\w*|mayorista\w*|distribucion\w*|amazon)\b/,
  ],
];
/** Lo que delata un gasto aunque el nombre del proveedor no diga nada. */
const POR_TEXTO: [Categoria, RegExp][] = [
  ["combustible", /\b(gasolina|gasoleo|diesel|sin plomo|sp ?95|litros)\b/],
  [
    "alquiler",
    /\b(renta|alquiler|arrendamiento) (del |de )?(local|oficina|despacho|mensual)/,
  ],
  ["comidas", /\b(menu del dia|menus?|comensales|cubiertos)\b/],
  [
    "ropa",
    /\b(camiseta|pantalon|vestido|zapatillas|zapatos|chaqueta|falda|abrigo|bolso)\b/,
  ],
  ["coche", /\b(matricula|bastidor|cambio de aceite|neumaticos)\b/],
];
export function clasificar(nombre: string, texto = ""): Categoria | null {
  const n = simple(nombre);
  const t = simple(texto);
  return (
    POR_NOMBRE.find(([, r]) => r.test(n))?.[0] ??
    POR_TEXTO.find(([, r]) => r.test(t))?.[0] ??
    null
  );
}

/** Clase del último gasto guardado de cada proveedor. */
export type Recordada = { nombre: string; nif: string; categoria: Categoria };
/** Lo que se eligió la última vez: por el NIF o, si alguna de las dos no lo lleva, por el nombre. */
export function recordar(
  nombre: string,
  nif: string,
  anteriores: Recordada[],
): Categoria | null {
  const id = normalizarNif(nif);
  const n = simple(nombre).trim();
  return (
    (id && anteriores.find((a) => normalizarNif(a.nif) === id)?.categoria) ||
    (n &&
      anteriores.find((a) => (!id || !a.nif) && simple(a.nombre).trim() === n)
        ?.categoria) ||
    null
  );
}
/** Clase de un gasto por su proveedor: manda lo que eligió la persona. */
export const claseDe = (
  nombre: string,
  nif: string,
  anteriores: Recordada[],
): Categoria | null => recordar(nombre, nif, anteriores) ?? clasificar(nombre);

/* ── De qué país viene ──────────────────────────────────────────────────── */

export const ORIGENES = {
  es: "España",
  ue: "Otro país de la UE",
  fuera: "Fuera de la UE",
} as const;
export type Origen = keyof typeof ORIGENES;

const DE_LA_UE =
  /\b(ireland|irlanda|gmbh|ug|s\.?a\.?r\.?l|b\.?v|oy|a\/s|aps|sas|srl|s\.?p\.?a|sp\. z o\.? ?o|lda|emea|luxembourg|deutschland|france|italia|portugal|dublin)\b/;
const DE_FUERA =
  /\b(inc|llc|pbc|corp|corporation|pty|ltd|limited|usa|united states|estados unidos|california|delaware|united kingdom|reino unido|switzerland|suiza)\b/;
/** País del otro según su NIF y, si no lo dice, según la forma de su nombre. */
export function origenDe(nif: string, nombre: string): Origen {
  const n = normalizarNif(nif);
  // Una multinacional con NIF español factura con IVA español.
  if (nifValido(n)) return "es";
  if (paisUe(n)) return "ue";
  if (pareceExtranjero(n)) return "fuera";
  const s = simple(nombre);
  return DE_LA_UE.test(s) ? "ue" : DE_FUERA.test(s) ? "fuera" : "es";
}

/* ── Gastos dudosos ─────────────────────────────────────────────────────── */

/** Qué parte se deduce del IVA y qué parte cuenta como gasto en el IRPF. */
export type Reparto = { iva: number; renta: number };
export type Opcion = Reparto & { texto: string; detalle: string };
export type Duda = {
  titulo: string;
  motivo: string;
  normas: Norma[];
  /** La primera es la que se propone. */
  opciones: Opcion[];
};
const TODO: Reparto = { iva: 100, renta: 100 };
const NADA: Reparto = { iva: 0, renta: 0 };
const NO: Opcion = {
  ...NADA,
  texto: "No deducirlo",
  detalle: "Se guarda, pero no resta en ningún impuesto.",
};
/** A partir de aquí, en el IRPF un equipo se reparte en varios años. */
const LIBRE = 30000;

/**
 * Lo que preguntaría un gestor antes de meter este gasto. Nulo si con esta
 * actividad no hay nada que preguntar. Es una orientación, no una resolución.
 */
export function dudaDe(
  categoria: Categoria | null,
  base: number,
  perfil: Perfil,
): Duda | null {
  const r = rasgos(perfil);
  const oficio =
    perfil.actividad.toLowerCase() ||
    (leerIae(perfil.iae) ? "tu actividad" : "un negocio como el tuyo");
  switch (categoria) {
    case "ropa":
      if (r.ropa) return null;
      return {
        titulo: "¿Esta ropa es solo para trabajar?",
        motivo: `La ropa de calle no se puede deducir, aunque te la pongas para trabajar. Sí se puede un uniforme o la ropa de protección. En ${oficio === "tu actividad" ? oficio : `«${oficio}»`}, Hacienda suele rechazarla.`,
        normas: [LEY_IVA(95), REGLAMENTO_IRPF(22)],
        opciones: [
          NO,
          {
            ...TODO,
            texto: "Es ropa de trabajo",
            detalle: "Se deduce entera. Guarda una prueba: foto, logotipo…",
          },
        ],
      };
    case "personal":
      if (r.comida) return null;
      return {
        titulo: "¿Esto es del negocio o de casa?",
        motivo:
          "Es un sitio donde se compran cosas para casa. Solo se deduce lo que se usa únicamente para trabajar.",
        normas: [LEY_IVA(95), REGLAMENTO_IRPF(22)],
        opciones: [
          NO,
          {
            ...TODO,
            texto: "Es del negocio",
            detalle: "Se deduce entero.",
          },
        ],
      };
    case "combustible":
    case "coche":
      if (r.vehiculo) return null;
      return {
        titulo: "¿Usas el coche solo para trabajar?",
        motivo:
          "Si también lo usas en tu vida privada, se deduce la mitad del IVA y nada en el IRPF. Hacienda puede pedirte que demuestres cuánto lo usas para trabajar.",
        normas: [LEY_IVA(95), REGLAMENTO_IRPF(22)],
        opciones: [
          {
            iva: 50,
            renta: 0,
            texto: "Lo uso para las dos cosas",
            detalle: "La mitad del IVA y nada en el IRPF.",
          },
          {
            ...TODO,
            texto: "Solo para trabajar",
            detalle: "Se deduce entero, y hay que poder demostrarlo.",
          },
          NO,
        ],
      };
    case "comidas":
      if (r.comida) return null;
      return {
        titulo: "¿Fue una comida de trabajo?",
        motivo:
          "Se deduce si fue trabajando fuera, en un restaurante y pagando con tarjeta. En España, para tu propia comida, hasta 26,67 € al día (53,34 € si duermes fuera).",
        normas: [LEY_IRPF(30), LEY_IVA(96)],
        opciones: [
          {
            ...TODO,
            texto: "Sí, de trabajo",
            detalle: "Se deduce. Apunta con quién o por qué fue.",
          },
          NO,
        ],
      };
    case "regalos":
      return {
        titulo: "¿Es un regalo para un cliente?",
        motivo:
          "El IVA de los regalos no se deduce. En el IRPF cuentan como gasto, hasta el 1 % de lo que facturas en el año.",
        normas: [LEY_IVA(96), LEY_SOCIEDADES(15)],
        opciones: [
          {
            iva: 0,
            renta: 100,
            texto: "Sí, es un regalo",
            detalle: "Sin deducir el IVA. Cuenta como gasto en el IRPF.",
          },
          NO,
        ],
      };
    case "equipos":
      if (Math.abs(base) <= LIBRE) return null;
      return {
        titulo: "Esto te va a durar varios años",
        motivo: `El IVA se deduce entero ahora. En el IRPF, lo que cuesta más de ${euros(LIBRE).replace(",00", "")} se reparte: en informática, como mucho el 26 % cada año. El resto te toca los años siguientes; apúntatelo, porque la aplicación todavía no lo reparte sola.`,
        normas: [LEY_IRPF(30), REGLAMENTO_IRPF(30)],
        opciones: [
          {
            iva: 100,
            renta: 26,
            texto: "Repartirlo por años",
            detalle: "Todo el IVA y el 26 % en el IRPF de este año.",
          },
          {
            ...TODO,
            texto: "Son cosas pequeñas",
            detalle: "Varios artículos de hasta 300 € cada uno: todo ahora.",
          },
        ],
      };
    default:
      return null;
  }
}

/** Reparto con el que se propone un gasto. Los de casa, según los metros que se usan para trabajar. */
export function repartoPropuesto(
  categoria: Categoria | null,
  base: number,
  perfil: Perfil,
): Reparto {
  const duda = dudaDe(categoria, base, perfil);
  let { iva, renta } = duda?.opciones[0] ?? TODO;
  if (categoria === "suministros" && perfil.casa) {
    // Artículo 30.2.5.ª b) de la Ley del IRPF: el 30 % de la parte de la vivienda afecta.
    renta = Math.round(perfil.casa * 0.3);
    iva = perfil.casa;
  }
  if (perfil.exenta) iva = 0;
  return { iva, renta };
}
