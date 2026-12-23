import { ArrowRight, CircleCheck } from "lucide-react";
import { ViewTransition } from "react";
import Link from "next/link";
import { Maquina } from "@/components/maquina";
import { NuevoTrimestre } from "@/components/nuevo-trimestre";
import { Refrescar } from "@/components/refrescar";
import { Subir } from "@/components/subir";
import { euros } from "@/domain/dinero";
import { totalCalculado, type Factura } from "@/domain/factura";
import { ivaDe, SITIO } from "@/domain/libro";
import { fechaCorta } from "@/domain/trimestre";
import { facturasDe } from "@/server/facturas";
import { exigirSesion } from "@/server/sesion";
import {
  listarTrimestres,
  periodoPropuesto,
  trimestreActual,
} from "@/server/trimestres";

/** Añadir facturas: lo primero que se ve y casi lo único que hay que hacer. */
export default async function Anadir({
  searchParams,
}: {
  searchParams: Promise<{ guardada?: string }>;
}) {
  await exigirSesion();
  const { guardada } = await searchParams;
  const trimestres = listarTrimestres();
  const actual = trimestreActual();
  const nombres = new Map(trimestres.map((t) => [t.id, t.nombre]));
  const todas = trimestres.flatMap((t) => facturasDe(t.id));
  const pendientes = todas.filter((f) => f.estado !== "importada");
  const listas = pendientes.filter((f) => f.estado !== "leyendo");
  const ultimas = todas
    .filter((f) => f.estado === "importada")
    .sort((a, b) => (b.importada ?? "").localeCompare(a.importada ?? ""))
    .slice(0, 3);
  const recien = todas.find(
    (f) => f.id === guardada && f.estado === "importada",
  );
  const donde = (f: Factura) =>
    `${SITIO[f.datos.tipo]}, ${nombres.get(f.trimestreId)}`;

  return (
    <>
      {pendientes.some((f) => f.estado === "leyendo") && <Refrescar />}
      {actual ? (
        <Subir
          trimestreId={actual.id}
          ticket={<TicketSalida f={recien ?? ultimas[0]} />}
        />
      ) : (
        <section className="campo-azul">
          <div className="ancho subir-dentro">
            <div className="subir-texto">
              <h1>Empieza un trimestre</h1>
              <p>
                Los anteriores están cerrados. Crea el siguiente para añadir
                facturas.
              </p>
              <div>
                <NuevoTrimestre propuesto={periodoPropuesto()} />
              </div>
            </div>
            <div className="escena">
              <Maquina estado="quieta">
                <TicketSalida f={ultimas[0]} />
              </Maquina>
            </div>
          </div>
        </section>
      )}
      <div className="ancho pagina">
        {recien && (
          <p className="hecha" role="status">
            <CircleCheck size={20} aria-hidden />
            <span>
              <b>Guardada.</b> {recien.datos.nombre} está en {donde(recien)}.{" "}
              <Link
                href={`/trimestre/${recien.trimestreId}?nueva=${recien.id}`}
              >
                Verla en el registro
              </Link>
            </span>
          </p>
        )}

        {pendientes.length > 0 && (
          <section aria-labelledby="t-pendientes">
            <div className="titulo-seccion">
              <h2 id="t-pendientes">
                Por comprobar{" "}
                <span className="cuenta">{pendientes.length}</span>
              </h2>
              {listas.length > 1 && (
                <Link className="boton" href={`/factura/${listas[0].id}`}>
                  Comprobar todas <ArrowRight size={18} aria-hidden />
                </Link>
              )}
            </div>
            <ul className="pendientes">
              {pendientes.map((f) => (
                <Pendiente key={f.id} f={f} />
              ))}
            </ul>
          </section>
        )}

        {ultimas.length > 0 && (
          <section aria-labelledby="t-ultimas">
            <div className="titulo-seccion">
              <h2 id="t-ultimas">Últimas guardadas</h2>
              <Link className="enlace" href="/registro">
                Ver el registro
              </Link>
            </div>
            <ul className="lista">
              {ultimas.map((f) => (
                <li key={f.id}>
                  <Link href={`/factura/${f.id}`}>
                    <span>
                      <b>{f.datos.nombre}</b>
                      <small>{donde(f)}</small>
                    </span>
                    <span className="importe">
                      {euros(f.datos.total ?? totalCalculado(f.datos))}
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          </section>
        )}
      </div>
    </>
  );
}

/** Lo último guardado, tal como sale por la máquina. */
function TicketSalida({ f }: { f?: Factura }) {
  if (!f)
    return (
      <>
        <b>Tu factura, leída</b>
        <p>Nombre, fecha, IVA y total. Listo para tu Excel.</p>
      </>
    );
  const d = f.datos;
  return (
    <>
      <b>{d.nombre}</b>
      <p>
        <span>{SITIO[d.tipo]}</span>
        <span>{fechaCorta(d.fecha)}</span>
      </p>
      <p>
        <span>IVA</span>
        <span>{euros(ivaDe(f))}</span>
      </p>
      <strong>{euros(d.total ?? totalCalculado(d))}</strong>
      <span className="sello">Guardada</span>
    </>
  );
}

/** Una factura por comprobar, como un papel encima de la mesa. */
function Pendiente({ f }: { f: Factura }) {
  const { datos: d } = f;
  const foto = f.archivo && f.mime?.startsWith("image/");
  // El mismo nombre en su pantalla: la factura viaja de un sitio al otro.
  const papel = (
    <ViewTransition name={`factura-${f.id}`} share="factura" default="none">
      <span className="papel-foto" aria-hidden>
        {foto ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={`/api/facturas/${f.id}/documento`} alt="" loading="lazy" />
        ) : (
          <i className="factura-dibujo" />
        )}
      </span>
    </ViewTransition>
  );
  if (f.estado === "leyendo")
    return (
      <li className="papel dientes leyendo">
        {papel}
        <b>{f.archivoNombre}</b>
        <small>Leyendo los datos…</small>
      </li>
    );
  const fallo = f.estado === "error";
  return (
    <li>
      <Link className="papel dientes" href={`/factura/${f.id}`}>
        {papel}
        <b>{(!fallo && d.nombre) || f.archivoNombre}</b>
        <small className={fallo ? "rojo" : ""}>
          {fallo
            ? "No se ha podido leer. Ábrela para escribir los datos."
            : f.archivoNombre}
        </small>
        {!fallo && d.total !== null && (
          <span className="importe">{euros(d.total)}</span>
        )}
      </Link>
    </li>
  );
}
