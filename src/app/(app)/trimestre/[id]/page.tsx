import { CircleAlert, Download, FolderDown, LoaderCircle } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Carpeta } from "@/components/carpeta";
import { AccionTrimestre } from "@/components/cerrar-trimestre";
import { Libro } from "@/components/libro";
import { NuevoTrimestre } from "@/components/nuevo-trimestre";
import { Refrescar } from "@/components/refrescar";
import { Subir } from "@/components/subir";
import { euros } from "@/domain/dinero";
import type { Factura } from "@/domain/factura";
import { totales } from "@/domain/libro";
import {
  cuenta303,
  hoyEnMadrid,
  plazo303,
  type Trimestre,
} from "@/domain/trimestre";
import { contenidoCarpeta } from "@/server/carpeta";
import { facturasDe } from "@/server/facturas";
import { lectorActivo } from "@/server/lector";
import { exigirSesion } from "@/server/sesion";
import { listarTrimestres, periodoPropuesto } from "@/server/trimestres";

type Props = {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ nueva?: string }>;
};
const buscar = async (p: Props["params"]) => {
  const id = Number((await p).id);
  return listarTrimestres().find((t) => t.id === id);
};
export async function generateMetadata({ params }: Props): Promise<Metadata> {
  await exigirSesion();
  return { title: (await buscar(params))?.nombre };
}

export default async function PaginaTrimestre({ params, searchParams }: Props) {
  await exigirSesion();
  const t = await buscar(params);
  if (!t) notFound();
  const { nueva } = await searchParams;
  const facturas = facturasDe(t.id);
  const pendientes = facturas.filter((f) => f.estado !== "importada");
  const importadas = facturas.filter((f) => f.estado === "importada");
  const abiertos = listarTrimestres().filter((x) => x.estado === "abierto");
  const cerrado = t.estado === "cerrado";
  const { repercutido, soportado, resultado } = totales(facturas);
  const queHacer =
    resultado > 0
      ? "A pagar en el modelo 303"
      : resultado < 0
        ? "A tu favor en el modelo 303"
        : "Resultado del modelo 303";

  return (
    <>
      {pendientes.some((f) => f.estado === "leyendo") && <Refrescar />}
      <section className="franja">
        <div className="ancho">
          {abiertos.length > 1 && !cerrado && (
            <nav className="abiertos" aria-label="Trimestres abiertos">
              {[...abiertos].reverse().map((x) => (
                <Link
                  key={x.id}
                  href={`/trimestre/${x.id}`}
                  aria-current={x.id === t.id ? "page" : undefined}
                >
                  {x.nombre}
                </Link>
              ))}
            </nav>
          )}
          <div className="franja-titulo">
            <h1>{t.nombre}</h1>
            <div className="fila-botones">
              {cerrado ? (
                <AccionTrimestre id={t.id} nombre={t.nombre} accion="reabrir" />
              ) : facturas.length ? (
                <AccionTrimestre
                  id={t.id}
                  nombre={t.nombre}
                  accion="finalizar"
                  pendientes={pendientes.length}
                  resultado={`${importadas.length === 1 ? "1 factura" : `${importadas.length} facturas`}. Repercutido menos soportado: ${euros(resultado)}`}
                />
              ) : (
                <AccionTrimestre id={t.id} nombre={t.nombre} accion="borrar" />
              )}
            </div>
          </div>
          <dl className="cuenta-iva">
            <div>
              <dt>IVA repercutido</dt>
              <dd>{euros(repercutido)}</dd>
            </div>
            <div className="menos">
              <dt>IVA soportado</dt>
              <dd>{euros(soportado)}</dd>
            </div>
            <div className="igual">
              <dt>{queHacer}</dt>
              <dd>{euros(Math.abs(resultado))}</dd>
            </div>
          </dl>
          <p className="plazo">
            {!cerrado && <b>{cuenta303(t, hoyEnMadrid())}.</b>} Se presenta{" "}
            {plazo303(t)}.
          </p>
        </div>
      </section>

      <div className="ancho pagina sube">
        {cerrado ? (
          <Finalizado t={t} hayAbierto={abiertos[0]} />
        ) : (
          <Subir trimestreId={t.id} gratis={lectorActivo() === "local"} />
        )}

        {pendientes.length > 0 && (
          <section aria-labelledby="t-pendientes">
            <h2 id="t-pendientes">
              Por revisar <span className="cuenta">{pendientes.length}</span>
            </h2>
            <ul className="hoja pendientes">
              {pendientes.map((f) => (
                <Pendiente key={f.id} f={f} />
              ))}
            </ul>
          </section>
        )}

        <section aria-labelledby="t-excel">
          <div className="titulo-seccion">
            <h2 id="t-excel">Excel del trimestre</h2>
            <a
              className="boton suave"
              href={`/api/trimestres/${t.id}/excel`}
              download
            >
              <Download size={18} aria-hidden /> Descargar Excel
            </a>
          </div>
          <Libro key={nueva} facturas={importadas} nueva={nueva} />
        </section>
      </div>
    </>
  );
}

function Pendiente({ f }: { f: Factura }) {
  const { datos: d } = f;
  if (f.estado === "leyendo")
    return (
      <li className="leyendo">
        <LoaderCircle size={20} className="gira" aria-hidden />
        <div>
          <b>{f.archivoNombre}</b>
          <span>Leyendo los datos…</span>
        </div>
      </li>
    );
  const fallo = f.estado === "error";
  return (
    <li>
      {fallo ? (
        <CircleAlert size={20} className="rojo" aria-hidden />
      ) : (
        <i className="punto" aria-hidden />
      )}
      <div>
        <b>{fallo ? f.archivoNombre : d.nombre || f.archivoNombre}</b>
        <span>
          {fallo
            ? f.error
            : `${d.tipo === "emitida" ? "Emitida" : "Recibida"}, factura ${d.numero || "sin número"}`}
        </span>
      </div>
      {!fallo && d.total !== null && (
        <span className="importe">{euros(d.total)}</span>
      )}
      <Link
        className="boton pequeno"
        href={`/factura/${f.id}`}
        aria-label={`Revisar ${d.nombre || f.archivoNombre}`}
      >
        Revisar
      </Link>
    </li>
  );
}

function Finalizado({
  t,
  hayAbierto,
}: {
  t: Trimestre;
  hayAbierto?: Trimestre;
}) {
  const archivos = contenidoCarpeta(t).map((a) => a.nombre);
  return (
    <section className="hoja finalizado" aria-label="Carpeta del trimestre">
      <Carpeta nombre={t.carpeta ?? t.nombre} archivos={archivos} />
      <div className="fila-botones">
        <a
          className="boton azul"
          href={`/api/trimestres/${t.id}/carpeta`}
          download
        >
          <FolderDown size={20} aria-hidden /> Descargar carpeta
        </a>
        {hayAbierto ? (
          <Link className="boton suave" href={`/trimestre/${hayAbierto.id}`}>
            Ir a {hayAbierto.nombre}
          </Link>
        ) : (
          <NuevoTrimestre propuesto={periodoPropuesto()} clase="boton suave" />
        )}
      </div>
    </section>
  );
}
