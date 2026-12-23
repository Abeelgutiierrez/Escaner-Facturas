"use client";

export default function Fallo({ reset }: { reset: () => void }) {
  return (
    <main className="ancho pagina estrecha">
      <h1>Algo ha fallado</h1>
      <p>Tus facturas están guardadas. Vuelve a cargar la página.</p>
      <button className="boton" onClick={reset}>
        Volver a cargar
      </button>
    </main>
  );
}
