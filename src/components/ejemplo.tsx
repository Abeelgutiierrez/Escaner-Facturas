"use client";
import { LoaderCircle, Sparkles } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { api, mensaje } from "@/lib/api";
import { Dialogo } from "./dialogo";

/** Carga el negocio de ejemplo en una instalación sin estrenar. */
export function VerEjemplo() {
  const router = useRouter();
  const [cargando, setCargando] = useState(false);
  const [error, setError] = useState("");
  return (
    <div className="probar">
      <div>
        <b>¿Prefieres verla antes con datos?</b>
        <p>
          Abre un negocio inventado con tres trimestres. Lo borras con un botón.
        </p>
      </div>
      <button
        type="button"
        className="boton suave"
        disabled={cargando}
        onClick={async () => {
          setCargando(true);
          setError("");
          try {
            await api("POST", "ejemplo");
            router.push("/");
            router.refresh();
          } catch (e) {
            setError(mensaje(e));
            setCargando(false);
          }
        }}
      >
        {cargando ? (
          <LoaderCircle size={18} className="gira" aria-hidden />
        ) : (
          <Sparkles size={18} aria-hidden />
        )}
        {cargando ? "Preparando…" : "Ver un ejemplo"}
      </button>
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
    </div>
  );
}

/** Aviso permanente mientras se está en el ejemplo, con la salida a mano. */
export function BarraEjemplo() {
  const router = useRouter();
  const [abierto, setAbierto] = useState(false);
  const [enviando, setEnviando] = useState(false);
  const [error, setError] = useState("");
  const cerrar = () => setAbierto(false);
  return (
    <div className="demo">
      <p>
        <b>Negocio de ejemplo.</b> Los datos son inventados: prueba lo que
        quieras.
      </p>
      <button type="button" onClick={() => setAbierto(true)}>
        Empezar con mi negocio
      </button>
      <Dialogo
        abierto={abierto}
        alCerrar={cerrar}
        titulo="Empezar con mi negocio"
      >
        <p>
          Se borrará todo el ejemplo, también las facturas que hayas subido
          mientras probabas. No se puede deshacer. Tu contraseña no cambia.
        </p>
        {error && (
          <p className="error" role="alert">
            {error}
          </p>
        )}
        <footer>
          <button type="button" className="boton suave" onClick={cerrar}>
            Seguir probando
          </button>
          <button
            type="button"
            className="boton"
            disabled={enviando}
            onClick={async () => {
              setEnviando(true);
              try {
                await api("DELETE", "ejemplo");
                router.push("/inicio");
                router.refresh();
              } catch (e) {
                setError(mensaje(e));
                setEnviando(false);
              }
            }}
          >
            Borrar el ejemplo y empezar
          </button>
        </footer>
      </Dialogo>
    </div>
  );
}
