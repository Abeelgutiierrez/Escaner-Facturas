import { Download } from "lucide-react";
import type { Metadata } from "next";
import { FormularioNegocio } from "@/components/formulario-negocio";
import { listarCopias } from "@/server/copias";
import { lectorDisponible, modoSimulado } from "@/server/lector";
import { exigirSesion } from "@/server/sesion";
import { fechaCorta } from "@/domain/trimestre";

export const metadata: Metadata = { title: "Ajustes" };

export default async function Ajustes() {
  const negocio = await exigirSesion();
  const [ultima] = listarCopias();
  return (
    <div className="ancho pagina estrecha">
      <h1>Ajustes</h1>
      <section className="hoja">
        <h2>Tu negocio</h2>
        <FormularioNegocio negocio={negocio} />
      </section>
      <section className="hoja">
        <h2>Lectura automática</h2>
        <p>
          {modoSimulado()
            ? "Modo demostración. Las facturas no se envían a ningún sitio."
            : lectorDisponible()
              ? "Activa. Cada factura se envía a Claude, la IA de Anthropic, para leer sus datos. Nada se importa hasta que tú lo confirmas."
              : "Sin configurar. Puedes añadir facturas a mano. Para activarla hace falta la clave ANTHROPIC_API_KEY en el servidor."}
        </p>
      </section>
      <section className="hoja">
        <h2>Copia de seguridad</h2>
        <p>
          Cada día se guarda una copia de los datos en el servidor.{" "}
          {ultima && `La última es del ${fechaCorta(ultima.slice(9, 19))}. `}
          Descarga de vez en cuando la copia completa, con todas las facturas, y
          guárdala en otro sitio.
        </p>
        <a className="boton suave" href="/api/copia" download>
          <Download size={18} aria-hidden /> Descargar copia completa
        </a>
      </section>
    </div>
  );
}
