import {
  ArrowRight,
  CircleAlert,
  CircleCheck,
  LoaderCircle,
} from "lucide-react";
import Link from "next/link";
import { NuevoTrimestre } from "@/components/nuevo-trimestre";
import { Refrescar } from "@/components/refrescar";
import { Subir } from "@/components/subir";
import { euros } from "@/domain/dinero";
import { totalCalculado, type Factura } from "@/domain/factura";
import { SITIO } from "@/domain/libro";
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
      <section className="franja portico">
        <div className="ancho medio">
          <h1>{actual ? "Añade una factura" : "Empieza un trimestre"}</h1>
          <p>
            {actual
              ? "Se lee sola. Tú solo dices si está bien."
              : "Los anteriores están cerrados. Crea el siguiente para añadir facturas."}
          </p>
        </div>
      </section>
      <div className="ancho medio pagina sube">
        {actual ? (
          <Subir trimestreId={actual.id} />
        ) : (
          <div className="hoja empezar">
            <NuevoTrimestre propuesto={periodoPropuesto()} />
          </div>
        )}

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
            <ul className="hoja lista pendientes">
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
            <ul className="hoja lista">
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

function Pendiente({ f }: { f: Factura }) {
  const { datos: d } = f;
  if (f.estado === "leyendo")
    return (
      <li className="leyendo">
        <span>
          <b>{f.archivoNombre}</b>
          <small>Leyendo los datos…</small>
        </span>
        <LoaderCircle size={20} className="gira" aria-hidden />
      </li>
    );
  const fallo = f.estado === "error";
  return (
    <li>
      <Link href={`/factura/${f.id}`}>
        <span>
          <b>{(!fallo && d.nombre) || f.archivoNombre}</b>
          <small className={fallo ? "rojo" : ""}>
            {fallo
              ? "No se ha podido leer. Ábrela para escribir los datos."
              : f.archivoNombre}
          </small>
        </span>
        {fallo ? (
          <CircleAlert size={20} className="rojo" aria-hidden />
        ) : (
          d.total !== null && <span className="importe">{euros(d.total)}</span>
        )}
      </Link>
    </li>
  );
}
