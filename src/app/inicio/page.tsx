import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { Restaurar } from "@/components/restaurar";
import { FormularioNegocio } from "@/components/formulario-negocio";
import { VerEjemplo } from "@/components/ejemplo";
import { Logo } from "@/components/marca";
import { negocio } from "@/server/db";
import { haySesion } from "@/server/sesion";
import { periodoPropuesto } from "@/server/trimestres";

export const metadata: Metadata = { title: "Configura tu negocio" };
export const dynamic = "force-dynamic";

export default async function PrimeraVez() {
  if (!(await haySesion())) redirect("/entrar");
  if (negocio()) redirect("/");
  return (
    <main className="portada">
      <div className="impresora">
        <Logo className="logo-grande" />
      </div>
      <section className="hoja dientes">
        <h1>Configura tu negocio</h1>
        <p>Solo se hace una vez. Podrás cambiarlo en Ajustes.</p>
        <FormularioNegocio
          negocio={{ nombre: "", nif: "" }}
          inicial={periodoPropuesto()}
        />
        <VerEjemplo />
        <Restaurar />
      </section>
    </main>
  );
}
