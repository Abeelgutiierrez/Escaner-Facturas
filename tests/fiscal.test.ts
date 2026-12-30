import { describe, expect, test } from "vitest";
import {
  exencionDe,
  PERFIL_VACIO,
  rasgos,
  type Perfil,
} from "@/domain/actividad";
import {
  cuentaDe,
  faltaEn,
  mencionesDe,
  numeracion,
  numeroDe,
  type Pedido,
} from "@/domain/emision";
import { datosVacios, type Datos, type Factura } from "@/domain/factura";
import {
  claseDe,
  clasificar,
  dudaDe,
  origenDe,
  repartoPropuesto,
} from "@/domain/gastos";
import { gastoIrpf, ivaDe, totales } from "@/domain/libro";
import {
  casilla,
  modelosDe,
  saldosDe,
  type DatosTrimestre,
} from "@/domain/modelos";
import {
  destinoDe,
  enCurso,
  finDePlazo,
  type NumeroTrimestre,
  type Trimestre,
} from "@/domain/trimestre";

const T = (anio: number, numero: number, mas: Partial<Trimestre> = {}) => ({
  id: anio * 10 + numero,
  nombre: "",
  anio,
  numero: numero as NumeroTrimestre,
  estado: "abierto" as const,
  creado: "",
  cerrado: null,
  carpeta: null,
  enviado: null,
  ...mas,
});
let n = 0;
/** Factura con una línea. Importes en euros, para poder leer las cuentas. */
const f = (
  tipo: "emitida" | "recibida",
  base: number,
  iva = 21,
  mas: Partial<Datos> = {},
): Factura => {
  const cuota = Math.round(base * iva);
  const retencion = mas.retencion ?? 0;
  return {
    id: String(++n),
    trimestreId: 1,
    estado: "importada",
    lectura: null,
    error: null,
    archivo: null,
    archivoNombre: null,
    mime: null,
    creada: "",
    importada: "",
    emision: null,
    datos: {
      ...datosVacios(tipo),
      nombre: "Uno",
      nif: "B12345674",
      numero: String(n),
      fecha: "2026-02-01",
      lineas: [{ base: base * 100, tipo: iva * 100, cuota }],
      total: base * 100 + cuota - retencion,
      ...mas,
    },
  };
};
const perfil = (mas: Partial<Perfil>): Perfil => ({ ...PERFIL_VACIO, ...mas });
const con = (
  trimestre: Trimestre,
  facturas: Factura[],
  guardados: DatosTrimestre["guardados"] = null,
): DatosTrimestre => ({ trimestre, facturas, guardados });

describe("a qué trimestre va cada factura", () => {
  const todos = [
    T(2026, 1, { enviado: "x", estado: "cerrado" }),
    T(2026, 2, { estado: "cerrado" }),
    T(2026, 3),
    T(2026, 4),
  ];
  const ir = (tipo: Datos["tipo"], fecha: string) => {
    const d = destinoDe({ tipo, fecha }, todos[2], todos);
    return [d.periodo.anio, d.periodo.numero, d.trimestre?.id ?? null];
  };
  test("un gasto atrasado entra en el que se está haciendo", () => {
    expect(ir("recibida", "2026-02-10")).toEqual([2026, 3, 20263]);
    expect(ir("recibida", "2025-12-30")).toEqual([2026, 3, 20263]);
  });
  test("un gasto posterior va al suyo", () =>
    expect(ir("recibida", "2026-11-10")).toEqual([2026, 4, 20264]));
  test("una emitida va siempre al de su fecha, aunque no exista", () => {
    expect(ir("emitida", "2026-11-10")).toEqual([2026, 4, 20264]);
    expect(ir("emitida", "2027-01-02")).toEqual([2027, 1, null]);
  });
  test("si el suyo está enviado o finalizado, se bloquea", () => {
    const b = (fecha: string) =>
      destinoDe({ tipo: "emitida", fecha }, todos[2], todos).bloqueo;
    expect(b("2026-02-10")).toMatch(/rectificativa/);
    expect(b("2026-05-10")).toMatch(/Reábrelo/);
    expect(b("2026-08-10")).toBeNull();
  });
  test("el que se está haciendo depende del plazo", () => {
    const abiertos = [1, 2, 3, 4].map((x) => T(2026, x));
    expect(enCurso(abiertos, "2026-04-20")?.numero).toBe(1);
    expect(enCurso(abiertos, "2026-04-21")?.numero).toBe(2);
    expect(enCurso(abiertos, "2027-01-30")?.numero).toBe(4);
    expect(enCurso([T(2027, 1), T(2027, 2)], "2026-12-30")?.numero).toBe(1);
    expect(enCurso([], "2026-12-30")).toBeUndefined();
    expect(finDePlazo({ anio: 2026, numero: 4 })).toBe("2027-01-30");
  });
});

