import { esProfesional, type Perfil } from "./actividad";
import { cuotaDe, redondear } from "./dinero";
import {
  conInversion,
  pendiente as porComprobar,
  type Datos,
  type Factura,
} from "./factura";
import { CATEGORIAS, clasificar, type Categoria } from "./gastos";
import {
  baseDe,
  deducibleDe,
  gastoIrpf,
  inversionDe,
  cuotaDeducible,
  TIPO_INVERSION,
} from "./libro";
import { codigo, comparar, type Trimestre } from "./trimestre";

/**
 * Casillas de los modelos 303, 130, 111 y 115, según las instrucciones de la
 * Agencia Tributaria para 2026. Los importes van en céntimos.
 */
export type Casilla = {
  n: string;
  valor: number;
  /** Los números de perceptores y los porcentajes no son importes. */
  unidad?: "personas" | "tipo";
};
export type FilaModelo = {
  texto: string;
  casillas: Casilla[];
  /** Resultado de sumar las anteriores: se ve destacada. */
  suma?: boolean;
};
export type Bloque = { titulo: string; filas: FilaModelo[] };
export type NumeroModelo = "303" | "130" | "111" | "115";
export type Modelo = {
  numero: NumeroModelo;
  nombre: string;
  /** Si hay que presentarlo este trimestre. */
  toca: boolean;
  resultado: number;
  /** En una frase: qué hacer con él. */
  veredicto: string;
  avisos: string[];
  bloques: Bloque[];
};
export type Modelos = Record<NumeroModelo, Modelo>;
/** Lo que se guarda al enviar un trimestre. */
export type Guardados = {
  modelos: Modelos;
  /** Del cuarto trimestre: el IVA a favor se pidió de vuelta y ya no se arrastra. */
  devolucion: boolean;
};
export type DatosTrimestre = {
  trimestre: Trimestre;
  facturas: Factura[];
  guardados: Guardados | null;
};

const suma = <T>(l: T[], de: (x: T) => number) =>
  l.reduce((s, x) => s + de(x), 0);
/** El valor de una casilla ya calculada. */
export const casilla = (m: Modelo, n: string) =>
  m.bloques
    .flatMap((b) => b.filas)
    .flatMap((f) => f.casillas)
    .find((c) => c.n === n)?.valor ?? 0;

const datosDe = (facturas: Factura[], tipo: Datos["tipo"]) =>
  facturas
    .filter((f) => f.estado === "importada" && f.datos.tipo === tipo)
    .map((f) => f.datos);
export const categoriaDe = (d: Datos): Categoria =>
  d.categoria ?? clasificar(d.nombre) ?? "otros";

/* ── 303: IVA ───────────────────────────────────────────────────────────── */

/** A partir de este importe un equipo es bien de inversión (artículo 108 de la Ley del IVA). */
const INVERSION = 300506;
const RECARGOS: Record<number, number> = { 2100: 520, 1000: 140, 400: 50 };

