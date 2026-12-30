import { ArrowLeft } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Facturar } from "@/components/facturar";
import { esProfesional } from "@/domain/actividad";
import type { Pedido } from "@/domain/emision";
import type { Factura } from "@/domain/factura";
import { baseDe } from "@/domain/libro";
import { hoyEnMadrid } from "@/domain/trimestre";
import { clientes } from "@/server/clientes";
import { numeracionActual } from "@/server/emitir";
import { buscarFactura, facturasDe } from "@/server/facturas";
import { perfil } from "@/server/fiscal";
import { exigirSesion } from "@/server/sesion";
import { modo } from "@/server/verifactu";
import { listarTrimestres } from "@/server/trimestres";

export const metadata: Metadata = { title: "Hacer una factura" };
type Tipo = Pedido["conceptos"][number]["tipo"];

/** Porcentaje de retención de una factura, redondeado a los habituales. */
function retencionDe({ datos: d }: Factura) {
  const base = baseDe(d);
  const r = base ? Math.round((d.retencion / Math.abs(base)) * 10000) : 0;
  return [700, 1500, 1900].find((x) => Math.abs(x - r) < 20) ?? Math.abs(r);
}

export default async function PaginaFacturar({
  searchParams,
}: {
  searchParams: Promise<{ rectifica?: string }>;
}) {
  const negocio = await exigirSesion();
  const id = (await searchParams).rectifica;
  const original = id ? buscarFactura(id) : null;
  if (
    id &&
    (original?.datos.tipo !== "emitida" || original.estado !== "importada")
  )
    notFound();
  const p = perfil();
  const hoy = hoyEnMadrid();
  const anio = Number(hoy.slice(0, 4));
  const lista = clientes();
  // Lo habitual: lo que llevaba la última factura a un cliente de España.
  const ultima = listarTrimestres()
    .flatMap((t) => facturasDe(t.id))
    .filter(
      (f) =>
        f.estado === "importada" &&
        f.datos.tipo === "emitida" &&
        f.datos.origen === "es",
    )
    .sort((a, b) => b.datos.fecha.localeCompare(a.datos.fecha))[0];
  return (
    <div className="ancho pagina">
      {original && (
        <Link className="volver" href={`/factura/${original.id}`}>
          <ArrowLeft size={18} aria-hidden /> Factura {original.datos.numero}
        </Link>
      )}
      <h1>{original ? "Rectificar una factura" : "Hacer una factura"}</h1>
      <Facturar
        key={id ?? "nueva"}
        emisor={negocio}
        clientes={lista}
        numeraciones={Object.fromEntries(
          [anio - 1, anio].map((a) => [
            a,
            numeracionActual(a, Boolean(original)),
          ]),
        )}
        hoy={hoy}
        trimestres={listarTrimestres()}
        verifactu={modo()}
        iva={p.exenta ? 0 : 2100}
        retencion={ultima ? retencionDe(ultima) : esProfesional(p) ? 1500 : 0}
        rectifica={
          original && {
            id: original.id,
            numero: original.datos.numero,
            fecha: original.datos.fecha,
            cliente: original.emision
              ? { ...original.emision.cliente, id: null }
              : (lista.find((c) => c.nif === original.datos.nif) ?? {
                  id: null,
                  nombre: original.datos.nombre,
                  nif: original.datos.nif,
                  domicilio: "",
                  origen: original.datos.origen,
                }),
            conceptos:
              original.emision?.conceptos.map((c) => ({
                ...c,
                cantidad: -c.cantidad,
              })) ??
              original.datos.lineas.map((l) => ({
                texto: `Factura ${original.datos.numero}`,
                cantidad: -100,
                precio: Math.abs(l.base ?? 0),
                tipo: (l.tipo ?? 0) as Tipo,
              })),
            retencion: original.emision?.retencion ?? retencionDe(original),
          }
        }
      />
    </div>
  );
}
