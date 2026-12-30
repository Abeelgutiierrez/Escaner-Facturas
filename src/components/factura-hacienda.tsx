"use client";
import { CircleAlert, CircleCheck, LoaderCircle } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { api, mensaje } from "@/lib/api";
import type { SituacionFactura } from "@/server/verifactu";
import { Dialogo } from "./dialogo";
import { Refrescar } from "./refrescar";

/** Cómo está en Hacienda una factura hecha aquí y qué se puede hacer con ella. */
export function FacturaHacienda({
  id,
  numero,
  situacion: s,
  anulada,
  espanol,
  puedeAnular,
}: {
  id: string;
  numero: string;
  situacion: SituacionFactura;
  anulada: boolean;
  /** El cliente tiene NIF español: puede no constar en el censo. */
  espanol: boolean;
  puedeAnular: boolean;
}) {
  const router = useRouter();
  const [abierto, setAbierto] = useState<"" | "anular" | "reenviar">("");
  const [noCensado, setNoCensado] = useState(false);
  const [enviando, setEnviando] = useState(false);
  const [error, setError] = useState("");
  const pendiente = s.estado === "pendiente";
  const mal = s.estado === "rechazado" || s.estado === "con_errores";
  const hacer = async (cuerpo: object) => {
    setEnviando(true);
    setError("");
    try {
      await api("POST", `facturas/${id}/verifactu`, cuerpo);
      setAbierto("");
      router.refresh();
    } catch (e) {
      setError(mensaje(e));
    }
    setEnviando(false);
  };
  const cerrar = () => {
    setAbierto("");
    setError("");
  };
  const frase = pendiente
    ? anulada
      ? "Enviando la anulación a Hacienda."
      : "Enviándose a Hacienda."
    : s.estado === "aceptado"
      ? anulada
        ? "Anulada también en Hacienda."
        : "Hacienda la tiene."
      : s.estado === "con_errores"
        ? "Hacienda la tiene, pero ha encontrado un error."
        : anulada
          ? "Hacienda no ha aceptado la anulación."
          : "Hacienda la ha rechazado.";
  const Icono = pendiente ? LoaderCircle : mal ? CircleAlert : CircleCheck;
  return (
    <div
      className={`en-hacienda ${mal ? "mal" : pendiente ? "" : "bien-hecha"}`}
    >
      {pendiente && <Refrescar cada={4000} />}
      <p role="status">
        <Icono size={20} aria-hidden className={pendiente ? "gira" : ""} />
        <b>{frase}</b>
      </p>
      {s.error && (
        <p>
          {s.error}
          {s.codigo && ` (código ${s.codigo})`}
        </p>
      )}
      {s.csv && !mal && <small>Justificante {s.csv}</small>}
      {s.entorno === "pruebas" && (
        <small>Enviada al entorno de pruebas: no tiene validez.</small>
      )}
      {(mal || puedeAnular) && !pendiente && (
        <div className="fila-botones">
          {mal && (
            <button
              type="button"
              className="boton"
              onClick={() => setAbierto("reenviar")}
            >
              Corregir y enviar
            </button>
          )}
          {puedeAnular && (
            <button
              type="button"
              className="enlace"
              onClick={() => setAbierto("anular")}
            >
              La hice por error
            </button>
          )}
        </div>
      )}
      <Dialogo
        abierto={abierto !== ""}
        alCerrar={cerrar}
        titulo={
          abierto === "anular"
            ? `Anular la ${numero}`
            : `Enviar otra vez la ${numero}`
        }
      >
        {abierto === "anular" ? (
          <>
            <p>
              Anúlala solo si no debió existir y no se la has dado a tu cliente.
              Dejará de contar en tus ingresos y su número no se volverá a usar.
            </p>
            <p>
              Si el cliente ya la tiene o hay que devolver dinero, rectifícala.
              Anular no se puede deshacer.
            </p>
          </>
        ) : (
          <>
            <p>
              La factura no cambia. Se vuelve a comunicar con tu nombre tal como
              está ahora en Ajustes.
            </p>
            {espanol && !anulada && (
              <label className="casilla-si">
                <input
                  type="checkbox"
                  checked={noCensado}
                  onChange={(e) => setNoCensado(e.target.checked)}
                />
                <span>
                  El NIF del cliente está bien, pero Hacienda no lo conoce
                </span>
              </label>
            )}
            <p className="nota">
              Si lo que está mal es la propia factura, como el NIF del cliente o
              el importe, haz una rectificativa.
            </p>
          </>
        )}
        {error && (
          <p className="error" role="alert">
            {error}
          </p>
        )}
        <footer>
          <button type="button" className="boton suave" onClick={cerrar}>
            Dejarla como está
          </button>
          <button
            type="button"
            className={abierto === "anular" ? "boton rojo" : "boton azul"}
            disabled={enviando}
            onClick={() =>
              hacer(
                abierto === "anular"
                  ? { accion: "anular" }
                  : { accion: "reenviar", noCensado },
              )
            }
          >
            {abierto === "anular" ? "Sí, anularla" : "Enviar otra vez"}
          </button>
        </footer>
      </Dialogo>
    </div>
  );
}
