import type { Factura } from "@/domain/factura";
import { totalCalculado } from "@/domain/factura";
import { CATEGORIAS } from "@/domain/gastos";
import {
  deducibleDe,
  filas,
  TIPO_INVERSION,
  totales,
  type Fila,
} from "@/domain/libro";
import {
  categoriaDe,
  type Modelos,
  type NumeroModelo,
  type Saldos,
} from "@/domain/modelos";
import {
  codigo,
  limites,
  fechaCorta,
  type Trimestre,
} from "@/domain/trimestre";
import type { Contacto } from "./db";
import { columna, crearXlsx, serie, type Celda, type Hoja } from "./xlsx";

export const MIME_XLSX =
  "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";
const eur = (centimos: number) => centimos / 100;
const pct = (centesimas: number): Celda => ({
  v: centesimas / 10000,
  s: centesimas % 100 ? "pct1" : "pct",
});

type Columna = {
  titulo: string;
  ancho: number;
  num?: boolean;
  /** Se suma en la fila de totales. */
  suma?: (f: Fila) => number;
  celda: (f: Fila, fila: number) => Celda;
};

/** Hoja de IVA repercutido o soportado y las referencias que usa el resumen. */
function libro(
  tipo: "emitida" | "recibida",
  facturas: Factura[],
  negocio: Contacto,
  trimestre: Trimestre,
  enlaces?: Map<string, string>,
) {
  const datos = filas(facturas, tipo);
  const recibida = tipo === "recibida";
  const nombre = recibida ? "IVA soportado" : "IVA repercutido";
  const hayInversion = datos.some((f) => f.inversion);
  const hayTrabajo = datos.some((f) => f.factura.emision?.trabajo);
  const hayRecargo = datos.some((f) => f.factura.datos.recargo);
  const importe = (
    titulo: string,
    ancho: number,
    valor: (f: Fila) => number,
    soloPrimera = false,
  ): Columna => ({
    titulo,
    ancho,
    num: true,
    suma: (f) => (soloPrimera && !f.primera ? 0 : valor(f)),
    celda: (f) =>
      soloPrimera && !f.primera
        ? { s: "euros" }
        : { v: eur(valor(f)), s: "euros" },
  });

  const letras: Record<string, string> = {};
  const cols: Columna[] = [
    {
      titulo: "Fecha",
      ancho: 12,
      celda: (f) => ({ v: serie(f.factura.datos.fecha), s: "fecha" }),
    },
    // Explica por qué hay una factura de enero en el cuarto trimestre.
    ...(hayTrabajo
      ? [
          {
            titulo: "Fecha operación",
            ancho: 16,
            celda: (f: Fila): Celda => ({
              v: serie(f.factura.emision?.trabajo ?? f.factura.datos.fecha),
              s: "fecha",
            }),
          },
        ]
      : []),
    {
      titulo: "Nº factura",
      ancho: 18,
      celda: (f) => ({ v: f.factura.datos.numero, s: "texto" }),
    },
    {
      titulo: recibida ? "Proveedor" : "Cliente",
      ancho: 34,
      celda: (f) => ({ v: f.factura.datos.nombre, s: "texto" }),
    },
    {
      titulo: "NIF",
      ancho: 14,
      celda: (f) => ({ v: f.factura.datos.nif, s: "texto" }),
    },
    importe("Base imponible", 17, (f) => f.base),
    { titulo: "% IVA", ancho: 9, num: true, celda: (f) => pct(f.tipo) },
    importe("Importe IVA", 15, (f) => f.cuota),
    ...(recibida
      ? [
          {
            titulo: "% deducible",
            ancho: 13,
            num: true,
            celda: (f: Fila) => pct(deducibleDe(f.factura.datos) * 100),
          },
          {
            ...importe("IVA deducible", 15, (f) => f.deducible),
            celda: (f: Fila, n: number): Celda => ({
              f: `ROUND(${letras["Importe IVA"]}${n}*${letras["% deducible"]}${n},2)`,
              v: eur(f.deducible),
              s: "euros",
            }),
          },
        ]
      : []),
    ...(hayInversion
      ? [
          {
            // El IVA español de los proveedores de otros países: se declara y se deduce a la vez.
            ...importe("IVA inversión", 15, (f) => f.inversion),
            celda: (f: Fila, n: number): Celda =>
              f.inversion
                ? {
                    f: `ROUND(${letras["Base imponible"]}${n}*${TIPO_INVERSION / 10000},2)`,
                    v: eur(f.inversion),
                    s: "euros",
                  }
                : { s: "euros" },
          },
          {
            ...importe("Inversión deducible", 19, (f) => f.inversionDeducible),
            celda: (f: Fila, n: number): Celda =>
              f.inversion
                ? {
                    f: `ROUND(${letras["IVA inversión"]}${n}*${letras["% deducible"]}${n},2)`,
                    v: eur(f.inversionDeducible),
                    s: "euros",
                  }
                : { s: "euros" },
          },
        ]
      : []),
    ...(hayRecargo
      ? [importe("Recargo equiv.", 15, (f) => f.factura.datos.recargo, true)]
      : []),
    importe("Retención IRPF", 15, (f) => f.factura.datos.retencion, true),
    importe(
      "Total factura",
      16,
      (f) => f.factura.datos.total ?? totalCalculado(f.factura.datos),
      true,
    ),
    ...(recibida
      ? [
          {
            titulo: "Clase de gasto",
            ancho: 32,
            celda: (f: Fila): Celda => ({
              v: CATEGORIAS[categoriaDe(f.factura.datos)],
              s: "texto",
            }),
          },
        ]
      : []),
    ...(enlaces
      ? [
          {
            titulo: "  Factura",
            ancho: 44,
            celda: (f: Fila): Celda => {
              const destino = f.primera && enlaces.get(f.factura.id);
              return destino
                ? { v: destino.split("/").at(-1), enlace: destino, s: "enlace" }
                : { s: "texto" };
            },
          },
        ]
      : []),
  ];
  cols.forEach((c, i) => (letras[c.titulo] = columna(i)));

  const CABECERA = 4;
  const primera = CABECERA + 1;
  // Sin facturas se deja una fila en blanco para que las sumas tengan rango.
  const ultima = primera + Math.max(datos.length, 1) - 1;
  const filaTotal = ultima + 1;
  const hoja: Hoja = {
    nombre,
    anchos: cols.map((c) => c.ancho),
    fijas: CABECERA,
    filtro: `A${CABECERA}:${columna(cols.length - 1)}${ultima}`,
    apaisada: true,
    filas: [
      [{ v: nombre, s: "titulo" }],
      [
        {
          v: `${negocio.nombre}${negocio.nif ? `, NIF ${negocio.nif}` : ""}. ${trimestre.nombre}`,
          s: "nota",
        },
      ],
      [],
      cols.map((c) => ({ v: c.titulo, s: c.num ? "cabeceraNum" : "cabecera" })),
      ...(datos.length
        ? datos.map((f, i) => cols.map((c) => c.celda(f, primera + i)))
        : [cols.map((): Celda => ({ s: "texto" }))]),
      cols.map((c, i): Celda => {
        if (i === 0) return { v: "Total", s: "total" };
        if (!c.suma) return { s: "total" };
        const L = columna(i);
        return {
          f: `SUM(${L}${primera}:${L}${ultima})`,
          v: eur(datos.reduce((s, f) => s + c.suma!(f), 0)),
          s: "totalEuros",
        };
      }),
    ],
  };
  const rango = (titulo: string) =>
    `'${nombre}'!$${letras[titulo]}$${primera}:$${letras[titulo]}$${ultima}`;
  const total = (titulo: string) => `'${nombre}'!${letras[titulo]}${filaTotal}`;
  return { hoja, rango, total };
}

