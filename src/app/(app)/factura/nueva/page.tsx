import { ArrowLeft } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Revision } from "@/components/revision";
import { datosVacios } from "@/domain/factura";
import { contactos } from "@/server/facturas";
import { exigirSesion } from "@/server/sesion";
import { listarTrimestres } from "@/server/trimestres";

export const metadata: Metadata = { title: "Añadir factura a mano" };

export default async function Nueva({
  searchParams,
}: {
  searchParams: Promise<{ trimestre?: string }>;
}) {
  const negocio = await exigirSesion();
  const abiertos = listarTrimestres().filter((x) => x.estado === "abierto");
  const id = Number((await searchParams).trimestre);
  const t = abiertos.find((x) => x.id === id);
  if (!t) notFound();
  return (
    <div className="ancho pagina">
      <Link className="volver" href={`/trimestre/${t.id}`}>
        <ArrowLeft size={18} aria-hidden /> {t.nombre}
      </Link>
      <h1>Añadir factura a mano</h1>
      <div className="mesa sola">
        <div className="hoja">
          <Revision
            factura={null}
            inicial={datosVacios()}
            trimestres={abiertos}
            trimestreId={t.id}
            nifNegocio={negocio.nif}
            contactos={contactos()}
            siguiente={null}
          />
        </div>
      </div>
    </div>
  );
}
