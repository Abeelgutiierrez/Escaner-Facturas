"use client";
import { Camera, FileUp, LoaderCircle } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { api, mensaje } from "@/lib/api";
import { prepararImagen } from "@/lib/imagen";
import { Camara } from "./camara";

const FORMATOS = "application/pdf,image/jpeg,image/png,image/webp";
type Fallo = { nombre: string; texto: string };

/** PDF, foto guardada o foto en el momento. Con una sola factura pasa directamente a comprobarla. */
export function Subir({ trimestreId }: { trimestreId: number }) {
  const router = useRouter();
  const camara = useRef<HTMLInputElement>(null);
  const archivos = useRef<HTMLInputElement>(null);
  const [encima, setEncima] = useState(false);
  const [subiendo, setSubiendo] = useState<{
    hechas: number;
    total: number;
  } | null>(null);
  const [fallos, setFallos] = useState<Fallo[]>([]);

  const subirRef = useRef<(lista: File[]) => void>(() => {});
  const subir = async (lista: File[]) => {
    if (!lista.length || subiendo) return;
    setFallos([]);
    setSubiendo({ hechas: 0, total: lista.length });
    const cola = [...lista];
    const subidas: string[] = [];
    const trabajar = async () => {
      for (let a = cola.shift(); a; a = cola.shift()) {
        try {
          const form = new FormData();
          form.set("trimestre", String(trimestreId));
          form.set("archivo", await prepararImagen(a));
          const { id } = await api<{ id: string }>("POST", "facturas", form);
          subidas.push(id);
        } catch (e) {
          const fallo = { nombre: a.name, texto: mensaje(e) };
          setFallos((f) => [...f, fallo]);
        }
        setSubiendo((s) => s && { ...s, hechas: s.hechas + 1 });
      }
    };
    await Promise.all([trabajar(), trabajar(), trabajar()]);
    if (lista.length === 1 && subidas.length)
      return router.push(`/factura/${subidas[0]}`);
    setSubiendo(null);
    router.refresh();
  };
  useEffect(() => {
    subirRef.current = subir;
  });

  // Se puede soltar un archivo en cualquier punto de la página.
  useEffect(() => {
    let dentro = 0;
    const conArchivos = (e: DragEvent) =>
      e.dataTransfer?.types.includes("Files");
    const entra = (e: DragEvent) => {
      if (conArchivos(e)) {
        dentro++;
        setEncima(true);
      }
    };
    const sale = (e: DragEvent) => {
      if (conArchivos(e) && --dentro <= 0) {
        dentro = 0;
        setEncima(false);
      }
    };
    const sobre = (e: DragEvent) => conArchivos(e) && e.preventDefault();
    const suelta = (e: DragEvent) => {
      if (!conArchivos(e)) return;
      e.preventDefault();
      dentro = 0;
      setEncima(false);
      subirRef.current([...(e.dataTransfer?.files ?? [])]);
    };
    window.addEventListener("dragenter", entra);
    window.addEventListener("dragleave", sale);
    window.addEventListener("dragover", sobre);
    window.addEventListener("drop", suelta);
    return () => {
      window.removeEventListener("dragenter", entra);
      window.removeEventListener("dragleave", sale);
      window.removeEventListener("dragover", sobre);
      window.removeEventListener("drop", suelta);
    };
  }, []);

  const elegir = (e: React.ChangeEvent<HTMLInputElement>) => {
    const lista = [...(e.target.files ?? [])];
    e.target.value = "";
    void subir(lista);
  };
  return (
    <section
      className={`subir hoja ${encima ? "encima" : ""}`}
      aria-label="Añadir facturas"
    >
      <input
        ref={camara}
        type="file"
        accept="image/*"
        capture="environment"
        hidden
        onChange={elegir}
      />
      <input
        ref={archivos}
        type="file"
        accept={FORMATOS}
        multiple
        hidden
        onChange={elegir}
        data-testid="archivos"
      />
      {subiendo ? (
        <p className="subir-estado" role="status">
          <LoaderCircle size={34} className="gira" aria-hidden />
          {subiendo.total === 1
            ? "Subiendo la factura…"
            : `Subiendo ${Math.min(subiendo.hechas + 1, subiendo.total)} de ${subiendo.total}…`}
        </p>
      ) : (
        <>
          <p className="subir-lema no-movil">
            <FileUp size={40} strokeWidth={1.5} aria-hidden />
            {encima
              ? "Suéltala aquí"
              : "Arrastra aquí tus facturas, en PDF o en foto"}
          </p>
          <div className="subir-botones">
            <button
              type="button"
              className="boton azul solo-movil"
              onClick={() => camara.current?.click()}
            >
              <Camera size={24} aria-hidden /> Hacer una foto
            </button>
            <button
              type="button"
              className="boton elegir"
              onClick={() => archivos.current?.click()}
            >
              <FileUp size={20} aria-hidden /> Elegir PDF o foto
            </button>
            <Camara
              desactivada={!!subiendo}
              alHacer={(foto) => void subir([foto])}
            />
          </div>
          <Link
            className="enlace"
            href={`/factura/nueva?trimestre=${trimestreId}`}
          >
            No la tengo, escribirla a mano
          </Link>
        </>
      )}
      {fallos.length > 0 && (
        <ul className="fallos" role="alert">
          {fallos.map((f, i) => (
            <li key={i}>
              <b>{f.nombre}</b> {f.texto}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
