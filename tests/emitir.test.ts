import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { strFromU8, unzipSync } from "fflate";
import { afterAll, afterEach, beforeEach, expect, test, vi } from "vitest";
import { PERFIL_VACIO } from "@/domain/actividad";
import type { Pedido } from "@/domain/emision";
import { CAMPOS_NUEVOS, type Datos } from "@/domain/factura";
import {
  enviarTrimestre,
  finalizarTrimestre,
  reabrirTrimestre,
} from "@/server/carpeta";
import { clientes, guardarCliente } from "@/server/clientes";
import { cerrarDb, db, guardarAjuste, rutaDocumento } from "@/server/db";
import { emitirFactura, numeracionActual } from "@/server/emitir";
import { crearExcel } from "@/server/excel";
import {
  clasesRecordadas,
  eliminarFactura,
  factura,
  facturasDe,
  importarFactura,
  subirFactura,
} from "@/server/facturas";
import { calcularModelos, guardarPerfil } from "@/server/impuestos";
import { apagarOcr, leerLocal } from "@/server/lector-local";
import {
  borrarTrimestre,
  crearAnio,
  crearTrimestre,
  listarTrimestres,
} from "@/server/trimestres";

let dir: string;
beforeEach(() => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), "anax-"));
  vi.stubEnv("DATA_DIR", dir);
  vi.stubEnv("LECTOR", "local");
  vi.stubEnv("PLAN", "");
  guardarAjuste("negocio_nombre", "Marina Soler Vidal");
  guardarAjuste("negocio_nif", "12345678Z");
  guardarAjuste("negocio_domicilio", "Carrer de la Font 12, 08221 Terrassa");
});
afterEach(() => {
  cerrarDb();
  vi.unstubAllEnvs();
  fs.rmSync(dir, { recursive: true, force: true });
});
afterAll(apagarOcr);

const HOY = "2026-05-31";
const pedido: Pedido = {
  cliente: {
    nombre: "Cafetería El Molino SL",
    nif: "B12345674",
    domicilio: "Calle Mayor 1, 28001 Madrid",
    origen: "es",
  },
  fecha: "2026-05-10",
  conceptos: [
    { texto: "Diseño de carta", cantidad: 100, precio: 50000, tipo: 2100 },
  ],
  retencion: 1500,
};
const gasto: Datos = {
  tipo: "recibida",
  nombre: "Papelería Central SA",
  nif: "A58818501",
  numero: "F-1",
  fecha: "2026-01-20",
  lineas: [{ base: 10000, tipo: 2100, cuota: 2100 }],
  recargo: 0,
  retencion: 0,
  total: 12100,
  deducible: 100,
  ...CAMPOS_NUEVOS,
};
const T = (numero: 1 | 2 | 3 | 4, anio = 2026) =>
  crearTrimestre({ anio, numero });

test("emite con número correlativo, crea el trimestre de su fecha y un PDF que se vuelve a leer", async () => {
  const a = emitirFactura(pedido, HOY);
  const b = emitirFactura({ ...pedido, fecha: "2026-05-12" }, HOY);
  expect([a.datos.numero, b.datos.numero]).toEqual(["2026-001", "2026-002"]);
  expect(a.datos).toMatchObject({
    tipo: "emitida",
    total: 53000,
    retencion: 7500,
  });
  expect(listarTrimestres()).toHaveLength(1);
  const r = await leerLocal(
    fs.readFileSync(rutaDocumento(a.archivo!)),
    "application/pdf",
    { nombre: "Marina Soler Vidal", nif: "12345678Z" },
  );
  expect(r).toMatchObject({
    emisor: { nif: "12345678Z" },
    receptor: { nombre: "Cafetería El Molino SL", nif: "B12345674" },
    numero: "2026-001",
    fecha: "2026-05-10",
    lineas: [{ base: 50000, tipo: 2100, cuota: 10500 }],
    retencion: 7500,
    total: 53000,
  });
});

test("ni fechas anteriores a la última, ni futuras, ni números gastados por un fallo", () => {
  emitirFactura(pedido, HOY);
  const mal = (p: Partial<Pedido>) => () =>
    emitirFactura({ ...pedido, ...p }, HOY);
  expect(mal({ fecha: "2026-05-09" })).toThrow(/no puede ser anterior/);
  expect(mal({ fecha: "2026-06-01" })).toThrow(/futura/);
  expect(mal({ cliente: { ...pedido.cliente, nif: "B1" } })).toThrow(/NIF/);
  expect(numeracionActual(2026).siguiente).toBe(2);
  expect(fs.readdirSync(path.join(dir, "documentos"))).toHaveLength(1);
});

