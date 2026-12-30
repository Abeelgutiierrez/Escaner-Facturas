import { ArrowRight, Download } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Anios } from "@/components/anios";
import { AccionTrimestre } from "@/components/cerrar-trimestre";
import { Libro } from "@/components/libro";
import { Talonario } from "@/components/talonario";
import { CuentaIva } from "@/components/tira";
import { pendiente } from "@/domain/factura";
import { euros } from "@/domain/dinero";
import { totales } from "@/domain/libro";
import {
  cuenta303,
  fechaCorta,
  hoyEnMadrid,
  plazo303,
} from "@/domain/trimestre";
import { nombreExcel } from "@/server/carpeta";
import { facturasDe } from "@/server/facturas";
import { exigirSesion } from "@/server/sesion";
import { talonario } from "@/server/talonario";
import { listarTrimestres } from "@/server/trimestres";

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
  const pendientes = facturas.filter(pendiente);
  const guardadas = facturas.filter((f) => f.estado === "importada");
  const anuladas = facturas.filter((f) => f.estado === "anulada");
  const primera = pendientes.find((f) => f.estado !== "leyendo");
  const cerrado = t.estado === "cerrado";
  const { repercutido, soportado, resultado } = totales(facturas);
  const { anios, matrices } = talonario(
    trimestres,
    t,
    "/trimestre/",
    (x) => totales(facturasDe(x.id)).resultado,
  );

  return (
    <>
      <section className="franja">
        <div className="ancho">
          <div className="franja-titulo">
            <h1>{t.nombre}</h1>
            {cerrado && (
              <span className="sello">
                {t.enviado ? "Enviado" : "Finalizado"}
              </span>
            )}
            <Anios actual={t.anio} anios={anios} base="/registro" />
          </div>
          <CuentaIva cobrado={repercutido} pagado={soportado} />
          <p className="plazo">
            {t.enviado ? (
              <>
                <b>Presentado.</b> Lo marcaste como enviado el{" "}
                {fechaCorta(hoyEnMadrid(new Date(t.enviado)))}.
              </>
            ) : (
              <>
                Modelo 303: se presenta {plazo303(t)}.{" "}
                <b>{cuenta303(t, hoyEnMadrid())}.</b>
              </>
            )}
          </p>
          <Talonario matrices={matrices} base="/trimestre/" />
        </div>
      </section>

      <div className="ancho pagina">
        <section className="guardado" aria-labelledby="t-guardado">
          <h2 id="t-guardado">Dónde está guardado</h2>
          <ul>
            <li>
              <span className="objeto excel" aria-hidden>
                <i />
              </span>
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
                <span className="objeto carpeta" aria-hidden>
                  <i />
                  <i />
                  <b />
                </span>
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
          {anuladas.length > 0 && (
            <p className="nota">
              Anuladas, no cuentan:{" "}
              {anuladas.map((f, i) => (
                <span key={f.id}>
                  {i > 0 && ", "}
                  <Link href={`/factura/${f.id}`}>{f.datos.numero}</Link>
                </span>
              ))}
              .
            </p>
          )}
        </section>

        <section className="cierre" aria-label="Cierre del trimestre">
          <p>
            {t.enviado
              ? "Este trimestre está en Hacienda y no se puede tocar: solo consultarlo y descargarlo."
              : cerrado
                ? "Trimestre finalizado. Cuando lo hayas presentado en Hacienda, márcalo como enviado."
                : facturas.length
                  ? "¿Has terminado este trimestre? Finalízalo para que nada cambie."
                  : "Este trimestre está vacío."}
          </p>
          {!t.enviado && (
            <div className="fila-botones">
              {cerrado && (
                <AccionTrimestre
                  id={t.id}
                  nombre={t.nombre}
                  accion="enviar"
                  devolucion={t.numero === 4 && resultado < 0}
                />
              )}
              <AccionTrimestre
                id={t.id}
                nombre={t.nombre}
                accion={
                  cerrado ? "reabrir" : facturas.length ? "finalizar" : "borrar"
                }
                pendientes={pendientes.length}
                resultado={`${cuantas(guardadas.length)}. Cobrado menos pagado: ${euros(resultado)}`}
              />
            </div>
          )}
        </section>
      </div>
    </>
  );
}
