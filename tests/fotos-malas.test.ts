import { afterAll, expect, test } from "vitest";
import { apagarOcr, leerLocal } from "@/server/lector-local";
import { comparar } from "./comparar";
import { inventar } from "./facturas-al-azar";
import { EFECTOS, fotografiar } from "./foto";

afterAll(apagarOcr);

// Cada foto se reconoce de verdad. Puede faltar algún dato, pero los importes
// nunca pueden estar mal sin que la aplicación lo avise.
test.each(Object.keys(EFECTOS).map((e, i) => [e, 300 + i * 9] as const))(
  "foto %s",
  { timeout: 90_000 },
  async (efecto, semilla) => {
    const f = inventar(semilla);
    const r = await leerLocal(await fotografiar(f, efecto), "image/jpeg", f.yo);
    const fallos = comparar(r, f);
    expect(fallos.filter((x) => !x.avisa)).toEqual([]);
    expect(fallos.length).toBeLessThanOrEqual(3);
  },
);
