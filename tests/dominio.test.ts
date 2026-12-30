import { describe, expect, test } from "vitest";
import {
  cuotaDe,
  euros,
  leerDecimal,
  porcentaje,
  redondear,
} from "@/domain/dinero";
import {
  cambiarTipo,
  CAMPOS_NUEVOS,
  comprobar,
  datosVacios,
  type Datos,
  type Factura,
} from "@/domain/factura";
import { filas, totales, ivaDe, ordenadas } from "@/domain/libro";
import { nifValido, normalizarNif } from "@/domain/nif";
import {
  contiene,
  limites,
  nombrePropuesto,
  cuenta303,
  plazo303,
  siguiente,
  trimestreDe,
} from "@/domain/trimestre";

describe("dinero", () => {
  test.each([
    ["1.234,56", 123456],
    ["1234.56", 123456],
    ["1,234.56", 123456],
    ["1.234", 123400],
    ["12.5", 1250],
    ["-20", -2000],
    ["−20,5", -2050],
    ["1 234,50 €", 123450],
    ["21 %", 2100],
    ["0,07", 7],
    ["0.125", 13],
    ["", null],
    ["abc", null],
    ["1,2,3", null],
    ["--1", null],
  ])("lee «%s»", (texto, esperado) =>
    expect(leerDecimal(texto)).toBe(esperado),
  );
  test("redondea como Excel, también en negativo", () => {
    expect(redondear(2.5)).toBe(3);
    expect(redondear(-2.5)).toBe(-3);
    expect(redondear(1.005 * 100)).toBe(101);
    expect(Object.is(redondear(-0.1), 0)).toBe(true);
    expect(cuotaDe(10050, 2100)).toBe(2111);
  });
  test("escribe importes en español", () => {
    expect(euros(123456)).toBe("1.234,56 €");
    expect(euros(-5)).toBe("−0,05 €");
    expect(porcentaje(750)).toBe("7,5 %");
  });
});

describe("NIF", () => {
  test.each([
    "12345678Z",
    "12.345.678-z",
    "X1234567L",
    "ESB12345674",
    "A58818501",
    "B65432106",
    "J61234563",
    "B87654323",
  ])("acepta %s", (n) => expect(nifValido(n)).toBe(true));
  test.each(["12345678A", "B12345675", "", "HOLA", "1234567Z", "X1234567A"])(
    "rechaza %s",
    (n) => expect(nifValido(n)).toBe(false),
  );
  test("normaliza", () =>
    expect(normalizarNif(" ES-b12345674 ")).toBe("B12345674"));
});

describe("trimestre", () => {
  test("límites y siguiente", () => {
    expect(limites({ anio: 2028, numero: 1 })).toEqual({
      desde: "2028-01-01",
      hasta: "2028-03-31",
    });
    expect(limites({ anio: 2026, numero: 4 }).hasta).toBe("2026-12-31");
    expect(siguiente({ anio: 2026, numero: 4 })).toEqual({
      anio: 2027,
      numero: 1,
    });
    expect(contiene({ anio: 2026, numero: 2 }, "2026-06-30")).toBe(true);
    expect(contiene({ anio: 2026, numero: 2 }, "2026-07-01")).toBe(false);
    expect(nombrePropuesto({ anio: 2026, numero: 1 })).toBe(
      "Primer trimestre 2026",
    );
    expect(plazo303({ anio: 2026, numero: 4 })).toContain("enero de 2027");
  });
  test.each([
    ["2026-12-23", "El plazo se abre en 9 días"],
    ["2026-12-31", "El plazo se abre en 1 día"],
    ["2027-01-01", "Quedan 29 días de plazo"],
    ["2027-01-30", "Hoy termina el plazo"],
    ["2027-02-01", "El plazo ya ha terminado"],
  ])("cuenta atrás del 303 el %s", (hoy, texto) =>
    expect(cuenta303({ anio: 2026, numero: 4 }, hoy)).toBe(texto),
  );
  test("usa la hora de Madrid", () =>
    expect(trimestreDe(new Date("2026-03-31T22:30:00Z"))).toEqual({
      anio: 2026,
      numero: 2,
    }));
});

