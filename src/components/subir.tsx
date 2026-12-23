"use client";
import { Camera, PencilLine, Upload } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { api, mensaje } from "@/lib/api";
import { prepararImagen } from "@/lib/imagen";

const FORMATOS = "application/pdf,image/jpeg,image/png,image/webp";
type Fallo = { nombre: string; texto: string };

export function Subir({
  trimestreId,
  gratis,
}: {
  trimestreId: number;
  /** Se leen en el propio servidor, sin IA. */
  gratis: boolean;
}) {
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
    const trabajar = async () => {
      for (let a = cola.shift(); a; a = cola.shift()) {
        try {
          const form = new FormData();
          form.set("trimestre", String(trimestreId));
          form.set("archivo", await prepararImagen(a));
          await api("POST", "facturas", form);
        } catch (e) {
          const fallo = { nombre: a.name, texto: mensaje(e) };
          setFallos((f) => [...f, fallo]);
        }
        setSubiendo((s) => s && { ...s, hechas: s.hechas + 1 });
      }
    };
    await Promise.all([trabajar(), trabajar(), trabajar()]);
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
      <div className="subir-botones">
        <button
          type="button"
          className="boton azul solo-movil"
          disabled={!!subiendo}
          onClick={() => camara.current?.click()}
        >
          <Camera size={20} aria-hidden /> Escanear factura
        </button>
        <button
          type="button"
          className="boton azul no-movil"
          disabled={!!subiendo}
          onClick={() => archivos.current?.click()}
        >
          <Upload size={20} aria-hidden /> Subir facturas
        </button>
        <button
          type="button"
          className="boton suave solo-movil"
          disabled={!!subiendo}
          onClick={() => archivos.current?.click()}
        >
          <Upload size={18} aria-hidden /> Subir archivos
        </button>
        <Link
          className="boton suave"
          href={`/factura/nueva?trimestre=${trimestreId}`}
        >
          <PencilLine size={18} aria-hidden /> Añadir a mano
        </Link>
      </div>
      <p aria-live="polite">
        {subiendo
          ? `Subiendo ${Math.min(subiendo.hechas + 1, subiendo.total)} de ${subiendo.total}…`
          : encima
            ? "Suelta aquí las facturas"
            : null}
        {!subiendo && !encima && (
          <>
            <span className="no-movil">
              O arrastra varias a la vez a esta página. PDF, JPG, PNG o WEBP.
              {gratis && " Se leen aquí mismo, gratis."}
            </span>
            <span className="solo-movil">Una foto o archivo por factura.</span>
          </>
        )}
      </p>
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