function modelo303(
  t: Trimestre,
  facturas: Factura[],
  pendiente: number,
  perfil: Perfil,
): Modelo {
  const emitidas = datosDe(facturas, "emitida");
  const recibidas = datosDe(facturas, "recibida");
  const avisos: string[] = [];
  const esAbono = (d: Datos) => baseDe(d) < 0;
  const lineas = emitidas
    .filter((d) => !esAbono(d))
    .flatMap((d) => d.lineas.map((l) => ({ ...l, d })));
  const deTipo = (tipo: number) => {
    const l = lineas.filter((x) => x.tipo === tipo && x.cuota);
    return {
      base: suma(l, (x) => x.base ?? 0),
      cuota: suma(l, (x) => x.cuota ?? 0),
    };
  };
  const raras = lineas.filter(
    (l) => l.cuota && ![2100, 1000, 400].includes(l.tipo ?? 0),
  );
  if (raras.length)
    avisos.push(
      "Hay facturas emitidas con un IVA que no es del 4, 10 o 21 %. No están en estas casillas: revísalas.",
    );
  // Recargo de equivalencia: cada tipo de IVA tiene el suyo.
  const recargo: Record<number, { base: number; cuota: number }> = {
    520: { base: 0, cuota: 0 },
    140: { base: 0, cuota: 0 },
    50: { base: 0, cuota: 0 },
  };
  for (const d of emitidas.filter((x) => x.recargo && !esAbono(x))) {
    let queda = d.recargo;
    const suyas = d.lineas.filter((l) => RECARGOS[l.tipo ?? 0]);
    suyas.forEach((l, i) => {
      const r = RECARGOS[l.tipo!];
      const c =
        i === suyas.length - 1
          ? queda
          : Math.min(queda, cuotaDe(l.base ?? 0, r));
      queda -= c;
      recargo[r].base += l.base ?? 0;
      recargo[r].cuota += c;
    });
  }
  const abonos = emitidas.filter(esAbono);
  const abonoBase = suma(abonos, (d) =>
    suma(d.lineas, (l) => (l.cuota ? (l.base ?? 0) : 0)),
  );
  const abonoCuota = suma(abonos, (d) => suma(d.lineas, (l) => l.cuota ?? 0));
  const abonoRecargo = suma(abonos, (d) => d.recargo);

  const inversiones = recibidas.filter(conInversion);
  const deUe = inversiones.filter((d) => d.origen === "ue");
  const deFuera = inversiones.filter((d) => d.origen === "fuera");

  const [i4, i10, i21] = [400, 1000, 2100].map(deTipo);
  const c11 = suma(deUe, inversionDe);
  const c13 = suma(deFuera, inversionDe);
  const c27 =
    i4.cuota +
    i10.cuota +
    i21.cuota +
    c11 +
    c13 +
    abonoCuota +
    abonoRecargo +
    suma(Object.values(recargo), (r) => r.cuota);

  // IVA deducible. La base es la de la parte que se deduce.
  const parte = (l: Datos[], cuota: (d: Datos) => number) => ({
    base: suma(l, (d) =>
      cuota(d) ? redondear((baseConIva(d) * deducibleDe(d)) / 100) : 0,
    ),
    cuota: suma(l, cuota),
  });
  const baseConIva = (d: Datos) =>
    conInversion(d)
      ? baseDe(d)
      : suma(d.lineas, (l) => (l.cuota ? (l.base ?? 0) : 0));
  const soportada = (d: Datos) =>
    suma(d.lineas, (l) => cuotaDeducible(l.cuota ?? 0, d));
  const invertida = (d: Datos) =>
    suma(d.lineas, (l) =>
      cuotaDeducible(cuotaDe(l.base ?? 0, TIPO_INVERSION), d),
    );
  const duradero = (d: Datos) =>
    ["equipos", "coche"].includes(categoriaDe(d)) && baseDe(d) > INVERSION;
  const normales = recibidas.filter((d) => !conInversion(d) && !esAbono(d));
  const juntar = (
    a: { base: number; cuota: number },
    b: { base: number; cuota: number },
  ) => ({ base: a.base + b.base, cuota: a.cuota + b.cuota });
  const no = (f: (d: Datos) => boolean) => (d: Datos) => !f(d);
  const c28 = juntar(
    parte(normales.filter(no(duradero)), soportada),
    parte(deFuera.filter(no(duradero)), invertida),
  );
  const c30 = juntar(
    parte(normales.filter(duradero), soportada),
    parte(deFuera.filter(duradero), invertida),
  );
  const c36 = parte(deUe.filter(no(duradero)), invertida);
  const c38 = parte(deUe.filter(duradero), invertida);
  const c40 = parte(
    recibidas.filter((d) => !conInversion(d) && esAbono(d)),
    soportada,
  );
  const c45 = c28.cuota + c30.cuota + c36.cuota + c38.cuota + c40.cuota;
  const c46 = c27 - c45;
  const c78 = Math.min(pendiente, Math.max(0, c46));
  const c69 = c46 - c78;

  const sinIva = (origen: Datos["origen"]) =>
    suma(
      emitidas.filter((d) => d.origen === origen),
      (d) => suma(d.lineas, (l) => (l.cuota ? 0 : (l.base ?? 0))),
    );
  const [c59, c120, exentas] = [sinIva("ue"), sinIva("fuera"), sinIva("es")];
  if (c59 || c11)
    avisos.push(
      "Has trabajado con empresas de otros países de la UE: también toca el modelo 349, y hay que estar en el registro de operadores intracomunitarios (ROI).",
    );
  if (c120)
    avisos.push(
      "Lo facturado fuera de la UE está en la casilla 120, la de los servicios. Si has enviado productos, va en la 60.",
    );
  if (exentas && !perfil.exenta)
    avisos.push(
      "Hay facturas emitidas sin IVA a clientes de España. Si tienes también actividad exenta, no podrás deducir todo el IVA de los gastos (regla de prorrata).",
    );

  const hayMovimiento = Boolean(c27 || c45);
  const toca = !perfil.exenta;
  if (perfil.exenta && (c11 || c13))
    avisos.push(
      "Tu actividad está exenta, pero el IVA de los proveedores de otros países se paga igual, con el modelo 309.",
    );
  const eur = (n: string, valor: number): Casilla => ({ n, valor });
  const tipo = (n: string, valor: number): Casilla => ({
    n,
    valor,
    unidad: "tipo",
  });
  const rec = (n: [string, string, string], r: number, texto: string) => ({
    texto,
    casillas: [
      eur(n[0], recargo[r].base),
      tipo(n[1], r),
      eur(n[2], recargo[r].cuota),
    ],
  });
  return {
    numero: "303",
    nombre: "IVA",
    toca,
    resultado: c69,
    veredicto: !toca
      ? "Tu actividad está exenta de IVA: no se presenta."
      : c69 > 0
        ? "A pagar"
        : c69 < 0
          ? t.numero === 4
            ? "A tu favor: puedes pedir que te lo devuelvan"
            : "A tu favor: se resta en el siguiente"
          : hayMovimiento
            ? "Sale a cero, pero se presenta igual"
            : "Sin movimientos, pero se presenta igual",
    avisos,
    bloques: [
      {
        titulo: "IVA que has cobrado",
        filas: [
          {
            texto: "Al 4 %",
            casillas: [
              eur("01", i4.base),
              tipo("02", 400),
              eur("03", i4.cuota),
            ],
          },
          {
            texto: "Al 10 %",
            casillas: [
              eur("04", i10.base),
              tipo("05", 1000),
              eur("06", i10.cuota),
            ],
          },
          {
            texto: "Al 21 %",
            casillas: [
              eur("07", i21.base),
              tipo("08", 2100),
              eur("09", i21.cuota),
            ],
          },
          {
            texto: "Compras a otros países de la UE",
            casillas: [eur("10", suma(deUe, baseDe)), eur("11", c11)],
          },
          {
            texto: "Compras fuera de la UE",
            casillas: [eur("12", suma(deFuera, baseDe)), eur("13", c13)],
          },
          {
            texto: "Facturas rectificativas",
            casillas: [eur("14", abonoBase), eur("15", abonoCuota)],
          },
          rec(["168", "169", "170"], 50, "Recargo del 0,5 %"),
          rec(["19", "20", "21"], 140, "Recargo del 1,4 %"),
          rec(["22", "23", "24"], 520, "Recargo del 5,2 %"),
          {
            texto: "Recargo de las rectificativas",
            casillas: [
              eur("25", abonoRecargo ? abonoBase : 0),
              eur("26", abonoRecargo),
            ],
          },
          {
            texto: "Total cobrado",
            casillas: [eur("27", c27)],
            suma: true,
          },
        ],
      },
      {
        titulo: "IVA que te puedes deducir",
        filas: [
          {
            texto: "Gastos corrientes",
            casillas: [eur("28", c28.base), eur("29", c28.cuota)],
          },
          {
            texto: "Equipos de más de 3.005,06 €",
            casillas: [eur("30", c30.base), eur("31", c30.cuota)],
          },
          {
            texto: "Compras a otros países de la UE",
            casillas: [eur("36", c36.base), eur("37", c36.cuota)],
          },
          {
            texto: "Equipos comprados en la UE",
            casillas: [eur("38", c38.base), eur("39", c38.cuota)],
          },
          {
            texto: "Abonos de proveedores",
            casillas: [eur("40", c40.base), eur("41", c40.cuota)],
          },
          {
            texto: "Total que se deduce",
            casillas: [eur("45", c45)],
            suma: true,
          },
          {
            texto: "Diferencia",
            casillas: [eur("46", c46)],
            suma: true,
          },
        ],
      },
      {
        titulo: "Resultado",
        filas: [
          {
            texto: "A tu favor de trimestres anteriores",
            casillas: [eur("110", pendiente)],
          },
          {
            texto: "Lo que se resta ahora",
            casillas: [eur("78", c78)],
          },
          {
            texto: "Lo que queda para después",
            casillas: [eur("87", pendiente - c78)],
          },
          {
            texto: "Resultado",
            casillas: [eur("71", c69)],
            suma: true,
          },
        ],
      },
      {
        titulo: "Ventas sin IVA",
        filas: [
          { texto: "A empresas de la UE", casillas: [eur("59", c59)] },
          { texto: "Fuera de la UE", casillas: [eur("120", c120)] },
        ],
      },
    ],
  };
}