describe("gastos dudosos", () => {
  const profe = perfil({ iae: "2-826", actividad: "Profesora de inglés" });
  const estilista = perfil({ iae: "1-972.1", actividad: "Estilista" });
  const comercial = perfil({ iae: "2-511" });
  test("reconoce la clase de gasto", () => {
    for (const [nombre, clase] of [
      ["ZARA ESPAÑA SA", "ropa"],
      ["Estación de Servicio El Cruce SL", "combustible"],
      ["Repsol Comercial", "combustible"],
      ["Taverna del Raval SL", "comidas"],
      ["Coworking La Nau SL", "alquiler"],
      ["Vodafone España SAU", "suministros"],
      ["Barcelona Consulting SL", null],
    ])
      expect(clasificar(nombre!)).toBe(clase);
    expect(clasificar("Pérez SL", "Gasóleo A 40 litros")).toBe("combustible");
  });
  test("recuerda la clase que se eligió para cada proveedor", () => {
    const antes = [
      { nombre: "Nordés SL", nif: "B12345674", categoria: "ropa" },
      { nombre: "Repsol", nif: "", categoria: "regalos" },
    ] as const;
    const clase = (nombre: string, nif = "") =>
      claseDe(nombre, nif, [...antes]);
    expect(clase("Otro nombre", "ES-B12345674")).toBe("ropa");
    expect(clase("NORDES SL")).toBe("ropa");
    // Mismo nombre y otro NIF: es otra empresa.
    expect(clase("Nordés SL", "B76543214")).toBeNull();
    // Lo que dijo la persona manda sobre el nombre.
    expect(clase("Repsol", "A28559573")).toBe("regalos");
    expect(clase("Cepsa")).toBe("combustible");
    expect(clase("")).toBeNull();
  });
  test("la ropa: a una profesora se le avisa; a una estilista, no", () => {
    expect(dudaDe("ropa", 5000, profe)?.opciones[0]).toMatchObject({
      iva: 0,
      renta: 0,
    });
    expect(dudaDe("ropa", 5000, estilista)).toBeNull();
  });
  test("el coche: mitad de IVA y nada en IRPF, salvo agentes comerciales", () => {
    expect(repartoPropuesto("combustible", 5000, profe)).toEqual({
      iva: 50,
      renta: 0,
    });
    expect(repartoPropuesto("combustible", 5000, comercial)).toEqual({
      iva: 100,
      renta: 100,
    });
  });
  test("con actividad exenta no se deduce IVA de nada", () =>
    expect(
      repartoPropuesto("programas", 5000, { ...profe, exenta: true }),
    ).toEqual({ iva: 0, renta: 100 }));
  test("suministros de casa: el 30 % de los metros", () =>
    expect(
      repartoPropuesto("suministros", 5000, perfil({ casa: 20 })).renta,
    ).toBe(6));
  test("equipos: solo se pregunta por encima de 300 €", () => {
    expect(dudaDe("equipos", 30000, profe)).toBeNull();
    expect(dudaDe("equipos", 30001, profe)?.opciones[0].renta).toBe(26);
  });
  test("exenciones según el epígrafe", () => {
    expect(exencionDe("2-826")?.motivo).toMatch(/planes de estudio/);
    expect(exencionDe("1-933.1")).toBeNull();
    expect(exencionDe("2-763")).toBeNull();
    expect(rasgos(perfil({})).ropa).toBe(false);
  });
  test("de qué país es", () => {
    expect(origenDe("B12345674", "Google Spain SL")).toBe("es");
    expect(origenDe("IE6388047V", "Google Ireland")).toBe("ue");
    expect(origenDe("", "Adobe Systems Software Ireland Ltd")).toBe("ue");
    expect(origenDe("", "Notion Labs, Inc.")).toBe("fuera");
    expect(origenDe("", "Bar Manolo")).toBe("es");
  });
});

