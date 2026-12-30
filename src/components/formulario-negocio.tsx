"use client";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { nombrePropuesto, type Periodo } from "@/domain/trimestre";
import { api, mensaje } from "@/lib/api";
import { CampoPeriodo } from "./nuevo-trimestre";

/** Datos del negocio. Con `inicial` es la primera configuración y crea también el primer trimestre. */
export function FormularioNegocio({
  negocio,
  inicial,
}: {
  negocio: { nombre: string; nif: string; domicilio?: string; pago?: string };
  inicial?: Periodo;
}) {
  const router = useRouter();
  const [nombre, setNombre] = useState(negocio.nombre);
  const [nif, setNif] = useState(negocio.nif);
  const [domicilio, setDomicilio] = useState(negocio.domicilio ?? "");
  const [pago, setPago] = useState(negocio.pago ?? "");
  const [periodo, setPeriodo] = useState(inicial);
  const [otro, setOtro] = useState(false);
  const [error, setError] = useState("");
  const [guardado, setGuardado] = useState(false);
  const [enviando, setEnviando] = useState(false);
  return (
    <form
      onSubmit={async (e) => {
        e.preventDefault();
        setEnviando(true);
        setError("");
        setGuardado(false);
        try {
          await api("PUT", "negocio", {
            nombre,
            nif,
            periodo,
            ...(inicial ? {} : { domicilio, pago }),
          });
          if (inicial) router.push("/");
          else setGuardado(true);
          router.refresh();
        } catch (x) {
          setError(mensaje(x));
        }
        setEnviando(false);
      }}
    >
      <label className="campo">
        Nombre o razón social
        <input
          value={nombre}
          onChange={(e) => setNombre(e.target.value)}
          required
          maxLength={200}
          autoComplete="organization"
        />
      </label>
      <label className="campo">
        NIF
        <input
          value={nif}
          onChange={(e) => setNif(e.target.value)}
          required
          maxLength={20}
          autoCapitalize="characters"
          aria-describedby="ayuda-nif"
        />
        <small id="ayuda-nif">
          Con él sabemos si una factura la has emitido tú o la has recibido.
        </small>
      </label>
      {!inicial && (
        <>
          <label className="campo">
            Domicilio fiscal
            <input
              value={domicilio}
              onChange={(e) => setDomicilio(e.target.value)}
              maxLength={250}
              autoComplete="street-address"
              placeholder="Calle, número, código postal y ciudad"
            />
            <small>Obligatorio para hacer facturas.</small>
          </label>
          <label className="campo">
            Cómo te pagan
            <input
              value={pago}
              onChange={(e) => setPago(e.target.value)}
              maxLength={200}
              placeholder="Transferencia a tu número de cuenta"
            />
            <small>Sale al pie de tus facturas. Puedes dejarlo vacío.</small>
          </label>
        </>
      )}
      {periodo &&
        (otro ? (
          <CampoPeriodo periodo={periodo} alCambiar={setPeriodo} />
        ) : (
          <p>
            Empiezas en el <b>{nombrePropuesto(periodo).toLowerCase()}</b>.{" "}
            <button
              type="button"
              className="enlace"
              onClick={() => setOtro(true)}
            >
              Elegir otro
            </button>
          </p>
        ))}
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
      <div className="fila-botones">
        <button className="boton" disabled={enviando}>
          {inicial ? "Empezar" : "Guardar cambios"}
        </button>
        {guardado && (
          <span className="bien" role="status">
            Cambios guardados
          </span>
        )}
      </div>
    </form>
  );
}
