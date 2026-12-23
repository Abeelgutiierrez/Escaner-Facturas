import { redirect } from "next/navigation";

/** La página de archivo de la versión 1.1: ahora está dentro del registro. */
export default function Archivo() {
  redirect("/registro");
}