describe("facturas de otros países", () => {
  const ue = f("recibida", 100, 0, { origen: "ue", nif: "IE6388047V" });
  const conIva = f("recibida", 100, 19, { origen: "ue", nif: "DE900000018" });
  test("sin IVA: se declara y se deduce a la vez, y no cambia el resultado", () => {
    const t = totales([ue]);
    expect(t).toMatchObject({
      inversion: 2100,
      inversionDeducible: 2100,
      resultado: 0,
    });
    expect(ivaDe(ue)).toBe(0);
    expect(gastoIrpf(ue.datos)).toBe(10000);
  });
  test("si solo se deduce la mitad, la otra se paga y es gasto", () => {
    const m = { ...ue, datos: { ...ue.datos, deducible: 50 } };
    expect(totales([m]).resultado).toBe(1050);
    expect(ivaDe(m)).toBe(-1050);
    expect(gastoIrpf(m.datos)).toBe(11050);
  });
  test("con IVA de otro país: no se deduce y suma como gasto", () => {
    expect(ivaDe(conIva)).toBe(0);
    expect(gastoIrpf(conIva.datos)).toBe(11900);
  });
});

describe("modelo 303", () => {
  test("casillas de un trimestre completo", () => {
    const m = modelosDe(
      [
        con(T(2026, 1), [
          f("emitida", 1000),
          f("emitida", 200, 10),
          f("emitida", -100),
          f("emitida", 500, 0, { origen: "ue" }),
          f("recibida", 300),
          f("recibida", 100, 21, { deducible: 50 }),
          f("recibida", 4000, 21, { categoria: "equipos" }),
          f("recibida", 50, 0, { origen: "ue" }),
          f("recibida", 80, 0, { origen: "fuera" }),
        ]),
      ],
      PERFIL_VACIO,
    ).get(20261)!["303"];
    const c = (x: string) => casilla(m, x);
    expect([c("07"), c("09")]).toEqual([100000, 21000]);
    expect([c("04"), c("06")]).toEqual([20000, 2000]);
    expect([c("14"), c("15")]).toEqual([-10000, -2100]);
    expect([c("10"), c("11")]).toEqual([5000, 1050]);
    expect([c("12"), c("13")]).toEqual([8000, 1680]);
    expect(c("27")).toBe(21000 + 2000 - 2100 + 1050 + 1680);
    expect([c("28"), c("29")]).toEqual([
      30000 + 5000 + 8000,
      6300 + 1050 + 1680,
    ]);
    expect([c("30"), c("31")]).toEqual([400000, 84000]);
    expect([c("36"), c("37")]).toEqual([5000, 1050]);
    expect(c("59")).toBe(50000);
    expect(c("71")).toBe(c("27") - c("45"));
    expect(m.avisos.join()).toMatch(/349/);
  });
  test("lo que sale a favor se resta en el siguiente", () => {
    const m = modelosDe(
      [
        con(T(2026, 1), [f("recibida", 1000)]),
        con(T(2026, 2), [f("emitida", 600)]),
        con(T(2026, 3), [f("emitida", 1000)]),
      ],
      PERFIL_VACIO,
    );
    expect(m.get(20261)!["303"].resultado).toBe(-21000);
    expect(casilla(m.get(20262)!["303"], "78")).toBe(12600);
    expect(casilla(m.get(20262)!["303"], "87")).toBe(8400);
    expect(m.get(20262)!["303"].resultado).toBe(0);
    expect(m.get(20263)!["303"].resultado).toBe(21000 - 8400);
  });
  test("si en el cuarto se pide la devolución, no pasa al año siguiente", () => {
    const t4 = con(T(2026, 4), [f("recibida", 1000)]);
    const modelos = modelosDe([t4], PERFIL_VACIO).get(20264)!;
    const sig = (devolucion: boolean) =>
      modelosDe(
        [
          { ...t4, guardados: { modelos, devolucion } },
          con(T(2027, 1), [f("emitida", 1000)]),
        ],
        PERFIL_VACIO,
      ).get(20271)!["303"].resultado;
    expect(sig(false)).toBe(0);
    expect(sig(true)).toBe(21000);
  });
});

