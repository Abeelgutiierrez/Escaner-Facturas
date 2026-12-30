import { Download, LogOut } from "lucide-react";
import Link from "next/link";
import type { Metadata } from "next";
import {
  FormularioCertificado,
  RegistrosHacienda,
} from "@/components/ajustes-hacienda";
import { FormularioNegocio } from "@/components/formulario-negocio";
import { FormularioPerfil } from "@/components/formulario-perfil";
import { ElegirPlan } from "@/components/plan";
import { listarCopias } from "@/server/copias";
import { CambiarContrasena } from "@/components/contrasena";
import { MIN_CONTRASENA, modoAcceso } from "@/server/auth";
import { esPremium, perfil, plan, planFijado } from "@/server/fiscal";
import { lectorActivo } from "@/server/lector";
import { exigirSesion } from "@/server/sesion";
import { fechaCorta, hoyEnMadrid } from "@/domain/trimestre";
import { certificado } from "@/server/certificado";
import { modo, resumenVerifactu } from "@/server/verifactu";

export const metadata: Metadata = { title: "Ajustes" };

export default async function Ajustes() {
  const negocio = await exigirSesion();
  const [ultima] = listarCopias();
  const verifactu = modo();
  const envios = verifactu === "no" ? null : resumenVerifactu(verifactu);
  const hoy = hoyEnMadrid();
  return (
    <div className="ancho pagina ajustes">
      <h1>Ajustes</h1>
      <section>
        <h2>Tu negocio</h2>
        <div>
          <FormularioNegocio negocio={negocio} />
        </div>{" "}
      </section>
      <section id="plan">
        <h2>Plan</h2>
        <div>
          <ElegirPlan plan={plan()} fijado={planFijado() !== null} />
        </div>
      </section>
      {esPremium() && (
        <section id="actividad">
          <h2>Tu actividad</h2>
          <div>
            <FormularioPerfil inicial={perfil()} />
          </div>
        </section>
      )}
      {envios && (
        <section id="verifactu">
          <h2>Envío a Hacienda</h2>
          <div>
            <p>
              <b>Verifactu está activado</b>
              {verifactu === "pruebas"
                ? " en pruebas. Lo que hagas aquí no tiene validez: no se lo des a un cliente."
                : ". Cada factura que haces se comunica a Hacienda en el momento, como pide el Real Decreto 1007/2023."}
            </p>
            <p>{envios.frase}</p>
            <FormularioCertificado
              certificado={certificado()}
              nif={negocio.nif}
            />
            {envios.total > 0 && (
              <RegistrosHacienda
                faltan={envios.faltan}
                incidencia={envios.incidencia}
                desde={`${hoy.slice(0, 4)}-01-01`}
                hasta={hoy}
              />
            )}
            <Link href="/declaracion">
              Declaración responsable del programa
            </Link>
          </div>
        </section>
      )}
      <section>
        <h2>Lectura de facturas</h2>
        <div>
          {lectorActivo() === "ia" ? (
            <p>
              <b>Con IA.</b> Cada factura se envía a Claude, la IA de Anthropic,
              para leer sus datos. Si no responde, se lee en este servidor.
            </p>
          ) : (
            <>
              <p>
                <b>Gratuita, en este servidor.</b> Tus facturas no se envían a
                ningún sitio y leerlas no cuesta nada. Va muy bien con los PDF y
                las fotos nítidas; lo que no lee con seguridad te lo marca.
              </p>
              <p className="nota">
                Con una clave de Anthropic en la variable{" "}
                <code>ANTHROPIC_API_KEY</code> lee la IA, que entiende mejor las
                fotos difíciles y los diseños raros. Tiene un coste por factura.
              </p>
            </>
          )}
        </div>{" "}
      </section>
      <section>
        <h2>Contraseña</h2>
        <div>
          {modoAcceso() === "guardada" ? (
            <CambiarContrasena minimo={MIN_CONTRASENA} />
          ) : (
            <p>
              La fija la variable <code>PANEL_PASSWORD</code> del servidor.
              Cámbiala allí y vuelve a desplegar.
            </p>
          )}
        </div>{" "}
      </section>
      <section>
        <h2>Copia de seguridad</h2>
        <div>
          <p>
            Cada día se guarda una copia de los datos en el servidor.{" "}
            {ultima && `La última es del ${fechaCorta(ultima.slice(9, 19))}. `}
            Descarga de vez en cuando la copia completa, con todas las facturas,
            y guárdala en otro sitio.
          </p>
          <a className="boton suave" href="/api/copia" download>
            <Download size={18} aria-hidden /> Descargar copia completa
          </a>
        </div>{" "}
      </section>
      <form method="post" action="/api/auth/salir">
        <button className="enlace">
          <LogOut size={18} aria-hidden /> Cerrar sesión
        </button>
      </form>
    </div>
  );
}
