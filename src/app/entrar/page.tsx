import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { Logo } from "@/components/marca";
import { contrasena } from "@/server/auth";
import { haySesion } from "@/server/sesion";

export const metadata: Metadata = { title: "Entrar" };
export const dynamic = "force-dynamic";

const ERRORES: Record<string, string> = {
  clave: "La contraseña no es correcta.",
  espera: "Demasiados intentos. Espera 15 minutos y vuelve a probar.",
};

export default async function Entrar({
  searchParams,
}: {
  searchParams: Promise<{ error?: string }>;
}) {
  if (await haySesion()) redirect("/");
  const error = ERRORES[String((await searchParams).error)];
  return (
    <main className="portada">
      <Logo className="logo-grande" />
      <section className="hoja">
        {contrasena() ? (
          <>
            <h1>Tus facturas y tu IVA</h1>
            <form method="post" action="/api/auth/entrar">
              <label className="campo">
                Contraseña
                <input
                  type="password"
                  name="contrasena"
                  autoComplete="current-password"
                  required
                  autoFocus
                  aria-describedby={error ? "error-clave" : undefined}
                />
              </label>
              {error && (
                <p className="error" role="alert" id="error-clave">
                  {error}
                </p>
              )}
              <button className="boton">Entrar</button>
            </form>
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
