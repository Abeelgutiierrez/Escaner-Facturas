import { Cifra } from "./cifra";
import { euros } from "@/domain/dinero";

/**
 * La cuenta del IVA como una tira de papel a escala: la tira entera es la parte
 * mayor y se arranca lo que se compensa. Lo que cambia de color es la diferencia.
 */
export function CuentaIva({
  cobrado,
  pagado,
}: {
  cobrado: number;
  pagado: number;
}) {
  const resultado = cobrado - pagado;
  const mayor = Math.max(cobrado, pagado);
  const menor = Math.max(0, Math.min(cobrado, pagado));
  const corte = mayor > 0 ? menor / mayor : 0;
  const favor = resultado < 0;
  const trozos = favor
    ? [
        { clase: "compensa", parte: corte, texto: "Lo que has cobrado" },
        { clase: "queda", parte: 1 - corte, texto: "A tu favor" },
      ]
    : [
        { clase: "queda", parte: 1 - corte, texto: "Para Hacienda" },
        { clase: "compensa", parte: corte, texto: "Ya lo has pagado" },
      ];
  return (
    <div className="cuenta-iva">
      <dl>
        <div className="igual">
          <dt>{favor ? "A tu favor en Hacienda" : "A pagar a Hacienda"}</dt>
          <dd>
            <Cifra texto={euros(Math.abs(resultado))} />
          </dd>
        </div>
        <div className="cobrado">
          <dt>IVA que has cobrado</dt>
          <dd>{euros(cobrado)}</dd>
        </div>
        <div className="menos">
          <dt>IVA que has pagado</dt>
          <dd>{euros(pagado)}</dd>
        </div>
      </dl>
      <div className="tira" aria-hidden>
        {mayor > 0 ? (
          trozos
            .filter((t) => t.parte > 0)
            .map((t) => (
              <span
                key={t.clase}
                className={t.clase}
                style={{ flexGrow: Math.max(t.parte, 0.03) }}
              >
                <b>{t.texto}</b>
              </span>
            ))
        ) : (
          <span className="vacia">Se irá llenando con tus facturas</span>
        )}
      </div>
    </div>
  );
}
