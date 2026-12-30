"use client";
import { Download, RefreshCw, ShieldCheck } from "lucide-react";
import { useRouter } from "next/navigation";
import { useRef, useState } from "react";
import { fechaCorta } from "@/domain/trimestre";
import { api, mensaje } from "@/lib/api";
import type { Certificado } from "@/server/certificado";
import { CampoContrasena } from "./contrasena";

/** Cargar el certificado digital, o ver el que hay y cambiarlo. */
export function FormularioCertificado({
  certificado: c,
  nif,
}: {
  certificado: Certificado | null;
  /** NIF del negocio, para avisar si el certificado es de otro. */
  nif: string;
}) {
  const router = useRouter();
  const formulario = useRef<HTMLFormElement>(null);
  const [cambiar, setCambiar] = useState(false);
  const [enviando, setEnviando] = useState(false);
  const [error, setError] = useState("");
  if (c && !cambiar)
    return (
      <>
        <p>
          Se envían con el certificado de <b>{c.titular || c.nif}</b>, que vale
          hasta el {fechaCorta(c.caduca.slice(0, 10))}.
        </p>
        {c.nif !== nif && (
          <p className="aviso">
            Está a nombre de otro NIF{c.nif && ` (${c.nif})`}. Solo sirve si esa
            persona te representa ante Hacienda.
          </p>
        )}
        <button
          type="button"
          className="boton suave"
          onClick={() => setCambiar(true)}
        >
          Cambiar el certificado
        </button>
      </>
    );
  return (
    <form
      ref={formulario}
      onSubmit={async (e) => {
        e.preventDefault();
        setEnviando(true);
        setError("");
        try {
          await api(
            "POST",
            "verifactu/certificado",
            new FormData(e.currentTarget),
          );
          setCambiar(false);
          router.refresh();
        } catch (x) {
          setError(mensaje(x));
        }
        setEnviando(false);
      }}
    >
      <label className="campo">
        Tu certificado digital
        <input
          type="file"
          name="archivo"
          accept=".p12,.pfx,application/x-pkcs12"
          required
        />
        <small>
          El mismo con el que entras en la web de Hacienda, en un archivo .p12 o
          .pfx con su clave privada.
        </small>
      </label>
      <CampoContrasena
        etiqueta="Contraseña del certificado"
        name="contrasena"
        autoComplete="off"
        ayuda="La que pusiste al exportarlo. Se usa ahora y no se guarda."
      />
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
      <div className="fila-botones">
        <button className="boton" disabled={enviando}>
          Cargar el certificado
        </button>
        {c && (
          <button
            type="button"
            className="enlace"
            onClick={() => setCambiar(false)}
          >
            Dejar el que hay
          </button>
        )}
      </div>
    </form>
  );
}

/** Comprobar que los registros están enteros, reintentar el envío y descargarlos. */
export function RegistrosHacienda({
  faltan,
  incidencia,
  desde,
  hasta,
}: {
  faltan: number;
  incidencia: boolean;
  desde: string;
  hasta: string;
}) {
  const router = useRouter();
  const [ocupado, setOcupado] = useState(false);
  const [bien, setBien] = useState("");
  const [error, setError] = useState("");
  const [de, setDe] = useState(desde);
  const [a, setA] = useState(hasta);
  const hacer = async (tarea: () => Promise<void>) => {
    setOcupado(true);
    setBien("");
    setError("");
    try {
      await tarea();
      router.refresh();
    } catch (e) {
      setError(mensaje(e));
    }
    setOcupado(false);
  };
  return (
    <>
      <div className="fila-botones">
        {faltan > 0 && incidencia && (
          <button
            type="button"
            className="boton azul"
            disabled={ocupado}
            onClick={() => hacer(() => api("POST", "verifactu/enviar"))}
          >
            <RefreshCw size={18} aria-hidden /> Enviar ahora
          </button>
        )}
        <button
          type="button"
          className="boton suave"
          disabled={ocupado}
          onClick={() =>
            hacer(async () => {
              const r = await api<{ total: number; malos: string[] }>(
                "POST",
                "verifactu/comprobar",
              );
              if (r.malos.length)
                setError(`Hay registros alterados: ${r.malos.join(", ")}.`);
              else
                setBien(
                  r.total === 1
                    ? "El registro está intacto"
                    : `Los ${r.total} registros están intactos`,
                );
            })
          }
        >
          <ShieldCheck size={18} aria-hidden /> Comprobar los registros
        </button>
      </div>
      {bien && (
        <p className="bien" role="status">
          {bien}
        </p>
      )}
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
      <div className="periodo-registros">
        <label className="campo">
          Desde
          <input
            type="date"
            value={de}
            max={a}
            onChange={(e) => setDe(e.target.value)}
          />
        </label>
        <label className="campo">
          Hasta
          <input
            type="date"
            value={a}
            min={de}
            onChange={(e) => setA(e.target.value)}
          />
        </label>
        <a
          className="boton suave"
          href={`/api/verifactu/registros?desde=${de}&hasta=${a}`}
          download
        >
          <Download size={18} aria-hidden /> Descargar registros
        </a>
      </div>
    </>
  );
}