/* ── 111 y 115: retenciones ─────────────────────────────────────────────── */

function retenciones(facturas: Factura[]) {
  const con = datosDe(facturas, "recibida").filter((d) => d.retencion);
  const grupo = (l: Datos[]) => ({
    personas: new Set(l.map((d) => d.nif || d.nombre)).size,
    base: suma(l, baseDe),
    retencion: suma(l, (d) => d.retencion),
  });
  const alquiler = con.filter((d) => categoriaDe(d) === "alquiler");
  const a = grupo(con.filter((d) => !alquiler.includes(d)));
  const b = grupo(alquiler);
  const m111: Modelo = {
    numero: "111",
    nombre: "Retenciones a profesionales",
    toca: Boolean(a.retencion),
    resultado: a.retencion,
    veredicto: a.retencion
      ? "A pagar: es dinero que ya has descontado en sus facturas"
      : "Ningún profesional te ha facturado con retención",
    avisos: a.retencion
      ? ["Si tienes empleados, añade sus retenciones en las casillas 01 a 03."]
      : [],
    bloques: [
      {
        titulo: "Rendimientos de actividades económicas",
        filas: [
          {
            texto: "Profesionales que te han facturado",
            casillas: [{ n: "07", valor: a.personas, unidad: "personas" }],
          },
          {
            texto: "Lo que te han facturado, sin IVA",
            casillas: [{ n: "08", valor: a.base }],
          },
          {
            texto: "Lo que les has retenido",
            casillas: [{ n: "09", valor: a.retencion }],
          },
          {
            texto: "Suma de retenciones",
            casillas: [{ n: "28", valor: a.retencion }],
            suma: true,
          },
          {
            texto: "Resultado",
            casillas: [{ n: "30", valor: a.retencion }],
            suma: true,
          },
        ],
      },
    ],
  };
  const m115: Modelo = {
    numero: "115",
    nombre: "Retención del alquiler",
    toca: Boolean(b.retencion),
    resultado: b.retencion,
    veredicto: b.retencion
      ? "A pagar: es dinero que ya has descontado en el alquiler"
      : "No hay ningún alquiler con retención",
    avisos: [],
    bloques: [
      {
        titulo: "Alquiler de locales",
        filas: [
          {
            texto: "Propietarios",
            casillas: [{ n: "01", valor: b.personas, unidad: "personas" }],
          },
          {
            texto: "Alquiler, sin IVA",
            casillas: [{ n: "02", valor: b.base }],
          },
          {
            texto: "Retenciones",
            casillas: [{ n: "03", valor: b.retencion }],
          },
          {
            texto: "Resultado",
            casillas: [{ n: "05", valor: b.retencion }],
            suma: true,
          },
        ],
      },
    ],
  };
  return { m111, m115 };
}

