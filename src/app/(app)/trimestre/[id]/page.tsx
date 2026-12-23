import {
  ArrowRight,
  Download,
  FileSpreadsheet,
  FolderArchive,
} from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { AccionTrimestre } from "@/components/cerrar-trimestre";
import { Libro } from "@/components/libro";
import { NuevoTrimestre } from "@/components/nuevo-trimestre";
import { OtroTrimestre } from "@/components/otro-trimestre";
import { euros } from "@/domain/dinero";
import { totales } from "@/domain/libro";
import { cuenta303, hoyEnMadrid, plazo303 } from "@/domain/trimestre";
import { nombreExcel } from "@/server/carpeta";
import { facturasDe } from "@/server/facturas";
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
const cuantas = (n: number) => (n === 1 ? "1 factura" : `${n} facturas`);

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  await exigirSesion();
  return { title: (await buscar(params))?.nombre };
}

/** El registro: cuánto IVA llevas, dónde está guardado y qué facturas hay. */
export default async function PaginaTrimestre({ params, searchParams }: Props) {
  await exigirSesion();
  const t = await buscar(params);
  if (!t) notFound();
  const { nueva } = await searchParams;
  const trimestres = listarTrimestres();
  const facturas = facturasDe(t.id);
  const pendientes = facturas.filter((f) => f.estado !== "importada");
  const guardadas = facturas.filter((f) => f.estado === "importada");
  const primera = pendientes.find((f) => f.estado !== "leyendo");
  const cerrado = t.estado === "cerrado";
  const { repercutido, soportado, resultado } = totales(facturas);

  return (
    <>
      <section className="franja">
        <div className="ancho medio">
          <div className="franja-titulo">
            <h1>{t.nombre}</h1>
            {trimestres.length > 1 && (
              <OtroTrimestre
                trimestres={trimestres
                  .filter((x) => x.id !== t.id)
                  .map(({ id, nombre }) => ({ id, nombre }))}
              />
            )}
          </div>
          <dl className="cuenta-iva">
            <div>
              <dt>IVA que has cobrado</dt>
              <dd>{euros(repercutido)}</dd>
            </div>
            <div className="menos">
              <dt>IVA que has pagado</dt>
              <dd>{euros(soportado)}</dd>
            </div>
            <div className="igual">
              <dt>
                {resultado < 0
                  ? "A tu favor en Hacienda"
                  : "A pagar a Hacienda"}
              </dt>
              <dd>{euros(Math.abs(resultado))}</dd>
            </div>
          </dl>
          <p className="plazo">
            Modelo 303: se presenta {plazo303(t)}.
            {!cerrado && <b> {cuenta303(t, hoyEnMadrid())}.</b>}
          </p>
        </div>
      </section>

      <div className="ancho medio pagina sube">
        <section className="hoja guardado" aria-labelledby="t-guardado">
          <h2 id="t-guardado">Dónde está guardado</h2>
          <ul>
            <li>
              <FileSpreadsheet size={26} className="verde" aria-hidden />
              <div>
                <b>{nombreExcel(t)}</b>
                <small>
                  {guardadas.length
                    ? `El Excel, con ${cuantas(guardadas.length)}`
                    : "El Excel, todavía vacío"}
                </small>
              </div>
              <a
                className="boton suave"
                href={`/api/trimestres/${t.id}/excel`}
                download
                aria-label="Descargar el Excel"
              >
                <Download size={18} aria-hidden />
                <span>Descargar</span>
              </a>
            </li>
            {guardadas.length > 0 && (
              <li>
                <FolderArchive size={26} className="azul" aria-hidden />
                <div>
                  <b>{t.carpeta ?? t.nombre}</b>
                  <small>
                    La carpeta con el Excel y las facturas originales
                  </small>
                </div>
                <a
                  className="boton suave"
                  href={`/api/trimestres/${t.id}/carpeta`}
                  download
                  aria-label="Descargar la carpeta"
                >
                  <Download size={18} aria-hidden />
                  <span>Descargar</span>
                </a>
              </li>
            )}
          </ul>
        </section>

        {pendientes.length > 0 && (
          <p className="cinta">
            <span>
              {pendientes.length === 1
                ? "Falta 1 factura por comprobar. "
                : `Faltan ${pendientes.length} facturas por comprobar. `}
              No cuentan hasta que las guardes.
            </span>
            <Link href={primera ? `/factura/${primera.id}` : "/"}>
              Comprobar <ArrowRight size={16} aria-hidden />
            </Link>
          </p>
        )}

        <section aria-labelledby="t-facturas">
          <h2 id="t-facturas">Facturas guardadas</h2>
          <Libro key={nueva} facturas={guardadas} nueva={nueva} />
        </section>

        <section className="cierre" aria-label="Cierre del trimestre">
          <p>
            {cerrado
              ? "Trimestre finalizado: ya no se puede cambiar."
              : facturas.length
                ? "¿Has terminado este trimestre? Finalízalo para que nada cambie."
                : "Este trimestre está vacío."}
          </p>
          <div className="fila-botones">
            <AccionTrimestre
              id={t.id}
              nombre={t.nombre}
              accion={
                cerrado ? "reabrir" : facturas.length ? "finalizar" : "borrar"
              }
              pendientes={pendientes.length}
              resultado={`${cuantas(guardadas.length)}. Cobrado menos pagado: ${euros(resultado)}`}
            />
            <NuevoTrimestre
              propuesto={periodoPropuesto()}
              clase={cerrado ? "boton" : "boton suave"}
            />
          </div>
        </section>
      </div>
    </>
  );
}