/**
 * Excel del trimestre: resumen, IVA repercutido e IVA soportado.
 * `enlaces` relaciona cada factura con su archivo dentro de la carpeta.
 */
export function crearExcel(
  trimestre: Trimestre,
  negocio: Contacto,
  facturas: Factura[],
  enlaces?: Map<string, string>,
) {
  const rep = libro("emitida", facturas, negocio, trimestre, enlaces);
  const sop = libro("recibida", facturas, negocio, trimestre, enlaces);
  const t = totales(facturas);
  const { desde, hasta } = limites(trimestre);

  const filasResumen: Celda[][] = [
    [{ v: trimestre.nombre, s: "titulo" }],
    [
      {
        v: `${negocio.nombre}${negocio.nif ? `, NIF ${negocio.nif}` : ""}. Del ${fechaCorta(desde)} al ${fechaCorta(hasta)}`,
        s: "nota",
      },
    ],
    [],
    [
      { v: "IVA repercutido (facturas emitidas)", s: "texto" },
      {
        f:
          rep.total("Importe IVA") +
          (t.recargo ? `+${rep.total("Recargo equiv.")}` : "") +
          (t.inversion ? `+${sop.total("IVA inversión")}` : ""),
        v: eur(t.repercutido),
        s: "euros",
      },
    ],
    [
      { v: "IVA soportado deducible (facturas recibidas)", s: "texto" },
      {
        f:
          sop.total("IVA deducible") +
          (t.inversion ? `+${sop.total("Inversión deducible")}` : ""),
        v: eur(t.soportado),
        s: "euros",
      },
    ],
    [
      { v: "Diferencia: repercutido − soportado", s: "resultado" },
      { f: "B4-B5", v: eur(t.resultado), s: "resultadoEuros" },
    ],
    [],
    [
      { v: "Desglose por tipo de IVA", s: "cabecera" },
      ...[
        "Base repercutida",
        "IVA repercutido",
        "Base soportada",
        "IVA soportado",
      ].map((v): Celda => ({ v, s: "cabeceraNum" })),
    ],
  ];
  const inicio = filasResumen.length + 1;
  for (const p of t.porTipo) {
    const n = filasResumen.length + 1;
    const suma = (l: typeof rep, titulo: string, v: number): Celda => ({
      f: `SUMIF(${l.rango("% IVA")},$A${n},${l.rango(titulo)})`,
      v: eur(v),
      s: "euros",
    });
    filasResumen.push([
      { ...pct(p.tipo), s: p.tipo % 100 ? "pct1Izq" : "pctIzq" },
      suma(rep, "Base imponible", p.baseRepercutida),
      suma(rep, "Importe IVA", p.repercutido),
      suma(sop, "Base imponible", p.baseSoportada),
      suma(sop, "IVA deducible", p.soportado),
    ]);
  }
  if (t.recargo)
    filasResumen.push([
      { v: "Recargo de equivalencia", s: "texto" },
      { s: "euros" },
      { f: rep.total("Recargo equiv."), v: eur(t.recargo), s: "euros" },
      { s: "euros" },
      { s: "euros" },
    ]);
  if (t.inversion)
    filasResumen.push([
      { v: "Proveedores de otros países (inversión)", s: "texto" },
      { s: "euros" },
      { f: sop.total("IVA inversión"), v: eur(t.inversion), s: "euros" },
      { s: "euros" },
      {
        f: sop.total("Inversión deducible"),
        v: eur(t.inversionDeducible),
        s: "euros",
      },
    ]);
  const fin = filasResumen.length;
  if (fin >= inicio)
    filasResumen.push([
      { v: "Total", s: "total" },
      ...(
        [
          ["B", t.baseRepercutida],
          ["C", t.repercutido],
          ["D", t.baseSoportada],
          ["E", t.soportado],
        ] as const
      ).map(([L, v]): Celda => ({
        f: `SUM(${L}${inicio}:${L}${fin})`,
        v: eur(v),
        s: "totalEuros",
      })),
    ]);
  filasResumen.push(
    [],
    [
      {
        v: "Registro preparado con ANAX Facturas. Compruébalo antes de presentar el modelo 303.",
        s: "nota",
      },
    ],
  );
  return crearXlsx([
    {
      nombre: "Resumen",
      anchos: [48, 19, 19, 19, 19],
      filas: filasResumen,
    },
    rep.hoja,
    sop.hoja,
  ]);
}