describe("modelo 130", () => {
  const autonomo = perfil({
    iae: "1-843.9",
    rendimientoAnterior: 5000000,
    alta: "2026-01-01",
  });
  test("acumula desde enero y resta lo ya pagado", () => {
    const m = modelosDe(
      [
        con(T(2026, 1), [f("emitida", 5000), f("recibida", 1000)]),
        con(T(2026, 2), [
          f("emitida", 3000, 21, { retencion: 45000 }),
          f("recibida", 500, 21, { deducible: 50 }),
        ]),
      ],
      autonomo,
    );
    const a = m.get(20261)!["130"];
    // 5.000 − 1.000 = 4.000; 5 % = 200; 20 % de 3.800 = 760.
    expect(casilla(a, "02")).toBe(120000);
    expect(a.resultado).toBe(76000);
    const b = m.get(20262)!["130"];
    // Gastos: 1.000 + 500 + 52,50 de IVA que no se deduce.
    expect(casilla(b, "01")).toBe(800000);
    expect(casilla(b, "02")).toBe(
      155250 + Math.round((800000 - 155250) * 0.05),
    );
    expect(casilla(b, "05")).toBe(76000);
    expect(casilla(b, "06")).toBe(45000);
    expect(b.resultado).toBe(casilla(b, "04") - 76000 - 45000);
  });
  test("el 5 % tiene un tope de 2.000 €", () =>
    expect(
      casilla(
        modelosDe([con(T(2026, 1), [f("emitida", 60000)])], autonomo).get(
          20261,
        )!["130"],
        "02",
      ),
    ).toBe(200000));
  test("un negativo se resta del siguiente positivo del año", () => {
    const m = modelosDe(
      [
        con(T(2026, 1), [f("emitida", 100)]),
        con(T(2026, 2), [f("emitida", 5000)]),
      ],
      perfil({ ...autonomo, rendimientoAnterior: 0 }),
    );
    // 20 % de 95 € = 19 € − 100 € de rebaja.
    expect(m.get(20261)!["130"].resultado).toBe(-8100);
    const b = m.get(20262)!["130"];
    expect(casilla(b, "15")).toBe(8100);
  });
  test("no se presenta si casi todo lleva retención, y solo si es profesional", () => {
    const facturas = [
      f("emitida", 800, 21, { retencion: 12000 }),
      f("emitida", 200),
    ];
    const toca = (iae: string) =>
      modelosDe([con(T(2026, 1), facturas)], perfil({ iae })).get(20261)!["130"]
        .toca;
    expect(toca("2-763")).toBe(false);
    expect(toca("1-843.9")).toBe(true);
  });
  test("avisa si faltan trimestres del año", () =>
    expect(
      modelosDe([con(T(2026, 2), [f("emitida", 100)])], autonomo)
        .get(20262)!
        ["130"].avisos.join(),
    ).toMatch(/1T/));
});