/* ── 130: pago a cuenta del IRPF ────────────────────────────────────────── */

/** Parte de los ingresos que lleva retención, de 0 a 1. Nulo si no hay ingresos. */
function parteRetenida(facturas: Factura[]) {
  const e = datosDe(facturas, "emitida");
  const total = suma(e, baseDe);
  return total > 0
    ? suma(
        e.filter((d) => d.retencion),
        baseDe,
      ) / total
    : null;
}
const MINORACION: [number, number][] = [
  [900000, 10000],
  [1000000, 7500],
  [1100000, 5000],
  [1200000, 2500],
];

function modelo130(
  t: Trimestre,
  delAnio: DatosTrimestre[],
  delAnterior: Factura[],
  previos: Modelo[],
  perfil: Perfil,
): Modelo {
  const facturas = delAnio.flatMap((x) => x.facturas);
  const emitidas = datosDe(facturas, "emitida");
  const recibidas = datosDe(facturas, "recibida");
  const avisos: string[] = [];
  const parte = parteRetenida(delAnterior) ?? parteRetenida(facturas);
  const exento =
    perfil.retenciones === "si" ||
    (perfil.retenciones === "auto" &&
      esProfesional(perfil) &&
      parte !== null &&
      parte >= 0.7);
  // Un trimestre que no se presentó no ha pagado nada que restar ahora.
  const iguales = previos.filter((m) => m.toca === !exento);
  const c01 = suma(emitidas, baseDe);
  const reales = suma(recibidas, gastoIrpf);
  // Gastos de difícil justificación (artículo 30 del Reglamento del IRPF).
  const dificil = perfil.simplificada
    ? Math.min(200000, Math.max(0, redondear((c01 - reales) * 0.05)))
    : 0;
  const c02 = reales + dificil;
  const c03 = c01 - c02;
  const c04 = Math.max(0, redondear(c03 * 0.2));
  const c05 = suma(iguales, (m) => Math.max(0, casilla(m, "07")));
  const c06 = suma(emitidas, (d) => d.retencion);
  const c07 = c04 - c05 - c06;
  const c12 = Math.max(0, c07);
  const anterior = perfil.rendimientoAnterior;
  const c13 =
    anterior === null
      ? 0
      : (MINORACION.find(([hasta]) => anterior <= hasta)?.[1] ?? 0);
  const c14 = c12 - c13;
  // Los negativos de otros trimestres del mismo año se restan cuando hay de dónde.
  const negativos = suma(
    iguales,
    (m) => Math.max(0, -casilla(m, "19")) - casilla(m, "15"),
  );
  const c15 = c14 > 0 ? Math.min(negativos, c14) : 0;
  const c17 = c14 - c15;

  if (!perfil.iae && perfil.retenciones === "auto")
    avisos.push(
      "Falta decir a qué te dedicas, en Ajustes. Hay profesionales que no presentan este modelo.",
    );
  if (anterior === null)
    avisos.push(
      "Si el año pasado ganaste menos de 12.000 €, dilo en Ajustes: pagarás menos en la casilla 13.",
    );
  const alta = perfil.alta;
  const faltan = [1, 2, 3, 4]
    .filter((n) => n < t.numero)
    .filter((n) => {
      const fin = `${t.anio}-${String(n * 3).padStart(2, "0")}-31`;
      if (alta && alta > fin) return false;
      return !delAnio.find((x) => x.trimestre.numero === n)?.facturas.length;
    });
  if (faltan.length)
    avisos.push(
      `Este modelo suma todo el año y no hay facturas del ${faltan.map((n) => `${n}T`).join(" ni del ")}. Si trabajaste entonces, añádelas.`,
    );
  if (delAnio.some((x) => x.facturas.some(porComprobar)))
    avisos.push("Hay facturas sin comprobar: todavía no cuentan.");

  const eur = (n: string, valor: number): Casilla => ({ n, valor });
  return {
    numero: "130",
    nombre: "IRPF a cuenta",
    toca: !exento,
    resultado: exento ? 0 : c17,
    veredicto: exento
      ? "Casi todos tus clientes ya te retienen: no se presenta"
      : c17 > 0
        ? "A pagar"
        : c17 < 0
          ? t.numero === 4
            ? "Sale negativo: no pagas nada"
            : "Sale negativo: se resta en el siguiente"
          : "Sale a cero, pero se presenta igual",
    avisos,
    bloques: [
      {
        titulo:
          t.numero === 1
            ? "De enero a marzo"
            : `Desde enero, acumulado hasta el ${codigo(t)}`,
        filas: [
          { texto: "Ingresos", casillas: [eur("01", c01)] },
          {
            texto: dificil
              ? `Gastos, con ${(dificil / 100).toLocaleString("es-ES", { minimumFractionDigits: 2, useGrouping: "always" })} € de difícil justificación`
              : "Gastos",
            casillas: [eur("02", c02)],
          },
          {
            texto: "Rendimiento neto",
            casillas: [eur("03", c03)],
            suma: true,
          },
          { texto: "El 20 %", casillas: [eur("04", c04)] },
          {
            texto: "Pagado en trimestres anteriores",
            casillas: [eur("05", c05)],
          },
          {
            texto: "Lo que te han retenido tus clientes",
            casillas: [eur("06", c06)],
          },
          {
            texto: "Pago de este trimestre",
            casillas: [eur("07", c07)],
            suma: true,
          },
        ],
      },
      {
        titulo: "Resultado",
        filas: [
          { texto: "Suma de pagos", casillas: [eur("12", c12)] },
          {
            texto: "Rebaja por ganar poco el año anterior",
            casillas: [eur("13", c13)],
          },
          { texto: "Diferencia", casillas: [eur("14", c14)] },
          {
            texto: "Negativos de trimestres anteriores",
            casillas: [eur("15", c15)],
          },
          { texto: "Total", casillas: [eur("17", c17)] },
          {
            texto: "Resultado",
            casillas: [eur("19", c17)],
            suma: true,
          },
        ],
      },
    ],
  };
}

