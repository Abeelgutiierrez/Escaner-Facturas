"use client";
import { Settings } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";

export function Navegacion() {
  const ruta = usePathname();
  const aqui = (es: boolean) => (es ? "page" : undefined);
  return (
    <>
      <Link href="/" aria-current={aqui(ruta === "/")}>
        Añadir
      </Link>
      <Link
        href="/registro"
        aria-current={aqui(/^\/(registro|trimestre)/.test(ruta))}
      >
        Registro
      </Link>
      <Link
        href="/ajustes"
        aria-label="Ajustes"
        title="Ajustes"
        aria-current={aqui(ruta === "/ajustes")}
      >
        <Settings size={20} aria-hidden />
      </Link>
    </>
  );
}
