/** Textos oficiales en los que se apoya cada regla, para poder leerlos. */
export type Norma = { ley: string; texto: string; url: string };

const articulo =
  (ley: string, id: string) =>
  (n: number): Norma => ({
    ley,
    texto: `artículo ${n}`,
    url: `https://www.boe.es/buscar/act.php?id=${id}#a${n}`,
  });
export const LEY_IVA = articulo("Ley del IVA", "BOE-A-1992-28740");
export const LEY_IRPF = articulo("Ley del IRPF", "BOE-A-2006-20764");
export const REGLAMENTO_IRPF = articulo(
  "Reglamento del IRPF",
  "BOE-A-2007-6820",
);
export const LEY_SOCIEDADES = articulo(
  "Ley del Impuesto sobre Sociedades",
  "BOE-A-2014-12328",
);