/* ── Todos ──────────────────────────────────────────────────────────────── */

/**
 * Los modelos de cada trimestre, en orden: el IVA a favor y los pagos a cuenta
 * pasan de uno a otro. De los enviados se usa lo que se guardó al enviarlos.
 */
export function modelosDe(
  todos: DatosTrimestre[],
  perfil: Perfil,
): Map<number, Modelos> {
  const orden = todos.toSorted((a, b) => comparar(a.trimestre, b.trimestre));
  const salida = new Map<number, Modelos>();
  let pendiente = perfil.compensar;
  for (const x of orden) {
    const t = x.trimestre;
    const delAnio = orden.filter(
      (y) => y.trimestre.anio === t.anio && y.trimestre.numero <= t.numero,
    );
    const previos = delAnio
      .filter((y) => y !== x)
      .map((y) => salida.get(y.trimestre.id)!["130"]);
    const { m111, m115 } = retenciones(x.facturas);
    const m = x.guardados?.modelos ?? {
      "303": modelo303(t, x.facturas, pendiente, perfil),
      "130": modelo130(
        t,
        delAnio,
        orden
          .filter((y) => y.trimestre.anio === t.anio - 1)
          .flatMap((y) => y.facturas),
        previos,
        perfil,
      ),
      "111": m111,
      "115": m115,
    };
    salida.set(t.id, m);
    if (m["303"].toca)
      pendiente = x.guardados?.devolucion
        ? 0
        : casilla(m["303"], "87") + Math.max(0, -m["303"].resultado);
  }
  return salida;
}

