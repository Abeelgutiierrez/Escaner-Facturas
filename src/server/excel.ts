import type { Factura } from "@/domain/factura";
import { totalCalculado } from "@/domain/factura";
import { filas, totales, type Fila } from "@/domain/libro";
import { limites, fechaCorta, type Trimestre } from "@/domain/trimestre";
import type { Negocio } from "./db";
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
  negocio: Negocio,
  trimestre: Trimestre,
  enlaces?: Map<string, string>,
) {
  const datos = filas(facturas, tipo);
  const recibida = tipo === "recibida";
  const nombre = recibida ? "IVA soportado" : "IVA repercutido";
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
            celda: (f: Fila) => pct(f.factura.datos.deducible * 100),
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
    ...(enlaces
      ? [
          {
            titulo: "Factura",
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
  negocio: Negocio,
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
          (t.recargo ? `+${rep.total("Recargo equiv.")}` : ""),
        v: eur(t.repercutido),
        s: "euros",
      },
    ],
    [
      { v: "IVA soportado deducible (facturas recibidas)", s: "texto" },
      { f: sop.total("IVA deducible"), v: eur(t.soportado), s: "euros" },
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
      { ...pct(p.tipo), s: p.tipo % 100 ? "pct1" : "pct" },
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
      ).map(
        ([L, v]): Celda => ({
          f: `SUM(${L}${inicio}:${L}${fin})`,
          v: eur(v),
          s: "totalEuros",
        }),
      ),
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