test("111 y 115: profesionales por un lado y alquiler por otro", () => {
  const m = modelosDe(
    [
      con(T(2026, 1), [
        f("recibida", 1000, 21, { retencion: 15000, nif: "A" }),
        f("recibida", 200, 21, { retencion: 3000, nif: "A" }),
        f("recibida", 500, 21, {
          retencion: 9500,
          nif: "B",
          categoria: "alquiler",
        }),
      ]),
    ],
    PERFIL_VACIO,
  ).get(20261)!;
  expect(["07", "08", "09"].map((c) => casilla(m["111"], c))).toEqual([
    1, 120000, 18000,
  ]);
  expect(["01", "02", "03"].map((c) => casilla(m["115"], c))).toEqual([
    1, 50000, 9500,
  ]);
});

test("sumas y saldos: por clases, por trimestre y acumulado", () => {
  const s = saldosDe([
    [f("emitida", 1000), f("recibida", 100, 21, { categoria: "ropa" })],
    [f("emitida", 500), f("recibida", 40, 21, { categoria: "ropa", renta: 0 })],
    [],
    [],
  ]);
  expect(s.totalIngresos).toMatchObject({
    trimestres: [100000, 50000, 0, 0],
    total: 150000,
  });
  expect(s.gastos).toHaveLength(1);
  expect(s.diferencia.total).toBe(140000);
  expect(s.noCuenta.total).toBe(4000);
});

describe("facturar", () => {
  const pedido: Pedido = {
    cliente: {
      nombre: "Cliente SL",
      nif: "B12345674",
      domicilio: "Calle Uno 1, Madrid",
      origen: "es",
    },
    fecha: "2026-05-10",
    conceptos: [
      { texto: "Horas", cantidad: 1050, precio: 3333, tipo: 2100 },
      { texto: "Libro", cantidad: 100, precio: 1000, tipo: 400 },
    ],
    retencion: 1500,
  };
  test("cuentas", () =>
    expect(cuentaDe(pedido)).toEqual({
      lineas: [
        { base: 34997, tipo: 2100, cuota: 7349 },
        { base: 1000, tipo: 400, cuota: 40 },
      ],
      base: 35997,
      iva: 7389,
      retencion: 5400,
      total: 37986,
    }));
  test("lo que falta", () => {
    const falta = (p: Partial<Pedido>, desde: string | null = null) =>
      faltaEn({ ...pedido, ...p }, { hoy: "2026-05-31", desde }).map(
        (e) => e.campo,
      );
    expect(falta({})).toEqual([]);
    expect(falta({ fecha: "2026-06-01" })).toEqual(["fecha"]);
    expect(falta({}, "2026-05-11")).toEqual(["fecha"]);
    expect(falta({}, "2026-05-10")).toEqual([]);
    expect(falta({ cliente: { ...pedido.cliente, domicilio: "" } })).toEqual([
      "cliente",
    ]);
    expect(falta({ rectifica: "x" })).toEqual(["motivo"]);
  });
  test("menciones sin IVA", () => {
    const m = (origen: "es" | "ue" | "fuera") =>
      mencionesDe(
        {
          ...pedido,
          cliente: { ...pedido.cliente, origen },
          conceptos: [{ ...pedido.conceptos[0], tipo: 0 }],
        },
        null,
      )[0];
    expect(m("ue")).toMatch(/Inversión del sujeto pasivo/);
    expect(m("fuera")).toMatch(/no sujeto/);
    expect(m("es")).toMatch(/exenta/);
  });
  test.each([
    [[], 2026, "2026-001"],
    [[["2026-032", "2026-12-14"]], 2026, "2026-033"],
    [[["2026-032", "2026-12-14"]], 2027, "2027-001"],
    [[["F26/0099", "2026-12-14"]], 2027, "F27/0001"],
    [[["A-99", "2026-12-14"]], 2027, "A-100"],
    [
      [
        ["2026-9", "2026-03-01"],
        ["2026-10", "2026-03-01"],
      ],
      2026,
      "2026-11",
    ],
  ])("numeración tras %j en %i: %s", (previas, anio, esperado) =>
    expect(
      numeroDe(
        numeracion(
          previas.map(([numero, fecha]) => ({ numero, fecha })),
          anio,
        ),
      ),
    ).toBe(esperado),
  );
});
