import { Folder, FolderDown, FolderOpen } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { Evolucion } from "@/components/evolucion";
import { NuevoTrimestre } from "@/components/nuevo-trimestre";
import { euros } from "@/domain/dinero";
import { totales } from "@/domain/libro";
import { facturasDe } from "@/server/facturas";
import { exigirSesion } from "@/server/sesion";
import { listarTrimestres, periodoPropuesto } from "@/server/trimestres";

export const metadata: Metadata = { title: "Archivo" };

export default async function Archivo() {
  await exigirSesion();
  const trimestres = listarTrimestres().map((t) => {
    const facturas = facturasDe(t.id);
    return {
      ...t,
      ...totales(facturas),
      n: facturas.filter((f) => f.estado === "importada").length,
    };
  });
  // Los ocho últimos con facturas, del más antiguo al más reciente.
  const barras = trimestres
    .filter((t) => t.n)
    .slice(0, 8)
    .reverse();
  return (
    <div className="ancho pagina">
      <div className="titulo-seccion">
        <h1>Archivo</h1>
        <NuevoTrimestre propuesto={periodoPropuesto()} />
      </div>
      {barras.length > 1 && <Evolucion barras={barras} />}
      {trimestres.length ? (
        <ul className="hoja carpetas">
          {trimestres.map((t) => {
            const { n, resultado } = t;
            const cerrado = t.estado === "cerrado";
            return (
              <li key={t.id}>
                {cerrado ? (
                  <Folder size={26} aria-hidden className="azul" />
                ) : (
                  <FolderOpen size={26} aria-hidden />
                )}
                <div>
                  <Link href={`/trimestre/${t.id}`}>{t.nombre}</Link>
                  <span>
                    {cerrado ? "Finalizado" : "Abierto"},{" "}
                    {n === 1 ? "1 factura" : `${n} facturas`}
                  </span>
                </div>
                <span className="importe">
                  {euros(Math.abs(resultado))}
                  {resultado !== 0 && (
                    <small>{resultado < 0 ? "a tu favor" : "a pagar"}</small>
                  )}
                </span>
                {cerrado ? (
                  <a
                    className="icono-boton"
                    href={`/api/trimestres/${t.id}/carpeta`}
                    download
                    aria-label={`Descargar la carpeta ${t.nombre}`}
                    title="Descargar carpeta"
                  >
                    <FolderDown size={20} aria-hidden />
                  </a>
                ) : (
                  <span className="hueco" />
                )}
              </li>
            );
          })}
        </ul>
      ) : (
        <p>Cuando crees tu primer trimestre aparecerá aquí.</p>
      )}
    </div>
  );
}