/* ── Sumas y saldos ─────────────────────────────────────────────────────── */

export type FilaSaldo = { texto: string; trimestres: number[]; total: number };
export type Saldos = {
  ingresos: FilaSaldo[];
  gastos: FilaSaldo[];
  totalIngresos: FilaSaldo;
  totalGastos: FilaSaldo;
  diferencia: FilaSaldo;
  /** Lo que se ha gastado y no resta en el IRPF. */
  noCuenta: FilaSaldo;
};
/** Ingresos y gastos del año agrupados. `trimestres` son las facturas del 1T al 4T. */
export function saldosDe(trimestres: Factura[][]): Saldos {
  const fila = (texto: string, de: (f: Factura[]) => number): FilaSaldo => {
    const t = trimestres.map(de);
    return { texto, trimestres: t, total: suma(t, (x) => x) };
  };
  const conAlgo = (f: FilaSaldo) => f.trimestres.some(Boolean);
  const ventas = (
    texto: string,
    origen: Datos["origen"],
    conIva: boolean | null,
  ) =>
    fila(texto, (f) =>
      suma(
        datosDe(f, "emitida").filter((d) => d.origen === origen),
        (d) =>
          suma(d.lineas, (l) =>
            conIva === null || Boolean(l.cuota) === conIva ? (l.base ?? 0) : 0,
          ),
      ),
    );
  const ingresos = [
    ventas("Clientes de España, con IVA", "es", true),
    ventas("Clientes de España, sin IVA", "es", false),
    ventas("Clientes de la UE", "ue", null),
    ventas("Clientes de fuera de la UE", "fuera", null),
  ].filter(conAlgo);
  const gastos = (Object.keys(CATEGORIAS) as Categoria[])
    .map((c) =>
      fila(CATEGORIAS[c], (f) =>
        suma(
          datosDe(f, "recibida").filter((d) => categoriaDe(d) === c),
          gastoIrpf,
        ),
      ),
    )
    .filter(conAlgo);
  const totalIngresos = fila("Total ingresos", (f) =>
    suma(datosDe(f, "emitida"), baseDe),
  );
  const totalGastos = fila("Total gastos", (f) =>
    suma(datosDe(f, "recibida"), gastoIrpf),
  );
  return {
    ingresos,
    gastos,
    totalIngresos,
    totalGastos,
    diferencia: {
      texto: "Diferencia",
      trimestres: totalIngresos.trimestres.map(
        (v, i) => v - totalGastos.trimestres[i],
      ),
      total: totalIngresos.total - totalGastos.total,
    },
    noCuenta: fila("Gastado que no resta en el IRPF", (f) =>
      suma(
        datosDe(f, "recibida"),
        (d) => gastoIrpf({ ...d, renta: 100 }) - gastoIrpf(d),
      ),
    ),
  };
}
