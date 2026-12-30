import { ArrowLeft, CircleCheck, Download, FilePenLine } from "lucide-react";
import type { Metadata } from "next";
import { ViewTransition } from "react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Documento } from "@/components/documento";
import { FacturaHacienda } from "@/components/factura-hacienda";
import { Ficha } from "@/components/ficha";
import { Refrescar } from "@/components/refrescar";
import { Revision } from "@/components/revision";
import { comprobar, pendiente } from "@/domain/factura";
import { SITIO } from "@/domain/libro";
import { codigo, contiene, destinoDe, periodoDe } from "@/domain/trimestre";
import {
  buscarFactura,
  clasesRecordadas,
  contactos,
  facturasDe,
} from "@/server/facturas";
import { esPremium, perfil } from "@/server/fiscal";
import { exigirSesion } from "@/server/sesion";
import { situacionDe } from "@/server/verifactu";
import {
  listarTrimestres,
  trimestre,
  trimestreActual,
} from "@/server/trimestres";

export const metadata: Metadata = { title: "Factura" };

export default async function PaginaFactura({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ anterior?: string; hecha?: string }>;
}) {
  const negocio = await exigirSesion();
  const f = buscarFactura((await params).id);
  if (!f) notFound();
  const { anterior, hecha } = await searchParams;
  const guardada = anterior ? buscarFactura(anterior) : null;
  const t = trimestre(f.trimestreId);
  const trimestres = listarTrimestres();
  const otras = trimestres
    .filter((x) => x.estado === "abierto")
    .flatMap((x) => facturasDe(x.id))
    .filter(
      (x) =>
        x.id !== f.id && (x.estado === "por_revisar" || x.estado === "error"),
    );
  const cerrado = t.estado === "cerrado";
  const importada = !pendiente(f);
  const anulada = f.estado === "anulada";
  const hacienda = f.emision && situacionDe(f);
  // Una sin guardar va al trimestre que se está haciendo, aunque se subiera en otro.
  const base = importada ? t : (trimestreActual() ?? t);
  const destino = destinoDe(f.datos, base, trimestres);
  const faltan =
    comprobar(f.datos, {
      periodo: destino.periodo,
      nifNegocio: negocio.nif,
    }).errores.length > 0;
  const rectificada = f.emision?.rectifica;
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
      {hecha && f.emision && (
        <p className="hecha" role="status">
          <CircleCheck size={20} aria-hidden />
          <span>
            <b>Factura {f.datos.numero} hecha.</b> Está en Ingresos, {t.nombre}.
            Descarga el PDF y envíaselo a tu cliente.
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
          ) : cerrado || f.emision ? (
            <div className="solo-leer">
              <Ficha
                d={f.datos}
                sello={anulada ? "Anulada" : "Guardada"}
                trabajo={f.emision?.trabajo}
              />
              {hacienda && (
                <FacturaHacienda
                  id={f.id}
                  numero={f.datos.numero}
                  situacion={hacienda}
                  anulada={anulada}
                  espanol={f.datos.origen === "es"}
                  puedeAnular={!anulada && !cerrado}
                />
              )}
              {f.emision?.trabajo &&
                !contiene(t, f.emision.trabajo) &&
                !anulada && (
                  <p className="aviso">
                    El trabajo es del {codigo(periodoDe(f.emision.trabajo))},
                    que ya estaba enviado a Hacienda. Pregunta a tu asesor si
                    tienes que corregir lo que enviaste.
                  </p>
                )}
              {rectificada && (
                <p>
                  Rectifica la{" "}
                  <Link href={`/factura/${rectificada.id}`}>
                    factura {rectificada.numero}
                  </Link>
                  . Motivo: {rectificada.motivo}.
                </p>
              )}
              <p className="nota">
                {anulada
                  ? "Está anulada: no cuenta en tus ingresos y su número no se vuelve a usar."
                  : t.enviado
                    ? "Su trimestre está enviado a Hacienda: solo se puede consultar."
                    : cerrado
                      ? "Su trimestre está finalizado: para corregirla, reábrelo."
                      : "La has hecho aquí: no se cambia ni se borra. Si tiene un error, rectifícala."}
              </p>
              <div className="fila-botones">
                {f.archivo && (
                  <a
                    className="boton azul"
                    href={`/api/facturas/${f.id}/documento`}
                    download={f.archivoNombre ?? ""}
                  >
                    <Download size={18} aria-hidden /> Descargar
                  </a>
                )}
                {f.datos.tipo === "emitida" && !anulada && (
                  <Link
                    className="boton suave"
                    href={`/facturar?rectifica=${f.id}`}
                  >
                    <FilePenLine size={18} aria-hidden /> Rectificar
                  </Link>
                )}
              </div>
            </div>
          ) : (
            <Revision
              key={`${f.id}-${f.estado}`}
              factura={f}
              inicial={f.datos}
              trimestres={trimestres}
              trimestreId={base.id}
              perfil={esPremium() ? perfil() : null}
              nifNegocio={negocio.nif}
              contactos={contactos()}
              recordadas={clasesRecordadas()}
              siguiente={otras[0]?.id ?? null}
            />
          )}
        </div>
      </div>
    </div>
  );
}