test("la primera puede seguir otra numeración; después ya no se elige", () => {
  expect(emitirFactura({ ...pedido, numero: "A-041" }, HOY).datos.numero).toBe(
    "A-041",
  );
  expect(numeracionActual(2026).libre).toBe(false);
  expect(emitirFactura({ ...pedido, numero: "A-099" }, HOY).datos.numero).toBe(
    "A-042",
  );
});

test("sin domicilio no se emite", () => {
  guardarAjuste("negocio_domicilio", "");
  expect(() => emitirFactura(pedido, HOY)).toThrow(/domicilio/);
});

test("lo emitido no se cambia ni se borra: se rectifica", () => {
  const a = emitirFactura(pedido, HOY);
  expect(() => eliminarFactura(a.id)).toThrow(/rectificativa/);
  expect(() =>
    importarFactura(a.id, { datos: a.datos, trimestreId: a.trimestreId }),
  ).toThrow(/rectificativa/);
  expect(() => db().prepare("DELETE FROM facturas").run()).toThrow(
    /no se borra/,
  );
  const r = emitirFactura(
    {
      ...pedido,
      conceptos: [{ ...pedido.conceptos[0], cantidad: -100 }],
      rectifica: a.id,
      motivo: "Precio equivocado",
    },
    HOY,
  );
  expect(r.datos).toMatchObject({ numero: "R-2026-001", total: -53000 });
  expect(r.emision?.menciones[0]).toContain("2026-001");
  // La serie normal sigue por su lado.
  expect(numeracionActual(2026)).toMatchObject({ siguiente: 2 });
});

test("no se emite en un trimestre finalizado o enviado", () => {
  const t = T(2);
  emitirFactura(pedido, HOY);
  finalizarTrimestre(t.id, t.nombre);
  expect(() => emitirFactura(pedido, HOY)).toThrow(/Reábrelo/);
  enviarTrimestre(t.id);
  expect(() => emitirFactura(pedido, HOY)).toThrow(/enviado/);
  expect(facturasDe(t.id)).toHaveLength(1);
});

test("el IVA va al trimestre en que se hizo el trabajo", async () => {
  const enero = { ...pedido, fecha: "2027-01-08", trabajo: "2026-12-28" };
  const f = emitirFactura(enero, "2027-01-10");
  const [t] = listarTrimestres();
  expect(t).toMatchObject({ anio: 2026, numero: 4 });
  expect(f).toMatchObject({
    trimestreId: t.id,
    datos: { numero: "2027-001", fecha: "2027-01-08" },
    emision: { trabajo: "2026-12-28" },
  });
  // Al volver a leer el PDF, la fecha de la factura es la de siempre.
  const r = await leerLocal(
    fs.readFileSync(rutaDocumento(f.archivo!)),
    "application/pdf",
    { nombre: "Marina Soler Vidal", nif: "12345678Z" },
  );
  expect(r).toMatchObject({ numero: "2027-001", fecha: "2027-01-08" });
  const excel = strFromU8(
    unzipSync(crearExcel(t, { nombre: "Marina", nif: "12345678Z" }, [f]))[
      "xl/worksheets/sheet2.xml"
    ],
  );
  expect(excel).toContain("Fecha operación");

  // El mismo día no se apunta aparte.
  const igual = { ...enero, trabajo: enero.fecha };
  expect(emitirFactura(igual, "2027-01-10").emision?.trabajo).toBeUndefined();
  for (const [trabajo, motivo] of [
    ["2027-01-09", /posterior a la factura/],
    ["2021-12-28", /4 años/],
    ["", /Pon el día/],
    ["2026-02-31", /Pon el día/],
  ] as const)
    expect(() => emitirFactura({ ...enero, trabajo }, "2027-01-10")).toThrow(
      motivo,
    );
});

test("si el trimestre del trabajo está finalizado se reabre; si está enviado, va al de la factura", () => {
  const t = T(4);
  const enero = { ...pedido, fecha: "2027-01-08", trabajo: "2026-12-28" };
  emitirFactura({ ...pedido, fecha: "2026-12-01" }, "2026-12-01");
  finalizarTrimestre(t.id, "Cuarto");
  expect(() => emitirFactura(enero, "2027-01-10")).toThrow(/Reábrelo/);
  enviarTrimestre(t.id);
  const f = emitirFactura(enero, "2027-01-10");
  expect(listarTrimestres().find((x) => x.id === f.trimestreId)).toMatchObject({
    anio: 2027,
    numero: 1,
  });
  expect(f.emision?.trabajo).toBe("2026-12-28");
  expect(facturasDe(t.id)).toHaveLength(1);
});