const ctx = {
  periodo: { anio: 2026, numero: 1 as const },
  nifNegocio: "12345678Z",
};
const buena: Datos = {
  tipo: "recibida",
  nombre: "Proveedor SL",
  nif: "B12345674",
  numero: "F-1",
  fecha: "2026-02-01",
  lineas: [{ base: 10000, tipo: 2100, cuota: 2100 }],
  recargo: 0,
  retencion: 0,
  total: 12100,
  deducible: 100,
  ...CAMPOS_NUEVOS,
};
const campos = (d: Datos) => {
  const c = comprobar(d, ctx);
  return {
    errores: c.errores.map((n) => n.campo),
    avisos: c.avisos.map((n) => n.campo),
  };
};
describe("comprobaciones", () => {
  test("una factura correcta no da avisos", () =>
    expect(campos(buena)).toEqual({ errores: [], avisos: [] }));
  test("vacía: errores", () =>
    expect(campos(datosVacios()).errores).toEqual([
      "nombre",
      "numero",
      "fecha",
      "lineas",
    ]));
  test("suma que no cuadra", () =>
    expect(campos({ ...buena, total: 12000 }).avisos).toEqual(["total"]));
  test("IVA que no corresponde al porcentaje", () =>
    expect(
      campos({ ...buena, lineas: [{ base: 10000, tipo: 1000, cuota: 2100 }] })
        .avisos,
    ).toEqual(["lineas"]));
  test("fuera de trimestre, NIF propio, NIF mal, NIF extranjero, fecha imposible", () => {
    // Un gasto atrasado entra; uno posterior, o una emitida de otra fecha, no.
    expect(campos({ ...buena, fecha: "2025-11-03" })).toEqual({
      errores: [],
      avisos: ["fecha"],
    });
    expect(campos({ ...buena, fecha: "2026-04-01" }).errores).toEqual([
      "fecha",
    ]);
    expect(
      campos({ ...buena, tipo: "emitida", fecha: "2025-11-03" }).errores,
    ).toEqual(["fecha"]);
    expect(campos({ ...buena, nif: "12345678Z" }).avisos).toEqual(["nif"]);
    expect(campos({ ...buena, nif: "B12345675" }).avisos).toEqual(["nif"]);
    expect(
      comprobar({ ...buena, nif: "IE6388047V" }, ctx).avisos[0].texto,
    ).toContain("otro país");
    expect(campos({ ...buena, fecha: "2026-02-30" }).errores).toEqual([
      "fecha",
    ]);
  });
  test("retención y recargo entran en la suma", () => {
    expect(
      campos({ ...buena, tipo: "emitida", retencion: 1500, total: 10600 })
        .avisos,
    ).toEqual([]);
    expect(campos({ ...buena, recargo: 520, total: 12620 }).avisos).toEqual([]);
  });
  test("cambiar el tipo intercambia la otra parte", () => {
    const lectura = {
      emisor: { nombre: "A", nif: "B12345674" },
      receptor: { nombre: "C", nif: "12345678Z" },
      dudas: [],
      avisos: [],
    };
    expect(cambiarTipo(buena, "emitida", lectura)).toMatchObject({
      tipo: "emitida",
      nombre: "C",
      nif: "12345678Z",
    });
    expect(cambiarTipo(buena, "emitida", null).nombre).toBe("Proveedor SL");
  });
});

let n = 0;
const factura = (
  datos: Partial<Datos>,
  estado: Factura["estado"] = "importada",
): Factura => ({
  id: String(++n),
  trimestreId: 1,
  estado,
  datos: { ...buena, ...datos },
  lectura: null,
  error: null,
  archivo: null,
  archivoNombre: null,
  mime: null,
  creada: "",
  importada: "",
  emision: null,
});
describe("libro", () => {
  const lista = [
    factura({
      tipo: "emitida",
      lineas: [{ base: 600000, tipo: 2100, cuota: 126000 }],
    }),
    factura({
      lineas: [
        { base: 150000, tipo: 2100, cuota: 31500 },
        { base: 100000, tipo: 1000, cuota: 10000 },
      ],
    }),
    factura({
      lineas: [{ base: 1000, tipo: 2100, cuota: 211 }],
      deducible: 50,
    }),
    factura(
      { lineas: [{ base: 999999, tipo: 2100, cuota: 999999 }] },
      "por_revisar",
    ),
  ];
  test("repercutido menos soportado deducible, sin contar lo no revisado", () => {
    const t = totales(lista);
    expect(t.repercutido).toBe(126000);
    expect(t.soportado).toBe(31500 + 10000 + 106);
    expect(t.resultado).toBe(126000 - 41606);
    expect(t.porTipo.map((p) => p.tipo)).toEqual([2100, 1000]);
  });
  test("una fila por tipo de IVA", () => {
    expect(filas(lista, "recibida").map((f) => f.primera)).toEqual([
      true,
      false,
      true,
    ]);
  });
  test("lo que suma cada factura cuadra con el total", () => {
    const suma = (t: "emitida" | "recibida") =>
      ordenadas(lista, t).reduce((s, f) => s + ivaDe(f), 0);
    expect(suma("emitida")).toBe(totales(lista).repercutido);
    expect(suma("recibida")).toBe(totales(lista).soportado);
  });
  test("una rectificativa resta", () => {
    const t = totales([
      lista[0],
      factura({
        tipo: "emitida",
        lineas: [{ base: -100000, tipo: 2100, cuota: -21000 }],
      }),
    ]);
    expect(t.repercutido).toBe(105000);
  });
});
