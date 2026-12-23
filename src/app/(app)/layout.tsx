import { LogOut } from "lucide-react";
import Link from "next/link";
import { Logo } from "@/components/marca";
import { BarraEjemplo } from "@/components/ejemplo";
import { Navegacion } from "@/components/navegacion";
import { esEjemplo } from "@/server/ejemplo";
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
            <Navegacion />
            <form method="post" action="/api/auth/salir">
              <button aria-label="Cerrar sesión" title="Cerrar sesión">
                <LogOut size={18} aria-hidden />
              </button>
            </form>
          </nav>
        </div>
      </header>
      {esEjemplo() && <BarraEjemplo />}
      <main id="contenido">{children}</main>
    </>
  );
}
