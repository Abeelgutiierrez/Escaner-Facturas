import type { ReactNode } from "react";
import { Logo } from "./marca";

/**
 * La máquina de Añadir: la factura entra por arriba y sale el ticket con lo leído.
 * Es un dibujo; todo lo que enseña está también escrito en la página.
 */
export function Maquina({
  estado,
  children,
}: {
  /** «quieta» espera, «abierta» tiene un archivo encima, «traga» está subiendo. */
  estado: "quieta" | "abierta" | "traga";
  children: ReactNode;
}) {
  return (
    <div className={`maquina ${estado}`} aria-hidden>
      <div className="maquina-papel">
        <i className="factura-dibujo" />
      </div>
      <div className="maquina-tapa">
        <i />
      </div>
      <div className="maquina-frente">
        <Logo />
        <i className="piloto" />
      </div>
      <div className="maquina-salida">
        <div className="ticket dientes">{children}</div>
      </div>
    </div>
  );
}
