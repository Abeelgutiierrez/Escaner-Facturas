"use client";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import {
  claveIae,
  exencionDe,
  leerIae,
  SECCIONES,
  type Epigrafe,
  type Perfil,
} from "@/domain/actividad";
import { leerDecimal, paraCampo } from "@/domain/dinero";
import { api, mensaje } from "@/lib/api";

/** A qué se dedica el negocio y lo que Hacienda necesita saber de él. */
export function FormularioPerfil({ inicial }: { inicial: Perfil }) {
  const router = useRouter();
  const [p, setP] = useState(inicial);
  const [anterior, setAnterior] = useState(
    inicial.rendimientoAnterior === null
      ? ""
      : paraCampo(inicial.rendimientoAnterior),
  );
  const [compensar, setCompensar] = useState(
    inicial.compensar ? paraCampo(inicial.compensar) : "",
  );
  const [buscando, setBuscando] = useState(!inicial.iae);
  const [encontrados, setEncontrados] = useState<Epigrafe[] | null>(null);
  const [error, setError] = useState("");
  const [guardado, setGuardado] = useState(false);
  const [enviando, setEnviando] = useState(false);
  const cambiar = (x: Partial<Perfil>) => {
    setGuardado(false);
    setP((y) => ({ ...y, ...x }));
  };
  const consulta = p.actividad.trim();
  useEffect(() => {
    if (!buscando || consulta.length < 2) return;
    const corta = new AbortController();
    const espera = setTimeout(async () => {
      try {
        const r = await fetch(`/api/iae?q=${encodeURIComponent(consulta)}`, {
          signal: corta.signal,
        });
        if (r.ok) setEncontrados(await r.json());
      } catch {
        // Se ha seguido escribiendo o no hay conexión: vale la lista anterior.
      }
    }, 250);
    return () => {
      clearTimeout(espera);
      corta.abort();
    };
  }, [buscando, consulta]);
  const iae = leerIae(p.iae);
  const exencion = exencionDe(p.iae);
  const lista = consulta.length < 2 ? null : encontrados;
  return (
    <form
      onSubmit={async (e) => {
        e.preventDefault();
        setEnviando(true);
        setError("");
        try {
          await api("PUT", "perfil", {
            ...p,
            rendimientoAnterior: anterior.trim() ? leerDecimal(anterior) : null,
            compensar: leerDecimal(compensar) ?? 0,
          });
          setGuardado(true);
          router.refresh();
        } catch (x) {
          setError(mensaje(x));
        }
        setEnviando(false);
      }}
    >
      <label className="campo">
        ¿A qué te dedicas?
        <input
          value={p.actividad}
          maxLength={120}
          placeholder="Profesora de inglés, electricista, estilista…"
          onChange={(e) => {
            cambiar({ actividad: e.target.value });
            setBuscando(true);
          }}
        />
        <small>
          Según tu actividad cambia lo que puedes deducir y si llevas IVA.
        </small>
      </label>
      {iae && (
        <div className="epigrafe">
          <b>{iae.codigo}</b>
          <span>
            {p.iaeNombre}
            <small>
              Tu epígrafe del IAE. Actividad{" "}
              {SECCIONES[iae.seccion as 1 | 2 | 3].toLowerCase()}
            </small>
          </span>
          {!buscando && (
            <button
              type="button"
              className="enlace"
              onClick={() => setBuscando(true)}
            >
              Cambiar
            </button>
          )}
        </div>
      )}
      {buscando && lista && (
        <fieldset className="epigrafes">
          <legend>
            {lista.length
              ? "Elige tu epígrafe del IAE. Es el de tu alta en Hacienda, el modelo 036."
              : "No sale ninguno. Prueba con otra palabra o con el número de epígrafe."}
          </legend>
          {lista.map((x) => (
            <button
              key={claveIae(x)}
              type="button"
              aria-pressed={claveIae(x) === p.iae}
              onClick={() => {
                cambiar({
                  iae: claveIae(x),
                  iaeNombre: x.nombre,
                  // Se propone la exención que suele tocar; se puede quitar.
                  exenta: exencionDe(claveIae(x)) !== null,
                });
                setBuscando(false);
              }}
            >
              <b>{x.codigo}</b>
              <span>
                {x.nombre}
                <small>{SECCIONES[x.seccion]}</small>
              </span>
            </button>
          ))}
        </fieldset>
      )}
      <label className="casilla-si">
        <input
          type="checkbox"
          checked={p.exenta}
          onChange={(e) => cambiar({ exenta: e.target.checked })}
        />
        <span>
          Mi actividad está exenta de IVA
          <small>
            {exencion ? (
              <>
                {exencion.motivo}{" "}
                <a href={exencion.norma.url} target="_blank" rel="noreferrer">
                  {exencion.norma.ley}, {exencion.norma.texto}
                </a>
                .
              </>
            ) : (
              "No cobras IVA ni deduces el de tus gastos. Con tu actividad no suele pasar."
            )}
          </small>
        </span>
      </label>
      <label className="casilla-si">
        <input
          type="checkbox"
          checked={p.simplificada}
          onChange={(e) => cambiar({ simplificada: e.target.checked })}
        />
        <span>
          Estoy en estimación directa simplificada
          <small>
            Es lo habitual. Suma un 5 % de gastos sin factura, hasta 2.000 € al
            año.
          </small>
        </span>
      </label>
      <div className="dos-campos iguales">
        <label className="campo">
          Fecha de alta
          <input
            type="date"
            value={p.alta}
            onChange={(e) => cambiar({ alta: e.target.value })}
          />
        </label>
        <label className="campo">
          Lo que ganaste el año pasado
          <input
            inputMode="decimal"
            placeholder="0,00"
            value={anterior}
            onChange={(e) => {
              setGuardado(false);
              setAnterior(e.target.value);
            }}
          />
          <small>Ingresos menos gastos. Si no trabajabas, 0.</small>
        </label>
        <label className="campo">
          Casa que usas para trabajar, en %
          <input
            type="number"
            min={0}
            max={100}
            value={p.casa || ""}
            placeholder="0"
            onChange={(e) =>
              cambiar({
                casa: Math.min(100, Math.max(0, Number(e.target.value) | 0)),
              })
            }
          />
          <small>
            Metros para trabajar entre metros de la casa. Si tienes local, 0.
          </small>
        </label>
        <label className="campo">
          IVA a tu favor de antes
          <input
            inputMode="decimal"
            placeholder="0,00"
            value={compensar}
            onChange={(e) => {
              setGuardado(false);
              setCompensar(e.target.value);
            }}
          />
          <small>El que quedó por compensar antes de usar esto.</small>
        </label>
      </div>
      <label className="campo">
        ¿Tus clientes te retienen IRPF?
        <select
          value={p.retenciones}
          onChange={(e) =>
            cambiar({ retenciones: e.target.value as Perfil["retenciones"] })
          }
        >
          <option value="auto">Calcúlalo con mis facturas</option>
          <option value="si">Sí, en el 70 % de mis ingresos o más</option>
          <option value="no">No, o en menos del 70 %</option>
        </select>
        <small>Si te retienen casi todos, no hay que presentar el 130.</small>
      </label>
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
      <div className="fila-botones">
        <button className="boton" disabled={enviando}>
          Guardar actividad
        </button>
        {guardado && (
          <span className="bien" role="status">
            Actividad guardada
          </span>
        )}
      </div>
    </form>
  );
}
