import { ArrowLeft, CircleCheck, LoaderCircle } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Documento } from "@/components/documento";
import { Ficha } from "@/components/ficha";
import { Refrescar } from "@/components/refrescar";
import { Revision } from "@/components/revision";
import { buscarFactura, contactos, facturasDe } from "@/server/facturas";
import { exigirSesion } from "@/server/sesion";
import { listarTrimestres, trimestre } from "@/server/trimestres";

export const metadata: Metadata = { title: "Revisar factura" };

export default async function PaginaFactura({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ importada?: string }>;
}) {
  const negocio = await exigirSesion();
  const f = buscarFactura((await params).id);
  if (!f) notFound();
  const { importada } = await searchParams;
  const t = trimestre(f.trimestreId);
  const pendientes = facturasDe(t.id).filter(
    (x) => x.estado === "por_revisar" || x.estado === "error",
  );
  const otras = pendientes.filter((x) => x.id !== f.id);
  const cerrado = t.estado === "cerrado";
  return (
    <div className="ancho pagina">
      <Link className="volver" href={`/trimestre/${t.id}`}>
        <ArrowLeft size={18} aria-hidden /> {t.nombre}
      </Link>
      {importada && (
        <p className="hecha" role="status">
          <CircleCheck size={18} aria-hidden /> Factura {importada} importada al
          Excel.{" "}
          {otras.length
            ? `Quedan ${otras.length + 1} por revisar.`
            : "Esta es la última."}
        </p>
      )}
      <h1>
        {cerrado || f.estado === "importada"
          ? `Factura ${f.datos.numero}`
          : "Revisa los datos"}
      </h1>
      {f.estado === "por_revisar" && (
        <p className="nota tras-titulo">
          {f.lectura?.dudas.length
            ? "Compara con la factura los campos en ámbar: no se han leído con seguridad."
            : "Todo se ha leído con claridad. Échale un vistazo y confirma."}
        </p>
      )}
      <div className={f.archivo ? "mesa" : "mesa sola"}>
        {f.archivo && (
          <Documento id={f.id} mime={f.mime!} nombre={f.archivoNombre!} />
        )}
        <div className="hoja">
          {f.estado === "leyendo" ? (
            <p className="espera" role="status">
              <Refrescar />
              <LoaderCircle className="gira" aria-hidden /> Leyendo los datos de
              la factura…
            </p>
          ) : cerrado ? (
            <Ficha d={f.datos} />
          ) : (
            <Revision
              key={`${f.id}-${f.estado}`}
              factura={f}
              inicial={f.datos}
              trimestres={listarTrimestres().filter(
                (x) => x.estado === "abierto",
              )}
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
