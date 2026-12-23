"use client";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { api, mensaje } from "@/lib/api";

/** Para mudarse de servidor: recupera la copia completa de otra instalación. */
export function Restaurar() {
  const router = useRouter();
  const [estado, setEstado] = useState<"" | "subiendo">("");
  const [error, setError] = useState("");
  return (
    <details className="restaurar">
      <summary>Tengo una copia de otra instalación</summary>
      <label className="campo">
        Copia completa (.zip)
        <input
          type="file"
          accept=".zip,application/zip"
          disabled={!!estado}
          onChange={async (e) => {
            const archivo = e.target.files?.[0];
            if (!archivo) return;
            setEstado("subiendo");
            setError("");
            try {
              await api("POST", "restaurar", archivo);
              router.push("/");
              router.refresh();
            } catch (x) {
              setError(mensaje(x));
              setEstado("");
            }
          }}
        />
      </label>
      {estado && <p role="status">Restaurando la copia…</p>}
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
    </details>
  );
}
