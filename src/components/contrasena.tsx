"use client";
import { Eye, EyeOff } from "lucide-react";
import { useState } from "react";
import { api, mensaje } from "@/lib/api";

/** Campo de contraseña con botón para verla: evita tener que escribirla dos veces. */
export function CampoContrasena({
  etiqueta,
  ayuda,
  error,
  ...input
}: {
  etiqueta: string;
  ayuda?: string;
  error?: string;
} & React.InputHTMLAttributes<HTMLInputElement>) {
  const [visible, setVisible] = useState(false);
  const id = `campo-${input.name}`;
  const Icono = visible ? EyeOff : Eye;
  return (
    <div className="campo">
      <label htmlFor={id}>{etiqueta}</label>
      <span className="con-boton">
        <input
          {...input}
          id={id}
          type={visible ? "text" : "password"}
          required
          aria-describedby={
            [error && `${id}-error`, ayuda && `${id}-ayuda`]
              .filter(Boolean)
              .join(" ") || undefined
          }
        />
        <button
          type="button"
          className="icono-boton"
          aria-pressed={visible}
          aria-label="Ver lo que escribo"
          title="Ver lo que escribo"
          onClick={() => setVisible(!visible)}
        >
          <Icono size={20} aria-hidden />
        </button>
      </span>
      {ayuda && <small id={`${id}-ayuda`}>{ayuda}</small>}
      {error && (
        <p className="error" role="alert" id={`${id}-error`}>
          {error}
        </p>
      )}
    </div>
  );
}

export function CambiarContrasena({ minimo }: { minimo: number }) {
  const [estado, setEstado] = useState<"" | "enviando" | "hecho">("");
  const [error, setError] = useState("");
  return (
    <form
      onSubmit={async (e) => {
        e.preventDefault();
        const form = e.currentTarget;
        const d = new FormData(form);
        setEstado("enviando");
        setError("");
        try {
          await api("PUT", "contrasena", {
            actual: d.get("actual"),
            nueva: d.get("nueva"),
          });
          form.reset();
          setEstado("hecho");
        } catch (x) {
          setError(mensaje(x));
          setEstado("");
        }
      }}
    >
      <CampoContrasena
        etiqueta="Contraseña actual"
        name="actual"
        autoComplete="current-password"
      />
      <CampoContrasena
        etiqueta="Contraseña nueva"
        name="nueva"
        autoComplete="new-password"
        minLength={minimo}
        ayuda={`Mínimo ${minimo} caracteres. Se cerrará la sesión en los demás dispositivos.`}
        error={error}
      />
      <div className="fila-botones">
        <button className="boton suave" disabled={estado === "enviando"}>
          Cambiar contraseña
        </button>
        {estado === "hecho" && (
          <span className="bien" role="status">
            Contraseña cambiada
          </span>
        )}
      </div>
    </form>
  );
}