test("un trimestre enviado queda bloqueado del todo", () => {
  const t = T(1);
  const f = importarFactura(null, { datos: gasto, trimestreId: t.id });
  expect(() => enviarTrimestre(t.id)).toThrow(/Finaliza/);
  finalizarTrimestre(t.id, t.nombre);
  expect(enviarTrimestre(t.id).enviado).toBeTruthy();
  for (const accion of [
    () => reabrirTrimestre(t.id),
    () => borrarTrimestre(t.id),
    () => enviarTrimestre(t.id),
    () => eliminarFactura(f.id),
    () => importarFactura(f.id, { datos: gasto, trimestreId: t.id }),
    () =>
      importarFactura(null, {
        datos: { ...gasto, numero: "F-2" },
        trimestreId: t.id,
      }),
    () =>
      subirFactura(t.id, "a.pdf", fs.readFileSync("ejemplos/emitida-web.pdf")),
    // Tampoco escribiendo directamente en la base de datos.
    () => db().prepare("UPDATE facturas SET datos = '{}'").run(),
    () => db().prepare("DELETE FROM facturas").run(),
    () => db().prepare("UPDATE trimestres SET estado = 'abierto'").run(),
    () => db().prepare("DELETE FROM trimestres").run(),
  ])
    expect(accion).toThrow();
  expect(factura(f.id).datos.numero).toBe("F-1");
  // Los modelos enviados no cambian aunque cambie la actividad.
  const antes = calcularModelos().get(t.id);
  vi.stubEnv("PLAN", "premium");
  guardarPerfil({ ...PERFIL_VACIO, exenta: true });
  expect(calcularModelos().get(t.id)).toEqual(antes);
});

test("la clase de gasto se recuerda de una factura a la siguiente", () => {
  const t = T(2);
  const guardar = (datos: Partial<Datos>, id: string | null = null) =>
    importarFactura(id, {
      datos: { ...gasto, nombre: "Nordés SL", nif: "B12345674", ...datos },
      trimestreId: t.id,
    });
  const a = guardar({ numero: "1", categoria: null });
  expect(a.datos.categoria).toBeNull();
  expect(clasesRecordadas()).toEqual([]);
  guardar({ numero: "1", categoria: "publicidad" }, a.id);
  expect(clasesRecordadas()).toEqual([
    { nombre: "Nordés SL", nif: "B12345674", categoria: "publicidad" },
  ]);
  const b = guardar({ numero: "2", categoria: null });
  expect(b.datos.categoria).toBe("publicidad");
  // Manda la más reciente, y al borrarla vuelve la anterior.
  db()
    .prepare("UPDATE facturas SET importada = '2020-01-01' WHERE id = ?")
    .run(a.id);
  guardar({ numero: "2", categoria: "formacion" }, b.id);
  expect(clasesRecordadas()[0].categoria).toBe("formacion");
  eliminarFactura(b.id);
  expect(clasesRecordadas()[0].categoria).toBe("publicidad");
});

test("gastos atrasados: al trimestre en curso y con cuatro años de margen", () => {
  const t = T(2);
  const guardar = (datos: Partial<Datos>) =>
    importarFactura(null, { datos: { ...gasto, ...datos }, trimestreId: t.id });
  expect(guardar({ numero: "1", fecha: "2023-01-10" })).toMatchObject({
    trimestreId: t.id,
    datos: { deducible: 100 },
  });
  expect(guardar({ numero: "2", fecha: "2022-06-29" }).datos.deducible).toBe(0);
  // Una emitida de enero va al primero, que se crea solo.
  const e = guardar({ numero: "3", tipo: "emitida" });
  expect(e.trimestreId).not.toBe(t.id);
  expect(listarTrimestres()).toHaveLength(2);
});

test("abrir un año crea sus cuatro trimestres", () => {
  T(2);
  crearAnio(2026);
  crearAnio(2027);
  expect(listarTrimestres()).toHaveLength(8);
  expect(() => crearAnio(2027)).toThrow(/ya está abierto/);
});

test("clientes: alta, cambio, repetido y los que salen de facturas", () => {
  const c = guardarCliente(pedido.cliente);
  expect(guardarCliente({ ...pedido.cliente, nombre: "El Molino SL" }).id).toBe(
    c.id,
  );
  importarFactura(null, {
    datos: { ...gasto, tipo: "emitida", nombre: "Otro SA" },
    trimestreId: T(1).id,
  });
  expect(clientes().map((x) => [x.nombre, x.id !== null])).toEqual([
    ["El Molino SL", true],
    ["Otro SA", false],
  ]);
  expect(() =>
    guardarCliente({ ...pedido.cliente, nif: "A58818501", domicilio: "" }),
  ).toThrow(/domicilio/);
});

test("la exención vuelve a repartir el IVA de los trimestres abiertos", () => {
  vi.stubEnv("PLAN", "premium");
  const t = T(1);
  const f = importarFactura(null, { datos: gasto, trimestreId: t.id });
  guardarPerfil({ ...PERFIL_VACIO, exenta: true });
  expect(factura(f.id).datos.deducible).toBe(0);
  guardarPerfil(PERFIL_VACIO);
  expect(factura(f.id).datos.deducible).toBe(100);
});
