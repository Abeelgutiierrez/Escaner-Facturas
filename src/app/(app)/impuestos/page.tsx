import { ArrowRight, Download } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { Anios } from "@/components/anios";
import { Cifra } from "@/components/cifra";
import { Impreso } from "@/components/impreso";
import { TablaSaldos } from "@/components/saldos";
import { Talonario } from "@/components/talonario";
import { pendiente } from "@/domain/factura";
import { euros } from "@/domain/dinero";
import type { Modelos } from "@/domain/modelos";
import {
  cuenta303,
  fechaCorta,
  hoyEnMadrid,
  plazo303,
} from "@/domain/trimestre";
import { facturasDe } from "@/server/facturas";
import { esPremium, perfil } from "@/server/fiscal";
import { calcularModelos, saldos } from "@/server/impuestos";
import { exigirSesion } from "@/server/sesion";
import { talonario, trimestreDeAnio } from "@/server/talonario";
import { listarTrimestres } from "@/server/trimestres";

export const metadata: Metadata = { title: "Impuestos" };

/** Lo que hay que pagar. Un modelo a favor no resta de otro: cada uno va por su lado. */
const aPagar = (m: Modelos) =>
  Object.values(m).reduce(
    (s, x) => s + (x.toca ? Math.max(0, x.resultado) : 0),
    0,
  );

export default async function Impuestos({
  searchParams,
}: {
  searchParams: Promise<{ anio?: string; t?: string }>;
}) {
  await exigirSesion();
  if (!esPremium()) return <SoloPremium />;
  const { anio, t: id } = await searchParams;
  const todos = listarTrimestres();
  const t =
    todos.find((x) => x.id === Number(id)) ??
    trimestreDeAnio(todos, Number(anio) || undefined);
  if (!t) redirect("/");
  const calculados = calcularModelos();
  const modelos = calculados.get(t.id)!;
  const { anios, matrices } = talonario(todos, t, "/impuestos?t=", (x) =>
    aPagar(calculados.get(x.id)!),
  );
  // Primero, los que hay que presentar.
  const orden = [
    modelos["303"],
    modelos["130"],
    modelos["111"],
    modelos["115"],
  ].sort((a, b) => Number(b.toca) - Number(a.toca));
  const pagar = orden.filter((m) => m.toca && m.resultado > 0);
  const pendientes = facturasDe(t.id).filter(pendiente).length;
  return (
    <>
      <section className="franja">
        <div className="ancho">
          <div className="franja-titulo">
            <h1>Impuestos</h1>
            {t.enviado && <span className="sello">Enviado</span>}
            <Anios actual={t.anio} anios={anios} base="/impuestos" />
          </div>
          <div className="cuenta-iva">
            <dl>
              <div className="igual">
                <dt>
                  {pagar.length
                    ? `A pagar por el ${t.nombre.toLowerCase()}`
                    : `Nada que pagar por el ${t.nombre.toLowerCase()}`}
                </dt>
                <dd>
                  <Cifra texto={euros(aPagar(modelos))} />
                </dd>
              </div>
            </dl>
          </div>
          <p className="plazo">
            {t.enviado ? (
              <>
                <b>Presentado.</b> Lo marcaste como enviado el{" "}
                {fechaCorta(hoyEnMadrid(new Date(t.enviado)))}. Estas son las
                casillas de ese día.
              </>
            ) : (
              <>
                {pagar.length > 1 &&
                  `Son ${new Intl.ListFormat("es").format(
                    pagar.map((m) => `${euros(m.resultado)} del ${m.numero}`),
                  )}. `}
                Se presentan {plazo303(t)}.{" "}
                <b>{cuenta303(t, hoyEnMadrid())}.</b>
              </>
            )}
          </p>
          <Talonario matrices={matrices} base="/impuestos?t=" />
        </div>
      </section>
      <div className="ancho pagina">
        {!perfil().iae && (
          <p className="cinta">
            <span>
              Dinos a qué te dedicas. Sin eso no podemos saber qué puedes
              deducir ni qué modelos te tocan.
            </span>
            <Link href="/ajustes#actividad">
              Decirlo <ArrowRight size={16} aria-hidden />
            </Link>
          </p>
        )}
        {pendientes > 0 && (
          <p className="cinta">
            <span>
              {pendientes === 1
                ? "Falta 1 factura por comprobar"
                : `Faltan ${pendientes} facturas por comprobar`}
              . Hasta entonces, estas cuentas no son las definitivas.
            </span>
            <Link href="/">
              Comprobar <ArrowRight size={16} aria-hidden />
            </Link>
          </p>
        )}
        <section aria-labelledby="t-modelos">
          <h2 id="t-modelos">
            {t.enviado ? "Lo que se presentó" : "Lo que toca presentar"}
          </h2>
          {orden.map((m, i) => (
            <Impreso
              key={`${t.id}-${m.numero}`}
              m={m}
              abierto={i === 0 && m.toca}
              enviado={Boolean(t.enviado)}
            />
          ))}
        </section>
        <section aria-labelledby="t-saldos">
          <div className="titulo-seccion">
            <h2 id="t-saldos">Sumas y saldos de {t.anio}</h2>
            <a
              className="boton suave"
              href={`/api/anios/${t.anio}/saldos`}
              download
            >
              <Download size={18} aria-hidden /> Descargar el Excel
            </a>
          </div>
          <TablaSaldos s={saldos(t.anio)} anio={t.anio} />
        </section>
        <p className="nota">
          Esto prepara tus impuestos con las facturas que has guardado; no los
          presenta por ti. Es orientativo y no sustituye a un asesor fiscal.
        </p>
      </div>
    </>
  );
}

function SoloPremium() {
  return (
    <>
      <section className="franja">
        <div className="ancho">
          <h1>Impuestos</h1>
          <p className="grande">
            Con Premium ves cuánto toca pagar y qué poner en cada casilla.
          </p>
          <Link className="boton azul" href="/ajustes#plan">
            Ver los planes
          </Link>
        </div>
      </section>
      <div className="ancho pagina">
        <ul className="lista de-premium">
          {[
            [
              "303 y 130",
              "El IVA y el IRPF de cada trimestre, con las casillas numeradas como en el impreso.",
            ],
            [
              "111 y 115",
              "Las retenciones de los profesionales y del alquiler, para que no se te pase ninguna.",
            ],
            [
              "Gastos dudosos",
              "Antes de guardar un gasto que Hacienda podría rechazar, te avisa y decides.",
            ],
            [
              "Sumas y saldos",
              "Lo que ganas y lo que gastas, por clases y acumulado en el año.",
            ],
          ].map(([a, b]) => (
            <li key={a}>
              <b>{a}</b>
              <span>{b}</span>
            </li>
          ))}
        </ul>
      </div>
    </>
  );
}
