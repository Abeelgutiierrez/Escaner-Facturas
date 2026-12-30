import { ArrowLeft } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Revision } from "@/components/revision";
import { datosVacios } from "@/domain/factura";
import { clasesRecordadas, contactos } from "@/server/facturas";
import { esPremium, perfil } from "@/server/fiscal";
import { exigirSesion } from "@/server/sesion";
import { listarTrimestres } from "@/server/trimestres";

export const metadata: Metadata = { title: "Añadir factura a mano" };

export default async function Nueva({
  searchParams,
}: {
  searchParams: Promise<{ trimestre?: string }>;
}) {
  const negocio = await exigirSesion();
  const trimestres = listarTrimestres();
  const id = Number((await searchParams).trimestre);
  const t = trimestres.find((x) => x.id === id && x.estado === "abierto");
  if (!t) notFound();
  return (
    <div className="ancho pagina">
      <Link className="volver" href="/">
        <ArrowLeft size={18} aria-hidden /> Añadir facturas
      </Link>
      <h1>Escribe los datos</h1>
      <div className="mesa sola">
        <div className="hoja dientes">
          <Revision
            factura={null}
            inicial={datosVacios()}
            trimestres={trimestres}
            perfil={esPremium() ? perfil() : null}
            trimestreId={t.id}
            nifNegocio={negocio.nif}
            contactos={contactos()}
            recordadas={clasesRecordadas()}
            siguiente={null}
          />
        </div>
      </div>
    </div>
  );
}
