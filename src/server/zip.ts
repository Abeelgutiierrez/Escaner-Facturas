import fs from "node:fs";
import { Zip, ZipDeflate, ZipPassThrough } from "fflate";

/** Un archivo del disco o unos datos que ya están en memoria. */
export type EntradaZip = { nombre: string } & (
  { ruta: string } | { datos: Uint8Array }
);

/** ZIP en streaming: lee los archivos de uno en uno para no cargarlos todos en memoria. */
export function zipEnStreaming(
  entradas: EntradaZip[],
): ReadableStream<Uint8Array> {
  let i = 0;
  let zip: Zip;
  return new ReadableStream<Uint8Array>({
    start(control) {
      zip = new Zip((error, trozo, final) => {
        if (error) return control.error(error);
        if (trozo.length) control.enqueue(trozo);
        if (final) control.close();
      });
    },
    async pull() {
      const entrada = entradas[i++];
      if (!entrada) return zip.end();
      const datos =
        "datos" in entrada
          ? entrada.datos
          : await fs.promises.readFile(entrada.ruta);
      // Las fotos, los PDF y los Excel ya van comprimidos.
      const archivo = entrada.nombre.endsWith(".db")
        ? new ZipDeflate(entrada.nombre)
        : new ZipPassThrough(entrada.nombre);
      zip.add(archivo);
      archivo.push(datos, true);
    },
  });
}
