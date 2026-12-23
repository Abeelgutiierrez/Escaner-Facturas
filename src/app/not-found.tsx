import Link from "next/link";
import { Logo } from "@/components/marca";

export default function NoEncontrada() {
  return (
    <main className="portada">
      <div className="impresora">
        <Logo className="logo-grande" />
      </div>
      <section className="hoja dientes">
        <h1>Esta página no existe</h1>
        <p>Puede que la factura o el trimestre se hayan borrado.</p>
        <Link className="boton" href="/">
          Ir al trimestre
        </Link>
      </section>
    </main>
  );
}
