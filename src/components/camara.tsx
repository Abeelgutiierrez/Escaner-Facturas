"use client";
import { Camera } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { Dialogo } from "./dialogo";

/** Foto en el momento con la cámara del ordenador. En el móvil se usa su propia cámara. */
export function Camara({
  desactivada,
  alHacer,
}: {
  desactivada: boolean;
  alHacer: (foto: File) => void;
}) {
  const [hay, setHay] = useState(false);
  const [abierta, setAbierta] = useState(false);
  useEffect(() => {
    navigator.mediaDevices
      ?.enumerateDevices()
      .then((d) => setHay(d.some((x) => x.kind === "videoinput")))
      .catch(() => {});
  }, []);
  if (!hay) return null;
  return (
    <>
      <button
        type="button"
        className="boton suave no-movil"
        disabled={desactivada}
        onClick={() => setAbierta(true)}
      >
        <Camera size={20} aria-hidden /> Hacer una foto
      </button>
      <Dialogo
        abierto={abierta}
        alCerrar={() => setAbierta(false)}
        titulo="Enseña la factura a la cámara"
      >
        <Visor
          alHacer={(foto) => {
            setAbierta(false);
            alHacer(foto);
          }}
        />
      </Dialogo>
    </>
  );
}

function Visor({ alHacer }: { alHacer: (foto: File) => void }) {
  const video = useRef<HTMLVideoElement>(null);
  const [lista, setLista] = useState(false);
  const [error, setError] = useState("");
  useEffect(() => {
    let imagen: MediaStream | undefined;
    let fuera = false;
    navigator.mediaDevices
      .getUserMedia({
        video: {
          facingMode: "environment",
          width: { ideal: 2560 },
          height: { ideal: 1440 },
        },
      })
      .then((s) => {
        imagen = s;
        if (fuera) return s.getTracks().forEach((t) => t.stop());
        video.current!.srcObject = s;
      })
      .catch(() =>
        setError(
          "No se puede usar la cámara. Dale permiso en el navegador o elige un archivo.",
        ),
      );
    return () => {
      fuera = true;
      imagen?.getTracks().forEach((t) => t.stop());
    };
  }, []);
  const disparar = () => {
    const v = video.current!;
    const lienzo = document.createElement("canvas");
    lienzo.width = v.videoWidth;
    lienzo.height = v.videoHeight;
    lienzo.getContext("2d")!.drawImage(v, 0, 0);
    lienzo.toBlob(
      (b) => {
        if (!b) return setError("No se ha podido hacer la foto. Repítela.");
        const hora = new Date().toTimeString().slice(0, 8).replace(/:/g, "-");
        alHacer(new File([b], `foto ${hora}.jpg`, { type: "image/jpeg" }));
      },
      "image/jpeg",
      0.92,
    );
  };
  return error ? (
    <p className="error" role="alert">
      {error}
    </p>
  ) : (
    <>
      <div className="encuadre">
        <video
          ref={video}
          className="visor"
          autoPlay
          playsInline
          muted
          onLoadedData={() => setLista(true)}
        />
      </div>
      <p className="nota">Que ocupe toda la imagen, con luz y sin moverla.</p>
      <button
        type="button"
        className="boton azul"
        disabled={!lista}
        onClick={disparar}
      >
        <Camera size={20} aria-hidden /> Hacer la foto
      </button>
    </>
  );
}
