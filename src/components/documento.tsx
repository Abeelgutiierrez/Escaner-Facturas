"use client";
import { ExternalLink, ZoomIn, ZoomOut } from "lucide-react";
import { useState } from "react";

/** La factura original, junto a los datos que se están revisando. */
export function Documento({
  id,
  mime,
  nombre,
  leyendo = false,
}: {
  id: string;
  mime: string;
  nombre: string;
  /** Se está leyendo: la recorre un haz de luz. */
  leyendo?: boolean;
}) {
  const [ampliada, setAmpliada] = useState(false);
  const url = `/api/facturas/${id}/documento`;
  const pdf = mime === "application/pdf";
  return (
    <figure className={`documento ${leyendo ? "leyendo" : ""}`}>
      <figcaption>
        <span title={nombre}>{nombre}</span>
        {!pdf && (
          <button
            type="button"
            onClick={() => setAmpliada(!ampliada)}
            aria-pressed={ampliada}
          >
            {ampliada ? (
              <ZoomOut size={16} aria-hidden />
            ) : (
              <ZoomIn size={16} aria-hidden />
            )}
            {ampliada ? "Reducir" : "Ampliar"}
          </button>
        )}
        <a href={url} target="_blank" rel="noreferrer">
          <ExternalLink size={16} aria-hidden /> Abrir
        </a>
      </figcaption>
      {pdf ? (
        <iframe
          src={`${url}#toolbar=0&navpanes=0&view=FitH`}
          title={`Factura original: ${nombre}`}
        />
      ) : (
        <div
          className="lienzo"
          tabIndex={0}
          role="group"
          aria-label="Imagen de la factura"
        >
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={url}
            alt={`Factura original: ${nombre}`}
            className={ampliada ? "ampliada" : ""}
          />
        </div>
      )}
    </figure>
  );
}
