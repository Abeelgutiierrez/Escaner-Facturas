"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";

const SITIOS = [
  { href: "/", nombre: "Trimestre", es: /^\/(trimestre|factura)?(\/|$)/ },
  { href: "/archivo", nombre: "Archivo", es: /^\/archivo/ },
  { href: "/ajustes", nombre: "Ajustes", es: /^\/ajustes/ },
];
export function Navegacion() {
  const ruta = usePathname();
  return SITIOS.map((s) => (
    <Link
      key={s.href}
      href={s.href}
      aria-current={s.es.test(ruta) ? "page" : undefined}
    >
      {s.nombre}
    </Link>
  ));
}
