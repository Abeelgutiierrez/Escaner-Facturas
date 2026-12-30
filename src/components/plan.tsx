"use client";
import { Check } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { api, mensaje } from "@/lib/api";

const PLANES = [
  {
    clave: "basico",
    nombre: "Básico",
    para: "Para darle todo hecho a tu gestoría.",
    trae: [
      "Leer facturas con foto o PDF",
      "Registro, Excel y carpeta de cada trimestre",
      "Hacer facturas y guardar clientes",
    ],
  },
  {
    clave: "premium",
    nombre: "Premium",
    para: "Para prepararte tú los impuestos.",
    trae: [
      "Todo lo del Básico",
      "Modelos 303, 130, 111 y 115, casilla a casilla",
      "Aviso de los gastos que Hacienda podría rechazar",
      "Sumas y saldos de todo el año",
    ],
  },
] as const;

/** Los dos planes, como dos tiques. El cobro todavía no existe: el cambio es inmediato. */
export function ElegirPlan({
  plan,
  fijado,
}: {
  plan: "basico" | "premium";
  /** Lo decide quien instaló la aplicación. */
  fijado: boolean;
}) {
  const router = useRouter();
  const [enviando, setEnviando] = useState(false);
  const [error, setError] = useState("");
  return (
    <>
      <div className="planes">
        {PLANES.map((p) => (
          <div
            key={p.clave}
            className={`hoja dientes plan ${plan === p.clave ? "tuyo" : ""}`}
          >
            <h3>{p.nombre}</h3>
            <p>{p.para}</p>
            <ul>
              {p.trae.map((x) => (
                <li key={x}>
                  <Check size={17} aria-hidden /> {x}
                </li>
              ))}
            </ul>
            {plan === p.clave ? (
              <span className="sello">Tu plan</span>
            ) : (
              !fijado && (
                <button
                  type="button"
                  className={`boton ${p.clave === "premium" ? "azul" : "suave"}`}
                  disabled={enviando}
                  onClick={async () => {
                    setEnviando(true);
                    setError("");
                    try {
                      await api("PUT", "plan", { plan: p.clave });
                      router.refresh();
                    } catch (e) {
                      setError(mensaje(e));
                    }
                    setEnviando(false);
                  }}
                >
                  Pasar a {p.nombre}
                </button>
              )
            )}
          </div>
        ))}
      </div>
      <p className="nota">
        {fijado
          ? "El plan lo fija quien instaló la aplicación."
          : "Puedes cambiar cuando quieras y no se borra nada. Aún no se cobra desde aquí."}
      </p>
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
    </>
  );
}
