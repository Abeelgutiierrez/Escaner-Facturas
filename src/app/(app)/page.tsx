import { redirect } from "next/navigation";
import { NuevoTrimestre } from "@/components/nuevo-trimestre";
import { exigirSesion } from "@/server/sesion";
import { listarTrimestres, periodoPropuesto } from "@/server/trimestres";

/** Abre el trimestre en curso: el más antiguo sin finalizar, que es el que toca presentar. */
export default async function Inicio() {
  await exigirSesion();
  const abierto = listarTrimestres()
    .filter((t) => t.estado === "abierto")
    .at(-1);
  if (abierto) redirect(`/trimestre/${abierto.id}`);
  return (
    <section className="ancho vacio-grande">
      <h1>No tienes ningún trimestre abierto</h1>
      <p>Crea el siguiente para empezar a subir facturas.</p>
      <NuevoTrimestre propuesto={periodoPropuesto()} />
    </section>
  );
}
