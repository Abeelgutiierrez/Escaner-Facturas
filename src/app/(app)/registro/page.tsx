import { redirect } from "next/navigation";
import { exigirSesion } from "@/server/sesion";
import { trimestreDeAnio } from "@/server/talonario";
import { listarTrimestres } from "@/server/trimestres";

/** Lleva al trimestre que se está haciendo o, con ?anio=, al de ese año. */
export default async function Registro({
  searchParams,
}: {
  searchParams: Promise<{ anio?: string }>;
}) {
  await exigirSesion();
  const anio = Number((await searchParams).anio) || undefined;
  const t = trimestreDeAnio(listarTrimestres(), anio);
  redirect(t ? `/trimestre/${t.id}` : "/");
}
