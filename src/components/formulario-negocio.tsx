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
  negocio: { nombre: string; nif: string };
  inicial?: Periodo;
}) {
  const router = useRouter();
  const [nombre, setNombre] = useState(negocio.nombre);
  const [nif, setNif] = useState(negocio.nif);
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
          await api("PUT", "negocio", { nombre, nif, periodo });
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
