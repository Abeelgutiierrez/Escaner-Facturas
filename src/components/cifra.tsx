import type { CSSProperties } from "react";

/** Un importe cuyas cifras ruedan hasta su sitio, como en una caja registradora. */
export function Cifra({ texto }: { texto: string }) {
  return (
    <>
      <span className="oculto">{texto}</span>
      <span className="cifra" aria-hidden>
        {[...texto].map((c, i) => (
          <i
            key={i}
            data-c={c}
            className={/\d/.test(c) ? "rueda" : undefined}
            style={{ "--n": Number(c) || 0, "--i": i } as CSSProperties}
          />
        ))}
      </span>
    </>
  );
}
