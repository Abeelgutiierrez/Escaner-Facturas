import { LogOut } from "lucide-react";
import Link from "next/link";
import { Logo } from "@/components/marca";
import { modoSimulado } from "@/server/lector";
import { exigirSesion } from "@/server/sesion";

export const dynamic = "force-dynamic";

export default async function Aplicacion({
  children,
}: {
  children: React.ReactNode;
}) {
  await exigirSesion();
  return (
    <>
      <a className="saltar" href="#contenido">
        Ir al contenido
      </a>
      <header className="barra">
        <div className="ancho">
          <Link href="/" className="marca" aria-label="ANAX Facturas, inicio">
            <Logo className="logo" />
            <span>Facturas</span>
          </Link>
          <nav aria-label="Principal">
            <Link href="/">Trimestre</Link>
            <Link href="/archivo">Archivo</Link>
            <Link href="/ajustes">Ajustes</Link>
            <form method="post" action="/api/auth/salir">
              <button aria-label="Cerrar sesión" title="Cerrar sesión">
                <LogOut size={18} aria-hidden />
              </button>
            </form>
          </nav>
        </div>
      </header>
      {modoSimulado() && (
        <p className="demo">
          Modo demostración: las facturas no se envían a la IA. Usa las de la
          carpeta «ejemplos».
        </p>
      )}
      <main id="contenido">{children}</main>
    </>
  );
}
