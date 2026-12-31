import { describe, expect, test } from "vitest";
import { leerTexto } from "@/domain/texto-factura";
import { comparar } from "./comparar";
import { inventar } from "./facturas-al-azar";

const CUANTAS = Number(process.env.BATERIA ?? 3000);
describe("miles de facturas inventadas", () => {
  const casos = Array.from({ length: CUANTAS }, (_, i) => {
    const f = inventar(i + 1);
    return {
      semilla: i + 1,
      diseno: f.diseno,
      fallos: comparar(leerTexto(f.trozos, f.yo), f),
    };
  });
  const detalle = (v: typeof casos) =>
    v
      .slice(0, Number(process.env.VER ?? 12))
      .map(
        (c) =>
          `${c.semilla} ${c.diseno}: ${c.fallos.map((f) => `${f.avisa ? "" : "¡SIN AVISAR! "}${f.campo} ${f.leido} ≠ ${f.pone}`).join("; ")}`,
      )
      .join("\n");

  test("nunca se equivoca sin avisar", () => {
    const callados = casos.filter((c) => c.fallos.some((f) => !f.avisa));
    expect(callados.length, detalle(callados)).toBe(0);
  });
  test("lee bien del todo al menos 98 de cada 100", () => {
    const mal = casos.filter((c) => c.fallos.length);
    expect(mal.length / CUANTAS, detalle(mal)).toBeLessThan(0.02);
  });

  // Una foto mala confunde cifras: 3 con 8, 1 con 7… Los importes tienen que
  // cuadrar entre sí, así que un error se nota o se corrige.
  test(
    "una cifra mal leída no cuela un importe falso",
    { timeout: 60_000 },
    () => {
      const PARECIDAS: Record<string, string> = {
        "0": "8",
        "1": "7",
        "3": "8",
        "5": "6",
        "6": "5",
        "7": "1",
        "8": "3",
        "9": "0",
      };
      const colados = casos.flatMap(({ semilla }) => {
        const f = inventar(semilla);
        const conCifras = f.trozos.filter((t) => /\d[.,]\d\d/.test(t.texto));
        const t = conCifras[semilla % conCifras.length];
        const donde = [...t.texto.matchAll(/[01356789]/g)].map((m) => m.index);
        if (!donde.length) return [];
        const i = donde[(semilla * 7) % donde.length];
        const antes = t.texto;
        t.texto = antes.slice(0, i) + PARECIDAS[antes[i]] + antes.slice(i + 1);
        const callados = comparar(leerTexto(f.trozos, f.yo), f).filter(
          (x) => !x.avisa && ["lineas", "total", "retencion"].includes(x.campo),
        );
        return callados.length
          ? [
              `${semilla} «${antes}» → «${t.texto}»: ${callados.map((c) => `${c.campo} ${c.leido} ≠ ${c.pone}`).join("; ")}`,
            ]
          : [];
      });
      expect(
        colados.length / CUANTAS,
        `${colados.length}\n${colados.slice(0, 15).join("\n")}`,
      ).toBeLessThan(0.002);
    },
  );
});
