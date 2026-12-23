import { ArrowLeft, CircleCheck } from "lucide-react";
import type { Metadata } from "next";
import { ViewTransition } from "react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Documento } from "@/components/documento";
import { Ficha } from "@/components/ficha";
import { Refrescar } from "@/components/refrescar";
import { Revision } from "@/components/revision";
import { comprobar } from "@/domain/factura";
import { SITIO } from "@/domain/libro";
import { buscarFactura, contactos, facturasDe } from "@/server/facturas";
import { exigirSesion } from "@/server/sesion";
import { listarTrimestres, trimestre } from "@/server/trimestres";

export const metadata: Metadata = { title: "Factura" };

export default async function PaginaFactura({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ anterior?: string }>;
}) {
  const negocio = await exigirSesion();
  const f = buscarFactura((await params).id);
  if (!f) notFound();
  const { anterior } = await searchParams;
  const guardada = anterior ? buscarFactura(anterior) : null;
  const t = trimestre(f.trimestreId);
  const abiertos = listarTrimestres().filter((x) => x.estado === "abierto");
  const otras = abiertos
    .flatMap((x) => facturasDe(x.id))
    .filter(
      (x) =>
        x.id !== f.id && (x.estado === "por_revisar" || x.estado === "error"),
    );
  const cerrado = t.estado === "cerrado";
  const importada = f.estado === "importada";
  const faltan =
    comprobar(f.datos, { periodo: t, nifNegocio: negocio.nif }).errores.length >
    0;
  return (
    <div className="ancho pagina">
      <Link className="volver" href={importada ? `/trimestre/${t.id}` : "/"}>
        <ArrowLeft size={18} aria-hidden />{" "}
        {importada ? t.nombre : "Añadir facturas"}
      </Link>
      {guardada?.estado === "importada" && !importada && (
        <p className="hecha" role="status">
          <CircleCheck size={20} aria-hidden />
          <span>
            <b>Guardada.</b> {guardada.datos.nombre} está en{" "}
            {SITIO[guardada.datos.tipo]},{" "}
            {trimestre(guardada.trimestreId).nombre}.{" "}
            {otras.length
              ? `Quedan ${otras.length + 1}.`
              : "Esta es la última."}
          </span>
        </p>
      )}
      <h1>
        {importada
          ? f.datos.nombre
          : f.estado === "leyendo"
            ? "Leyendo la factura"
            : f.estado === "error" || faltan
              ? "Completa los datos"
              : "¿Está bien?"}
      </h1>
      <div className={f.archivo ? "mesa" : "mesa sola"}>
        {f.archivo && (
          <ViewTransition
            key={f.id}
            name={`factura-${f.id}`}
            share="factura"
            enter="papel-entra"
            exit="papel-sale"
            default="none"
          >
            <Documento
              id={f.id}
              mime={f.mime!}
              nombre={f.archivoNombre!}
              leyendo={f.estado === "leyendo"}
            />
          </ViewTransition>
        )}
        <div className="hoja dientes">
          {f.estado === "leyendo" ? (
            <div className="espera">
              <Refrescar />
              <p role="status">Sacando los datos. Son unos segundos…</p>
              <span className="imprimiendo" aria-hidden />
            </div>
          ) : cerrado ? (
            <Ficha d={f.datos} guardada />
          ) : (
            <Revision
              key={`${f.id}-${f.estado}`}
              factura={f}
              inicial={f.datos}
              trimestres={abiertos}
              trimestreId={t.id}
              nifNegocio={negocio.nif}
              contactos={contactos()}
              siguiente={otras[0]?.id ?? null}
            />
          )}
        </div>
      </div>
    </div>
  );
}
