"use client";
import { Settings } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { ViewTransition } from "react";

export function Navegacion() {
  const ruta = usePathname();
  const aqui = (es: boolean) => (es ? "page" : undefined);
  // La raya azul se desliza de un sitio a otro.
  const raya = (es: boolean) =>
    es && (
      <ViewTransition name="raya" share="raya" default="none">
        <i />
      </ViewTransition>
    );
  const enRegistro = /^\/(registro|trimestre)/.test(ruta);
  const enFacturar = ruta.startsWith("/facturar");
  const enImpuestos = ruta.startsWith("/impuestos");
  return (
    <>
      <Link href="/" aria-current={aqui(ruta === "/")}>
        Añadir
        {raya(ruta === "/")}
      </Link>
      <Link href="/facturar" aria-current={aqui(enFacturar)}>
        Facturar
        {raya(enFacturar)}
      </Link>
      <Link href="/registro" aria-current={aqui(enRegistro)}>
        Registro
        {raya(enRegistro)}
      </Link>
      <Link href="/impuestos" aria-current={aqui(enImpuestos)}>
        Impuestos
        {raya(enImpuestos)}
      </Link>
      <Link
        href="/ajustes"
        className="engranaje"
        aria-label="Ajustes"
        title="Ajustes"
        aria-current={aqui(ruta === "/ajustes")}
      >
        <Settings size={20} aria-hidden />
        {raya(ruta === "/ajustes")}
      </Link>
    </>
  );
}