/**
 * Excel del año para los impuestos: sumas y saldos con sus fórmulas y una hoja
 * por modelo, con una columna por trimestre.
 */
export function crearExcelAnual(
  anio: number,
  negocio: Contacto,
  s: Saldos,
  modelos: { trimestre: Trimestre; modelos: Modelos }[],
) {
  const encabezado = (titulo: string): Celda[][] => [
    [{ v: titulo, s: "titulo" }],
    [{ v: `${negocio.nombre}, NIF ${negocio.nif}. Año ${anio}`, s: "nota" }],
    [],
  ];
  const f: Celda[][] = encabezado("Sumas y saldos");
  const cabecera = (texto: string) =>
    f.push([
      { v: texto, s: "cabecera" },
      ...["1T", "2T", "3T", "4T", "Acumulado"].map((v): Celda => ({
        v,
        s: "cabeceraNum",
      })),
    ]);
  const L = ["B", "C", "D", "E", "F"];
  const grupo = (
    titulo: string,
    filas: Saldos["ingresos"],
    total: Saldos["totalIngresos"],
  ) => {
    cabecera(titulo);
    const desde = f.length + 1;
    for (const x of filas.length
      ? filas
      : [{ texto: "Nada todavía", trimestres: [0, 0, 0, 0], total: 0 }]) {
      const n = f.length + 1;
      f.push([
        { v: x.texto, s: "texto" },
        ...x.trimestres.map((v): Celda => ({ v: eur(v), s: "euros" })),
        { f: `SUM(B${n}:E${n})`, v: eur(x.total), s: "euros" },
      ]);
    }
    const hasta = f.length;
    f.push([
      { v: total.texto, s: "total" },
      ...[...total.trimestres, total.total].map((v, i): Celda => ({
        f: `SUM(${L[i]}${desde}:${L[i]}${hasta})`,
        v: eur(v),
        s: "totalEuros",
      })),
    ]);
    f.push([]);
    return hasta + 1;
  };
  const i = grupo("Ingresos, sin IVA", s.ingresos, s.totalIngresos);
  const g = grupo("Gastos que cuentan en el IRPF", s.gastos, s.totalGastos);
  f.push(
    [
      { v: "Diferencia: ingresos − gastos", s: "resultado" },
      ...[...s.diferencia.trimestres, s.diferencia.total].map(
        (v, k): Celda => ({
          f: `${L[k]}${i}-${L[k]}${g}`,
          v: eur(v),
          s: "resultadoEuros",
        }),
      ),
    ],
    [],
    [
      { v: s.noCuenta.texto, s: "texto" },
      ...[...s.noCuenta.trimestres, s.noCuenta.total].map((v): Celda => ({
        v: eur(v),
        s: "euros",
      })),
    ],
    [],
    [
      {
        v: "Los gastos incluyen el IVA que no se puede deducir. Preparado con ANAX Facturas: compruébalo antes de presentar nada.",
        s: "nota",
      },
    ],
  );

  const orden = modelos.toSorted(
    (a, b) => a.trimestre.numero - b.trimestre.numero,
  );
  const hoja = (numero: NumeroModelo): Hoja => {
    const filas: Celda[][] = [
      ...encabezado(`Modelo ${numero}: ${orden[0].modelos[numero].nombre}`),
      [
        { v: "Casilla", s: "cabecera" },
        { v: "Qué es", s: "cabecera" },
        ...orden.map((m): Celda => ({
          v: codigo(m.trimestre),
          s: "cabeceraNum",
        })),
      ],
    ];
    const ejemplo = orden[0].modelos[numero];
    ejemplo.bloques.forEach((b, bi) =>
      b.filas.forEach((x, fi) =>
        x.casillas.forEach((c, ci) => {
          if (c.unidad === "tipo") return;
          const euros = !c.unidad;
          filas.push([
            { v: c.n, s: x.suma ? "total" : "texto" },
            {
              v: `${b.titulo}: ${x.texto.toLowerCase()}${
                x.casillas.length > 1 ? (ci ? ", IVA" : ", base") : ""
              }`,
              s: x.suma ? "total" : "texto",
            },
            ...orden.map((m): Celda => {
              const v =
                m.modelos[numero].bloques[bi]?.filas[fi]?.casillas[ci]?.valor ??
                0;
              return {
                v: euros ? eur(v) : v,
                s: x.suma ? "totalEuros" : euros ? "euros" : "texto",
              };
            }),
          ]);
        }),
      ),
    );
    filas.push(
      [],
      [
        { v: "", s: "nota" },
        { v: "¿Se presenta?", s: "nota" },
        ...orden.map((m): Celda => ({
          v: m.modelos[numero].toca ? "Sí" : "No",
          s: "nota",
        })),
      ],
    );
    return {
      nombre: `Modelo ${numero}`,
      anchos: [10, 62, ...orden.map(() => 16)],
      filas,
      fijas: 4,
      apaisada: true,
    };
  };
  return crearXlsx([
    {
      nombre: "Sumas y saldos",
      anchos: [46, 16, 16, 16, 16, 18],
      filas: f,
      apaisada: true,
    },
    ...(orden.length ? (["303", "130", "111", "115"] as const).map(hoja) : []),
  ]);
}
