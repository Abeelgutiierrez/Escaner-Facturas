"use client";
import { useRouter } from "next/navigation";
import { useEffect } from "react";

/** Vuelve a pedir la página mientras haya facturas leyéndose. */
export function Refrescar({ cada = 1500 }: { cada?: number }) {
  const router = useRouter();
  useEffect(() => {
    const t = setInterval(() => {
      if (!document.hidden) router.refresh();
    }, cada);
    return () => clearInterval(t);
  }, [router, cada]);
  return null;
}
