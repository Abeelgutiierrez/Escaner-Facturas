import type { Perfil } from "@/domain/actividad";
import type { Factura } from "@/domain/factura";
import { repartoPropuesto } from "@/domain/gastos";
import { baseDe } from "@/domain/libro";
import {
  categoriaDe,
  modelosDe,
  saldosDe,
  type DatosTrimestre,
  type Guardados,
} from "@/domain/modelos";
import { db, guardarAjuste } from "./db";
import { facturasDe } from "./facturas";
import { perfil } from "./fiscal";
import { listarTrimestres } from "./trimestres";

export function datosTrimestres(): DatosTrimestre[] {
  const guardados = new Map(
    (
      db()
        .prepare("SELECT id, modelos FROM trimestres WHERE modelos IS NOT NULL")
        .all() as { id: number; modelos: string }[]
    ).map((r) => [r.id, JSON.parse(r.modelos) as Guardados]),
  );
  return listarTrimestres().map((trimestre) => ({
    trimestre,
    facturas: facturasDe(trimestre.id),
    guardados: guardados.get(trimestre.id) ?? null,
  }));
}
export const calcularModelos = () => modelosDe(datosTrimestres(), perfil());

/** Facturas del 1T al 4T de un año, con las listas vacías que falten. */
export function facturasDelAnio(anio: number): Factura[][] {
  const t = listarTrimestres().filter((x) => x.anio === anio);
  return [1, 2, 3, 4].map((n) => {
    const x = t.find((y) => y.numero === n);
    return x ? facturasDe(x.id) : [];
  });
}
export const saldos = (anio: number) => saldosDe(facturasDelAnio(anio));

/**
 * Guarda la actividad. Si cambia la exención, el IVA de los gastos de los
 * trimestres abiertos se vuelve a repartir; los cerrados no se tocan.
 */
export function guardarPerfil(nuevo: Perfil) {
  const antes = perfil();
  db().transaction(() => {
    guardarAjuste("perfil", JSON.stringify(nuevo));
    if (antes.exenta === nuevo.exenta) return;
    const cambiar = db().prepare("UPDATE facturas SET datos = ? WHERE id = ?");
    for (const t of listarTrimestres().filter((x) => x.estado === "abierto"))
      for (const f of facturasDe(t.id)) {
        if (f.datos.tipo !== "recibida" || f.emision) continue;
        // Lo que se dejó sin deducir en nada sigue así.
        const deducible =
          nuevo.exenta || !f.datos.renta
            ? 0
            : repartoPropuesto(categoriaDe(f.datos), baseDe(f.datos), nuevo)
                .iva;
        cambiar.run(JSON.stringify({ ...f.datos, deducible }), f.id);
      }
  })();
}
