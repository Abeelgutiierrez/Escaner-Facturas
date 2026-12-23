"use client";
import { FolderCheck, RotateCcw, Trash2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { api, mensaje } from "@/lib/api";
import { Dialogo } from "./dialogo";

type Accion = "finalizar" | "reabrir" | "borrar";

/** Finalizar, reabrir o borrar un trimestre, siempre con confirmación. */
export function AccionTrimestre({
  id,
  nombre,
  accion,
  pendientes = 0,
  resultado,
}: {
  id: number;
  nombre: string;
  accion: Accion;
  pendientes?: number;
  resultado?: string;
}) {
  const router = useRouter();
  const [abierto, setAbierto] = useState(false);
  const [valor, setValor] = useState(nombre);
  const [error, setError] = useState("");
  const [enviando, setEnviando] = useState(false);
  const cerrar = () => setAbierto(false);
  const textos = {
    finalizar: {
      boton: "Finalizar trimestre",
      titulo: "Finalizar trimestre",
      si: "Finalizar trimestre",
      Icono: FolderCheck,
    },
    reabrir: {
      boton: "Reabrir para corregir",
      titulo: "Reabrir trimestre",
      si: "Reabrir trimestre",
      Icono: RotateCcw,
    },
    borrar: {
      boton: "Borrar trimestre",
      titulo: "Borrar trimestre",
      si: "Borrar trimestre",
      Icono: Trash2,
    },
  }[accion];
  const enviar = async (e: React.FormEvent) => {
    e.preventDefault();
    setEnviando(true);
    setError("");
    try {
      if (accion === "borrar") {
        await api("DELETE", `trimestres/${id}`);
        router.push("/archivo");
      } else
        await api(
          "POST",
          `trimestres/${id}/${accion}`,
          accion === "finalizar" ? { nombre: valor } : undefined,
        );
      cerrar();
      router.refresh();
    } catch (x) {
      setError(mensaje(x));
    }
    setEnviando(false);
  };
  return (
    <>
      <button
        type="button"
        className={accion === "finalizar" ? "boton claro" : "boton contorno"}
        onClick={() => {
          setValor(nombre);
          setError("");
          setAbierto(true);
        }}
      >
        <textos.Icono size={18} aria-hidden /> {textos.boton}
      </button>
      <Dialogo abierto={abierto} alCerrar={cerrar} titulo={textos.titulo}>
        {accion === "finalizar" && pendientes > 0 ? (
          <form method="dialog">
            <p>
              {pendientes === 1
                ? "Queda 1 factura sin revisar."
                : `Quedan ${pendientes} facturas sin revisar.`}{" "}
              Impórtalas o descártalas y vuelve a finalizar.
            </p>
            <footer>
              <button type="button" className="boton" onClick={cerrar}>
                Ver las pendientes
              </button>
            </footer>
          </form>
        ) : (
          <form onSubmit={enviar}>
            {accion === "finalizar" && (
              <>
                <p>
                  Se creará una carpeta con el Excel y todas las facturas. Este
                  trimestre quedará bloqueado; podrás reabrirlo si hace falta.
                </p>
                <label className="campo">
                  Nombre de la carpeta
                  <input
                    value={valor}
                    onChange={(e) => setValor(e.target.value)}
                    required
                    maxLength={80}
                  />
                </label>
                {resultado && <p className="nota">{resultado}</p>}
              </>
            )}
            {accion === "reabrir" && (
              <p>
                Podrás cambiar sus facturas. La carpeta se creará de nuevo al
                volver a finalizarlo. Si ya has presentado el modelo 303,
                consulta antes con tu gestoría.
              </p>
            )}
            {accion === "borrar" && (
              <p>«{nombre}» no tiene facturas. Se borrará por completo.</p>
            )}
            {error && (
              <p className="error" role="alert">
                {error}
              </p>
            )}
            <footer>
              <button type="button" className="boton suave" onClick={cerrar}>
                Cancelar
              </button>
              <button className="boton" disabled={enviando}>
                {textos.si}
              </button>
            </footer>
          </form>
        )}
      </Dialogo>
    </>
  );
}
