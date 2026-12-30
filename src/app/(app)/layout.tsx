import Link from "next/link";
import { Logo } from "@/components/marca";
import { BarraEjemplo } from "@/components/ejemplo";
import { Navegacion } from "@/components/navegacion";
import { AvisosHacienda } from "@/components/avisos-hacienda";
import { esEjemplo } from "@/server/ejemplo";
import { exigirSesion } from "@/server/sesion";
import { avisosVerifactu } from "@/server/verifactu";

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
          </nav>
        </div>
      </header>
      {esEjemplo() && <BarraEjemplo />}
      <AvisosHacienda avisos={avisosVerifactu()} />
      <main id="contenido">{children}</main>
    </>
  );
}
