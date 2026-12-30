import { ArrowLeft } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { exigirSesion } from "@/server/sesion";
import { productor, VERSION } from "@/server/verifactu";
import { ID_SISTEMA, NOMBRE_SISTEMA } from "@/server/verifactu-xml";

export const metadata: Metadata = { title: "Declaración responsable" };

/**
 * Artículo 13 del Real Decreto 1007/2023 y artículo 15 de la Orden HAC/1177/2024.
 * La firma quien fabrica el programa: sin sus datos no hay declaración.
 */
export default async function Declaracion() {
  await exigirSesion();
  const p = productor();
  const firmada = p.nombre && p.nif && p.domicilio && p.firma;
  const apartados: [string, React.ReactNode][] = [
    ["a) Nombre del sistema informático", NOMBRE_SISTEMA],
    ["b) Código identificador", ID_SISTEMA],
    ["c) Versión", VERSION],
    [
      "d) Componentes y funciones",
      "Es un programa que se instala en un servidor y se usa desde el navegador. Consta de la aplicación web, una base de datos SQLite y los documentos guardados en el mismo servidor. Permite hacer facturas y rectificarlas, guardar clientes, leer las facturas recibidas, llevar el libro de ingresos y gastos por trimestres y preparar los impuestos. Cada factura genera su registro de facturación en la misma operación en que se expide y lo remite a la Agencia Tributaria.",
    ],
    ["e) Solo puede funcionar como «VERI*FACTU»", "Sí"],
    ["f) Permite facturar a varios obligados tributarios", "No"],
    [
      "g) Tipos de firma si no se usa como «VERI*FACTU»",
      "No procede: solo funciona como «VERI*FACTU». Los registros se remiten con un certificado electrónico cualificado.",
    ],
    ["h) Persona o entidad productora", p.nombre],
    ["i) NIF de quien lo produce", p.nif],
    ["j) Dirección postal de contacto", p.domicilio],
    [
      "k) Cumplimiento",
      "Quien produce este sistema informático hace constar que, en la versión indicada, cumple con lo dispuesto en el artículo 29.2.j) de la Ley 58/2003, de 17 de diciembre, General Tributaria; en el Reglamento aprobado por el Real Decreto 1007/2023, de 5 de diciembre; en la Orden HAC/1177/2024, de 17 de octubre, y en la sede electrónica de la Agencia Estatal de Administración Tributaria para todo aquello que complete las especificaciones de dicha orden.",
    ],
    ["l) Fecha y lugar en que la suscribe", p.firma],
  ];
  return (
    <div className="ancho pagina">
      <Link className="volver" href="/ajustes#verifactu">
        <ArrowLeft size={18} aria-hidden /> Ajustes
      </Link>
      {firmada ? (
        <article className="hoja dientes declaracion">
          <h1>
            Declaración responsable del sistema informático de facturación
          </h1>
          <dl>
            {apartados.map(([t, v]) => (
              <div key={t}>
                <dt>{t}</dt>
                <dd>{v}</dd>
              </div>
            ))}
          </dl>
        </article>
      ) : (
        <>
          <h1>Declaración responsable</h1>
          <p>
            Quien fabrica el programa todavía no la ha firmado. Hasta entonces,
            esta versión no se puede usar para facturar con Verifactu.
          </p>
        </>
      )}
    </div>
  );
}
