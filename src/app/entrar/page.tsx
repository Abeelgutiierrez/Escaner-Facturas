import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { CampoContrasena } from "@/components/contrasena";
import { Logo } from "@/components/marca";
import { MIN_CONTRASENA, modoAcceso } from "@/server/auth";
import { haySesion } from "@/server/sesion";

export const metadata: Metadata = { title: "Entrar" };
export const dynamic = "force-dynamic";

const ERRORES: Record<string, string> = {
  clave: "La contraseña no es correcta.",
  corta: `La contraseña debe tener al menos ${MIN_CONTRASENA} caracteres.`,
  espera: "Demasiados intentos. Espera 15 minutos y vuelve a probar.",
};

export default async function Entrar({
  searchParams,
}: {
  searchParams: Promise<{ error?: string }>;
}) {
  if (await haySesion()) redirect("/");
  const error = ERRORES[String((await searchParams).error)];
  const modo = modoAcceso();
  const nueva = modo === "crear";
  return (
    <main className="portada">
      <div className="impresora">
        <Logo className="logo-grande" />
      </div>
      <section className="hoja dientes">
        {modo !== "falta" ? (
          <>
            <h1>{nueva ? "Crea tu contraseña" : "Tus facturas y tu IVA"}</h1>
            {nueva && (
              <p>
                Es la primera vez que se abre esta aplicación. La contraseña que
                pongas será la que uses para entrar.
              </p>
            )}
            <form method="post" action="/api/auth/entrar">
              <CampoContrasena
                key={error}
                etiqueta="Contraseña"
                name="contrasena"
                autoComplete={nueva ? "new-password" : "current-password"}
                minLength={nueva ? MIN_CONTRASENA : undefined}
                ayuda={
                  nueva ? `Mínimo ${MIN_CONTRASENA} caracteres.` : undefined
                }
                error={error}
                autoFocus
              />
              <button className="boton">
                {nueva ? "Crear y entrar" : "Entrar"}
              </button>
            </form>
            {!nueva && (
              <details className="restaurar">
                <summary>No sé la contraseña</summary>
                <p>
                  Pide a quien instaló la aplicación que mire o cambie la
                  variable <code>PANEL_PASSWORD</code> en el servidor (en
                  EasyPanel, pestaña Environment) y vuelva a desplegarla.
                </p>
              </details>
            )}
          </>
        ) : (
          <>
            <h1>Falta la contraseña</h1>
            <p>
              Define la variable de entorno <code>PANEL_PASSWORD</code> y vuelve
              a arrancar la aplicación.
            </p>
          </>
        )}
      </section>
    </main>
  );
}
