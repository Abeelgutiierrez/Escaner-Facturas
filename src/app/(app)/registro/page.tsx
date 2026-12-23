import { redirect } from "next/navigation";
import { exigirSesion } from "@/server/sesion";
import { listarTrimestres, trimestreActual } from "@/server/trimestres";

/** Lleva al trimestre en curso o, si están todos cerrados, al último. */
export default async function Registro() {
  await exigirSesion();
  const t = trimestreActual() ?? listarTrimestres()[0];
  redirect(t ? `/trimestre/${t.id}` : "/");
}
