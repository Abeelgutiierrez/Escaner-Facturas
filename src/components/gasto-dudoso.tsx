import type { Duda, Reparto } from "@/domain/gastos";
import { Dialogo } from "./dialogo";

/** Aviso antes de guardar un gasto que Hacienda podría discutir. Decide la persona. */
export function GastoDudoso({
  duda,
  exenta,
  nombre,
  alElegir,
  alCerrar,
}: {
  duda: Duda | null;
  /** Con la actividad exenta no se deduce IVA de nada. */
  exenta: boolean;
  nombre: string;
  alElegir: (r: Reparto) => void;
  alCerrar: () => void;
}) {
  return (
    <Dialogo
      abierto={duda !== null}
      alCerrar={alCerrar}
      titulo={duda?.titulo ?? ""}
    >
      {duda && (
        <>
          <p>
            <b>{nombre}.</b> {duda.motivo}
          </p>
          <ul className="opciones">
            {duda.opciones.map((o) => (
              <li key={o.texto}>
                <button
                  type="button"
                  onClick={() =>
                    alElegir({ iva: exenta ? 0 : o.iva, renta: o.renta })
                  }
                >
                  <b>{o.texto}</b>
                  <small>
                    {exenta
                      ? `Cuenta el ${o.renta} % en el IRPF. El IVA no se deduce porque tu actividad está exenta.`
                      : o.detalle}
                  </small>
                </button>
              </li>
            ))}
          </ul>
          <p className="nota fuentes">
            Es una orientación: si dudas, pregunta a un asesor. En qué se apoya:{" "}
            {duda.normas.map((n, i) => (
              <span key={n.url}>
                {i > 0 && "; "}
                <a href={n.url} target="_blank" rel="noreferrer">
                  {n.ley}, {n.texto}
                </a>
              </span>
            ))}
            .
          </p>
        </>
      )}
    </Dialogo>
  );
}
