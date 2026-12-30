"use client";
import { FolderCheck, RotateCcw, Stamp, Trash2 } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { api, mensaje } from "@/lib/api";
import { Dialogo } from "./dialogo";

type Accion = "finalizar" | "reabrir" | "borrar" | "enviar";

/** Finalizar, enviar, reabrir o borrar un trimestre, siempre con confirmación. */
export function AccionTrimestre({
  id,
  nombre,
  accion,
  pendientes = 0,
  resultado,
  devolucion = false,
}: {
  id: number;
  nombre: string;
  accion: Accion;
  pendientes?: number;
  resultado?: string;
  /** Cuarto trimestre a favor: se pregunta si se ha pedido el dinero de vuelta. */
  devolucion?: boolean;
}) {
  const router = useRouter();
  const [abierto, setAbierto] = useState(false);
  const [valor, setValor] = useState(nombre);
  const [pedida, setPedida] = useState(false);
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
    enviar: {
      boton: "Marcar como enviado",
      titulo: "¿Ya lo has presentado?",
      si: "Sí, está enviado",
      Icono: Stamp,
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
        router.push("/registro");
      } else
        await api(
          "POST",
          `trimestres/${id}/${accion}`,
          accion === "finalizar"
            ? { nombre: valor }
            : accion === "enviar"
              ? { devolucion: pedida }
              : undefined,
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
        className={accion === "enviar" ? "boton azul" : "boton suave"}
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
                ? "Queda 1 factura por comprobar."
                : `Quedan ${pendientes} facturas por comprobar.`}{" "}
              Guárdalas o bórralas y vuelve a finalizar.
            </p>
            <footer>
              <Link className="boton" href="/">
                Ver las pendientes
              </Link>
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
                volver a finalizarlo. Si ya has presentado sus impuestos, no lo
                reabras: márcalo como enviado.
              </p>
            )}
            {accion === "enviar" && (
              <>
                <p>
                  Márcalo solo si ya has presentado los impuestos de «{nombre}».
                </p>
                <p className="cinta">
                  Es para siempre. No podrás añadir, corregir ni borrar
                  facturas, ni volver a abrirlo.
                </p>
                {devolucion && (
                  <label className="casilla-si">
                    <input
                      type="checkbox"
                      checked={pedida}
                      onChange={(e) => setPedida(e.target.checked)}
                    />
                    <span>
                      He pedido que me devuelvan el IVA a mi favor
                      <small>
                        Si no la marcas, se restará en el siguiente trimestre.
                      </small>
                    </span>
                  </label>
                )}
              </>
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
              <button
                className={accion === "enviar" ? "boton azul" : "boton"}
                disabled={enviando}
              >
                {textos.si}
              </button>
            </footer>
          </form>
        )}
      </Dialogo>
    </>
  );
}
