const LADO_MAX = 2400;

/**
 * Endereza la foto según la orientación de la cámara y la reduce a un tamaño
 * que se lee bien: sube antes y ocupa menos. Si el navegador no puede, se envía tal cual.
 */
export async function prepararImagen(archivo: File): Promise<File> {
  if (!archivo.type.startsWith("image/")) return archivo;
  try {
    const imagen = await createImageBitmap(archivo, {
      imageOrientation: "from-image",
    });
    const escala = Math.min(
      1,
      LADO_MAX / Math.max(imagen.width, imagen.height),
    );
    const admitida = /^image\/(jpeg|png|webp)$/.test(archivo.type);
    if (escala === 1 && admitida && archivo.size < 1_500_000) return archivo;
    const lienzo = document.createElement("canvas");
    lienzo.width = Math.round(imagen.width * escala);
    lienzo.height = Math.round(imagen.height * escala);
    const c = lienzo.getContext("2d")!;
    c.fillStyle = "#fff";
    c.fillRect(0, 0, lienzo.width, lienzo.height);
    c.drawImage(imagen, 0, 0, lienzo.width, lienzo.height);
    imagen.close();
    const blob = await new Promise<Blob | null>((r) =>
      lienzo.toBlob(r, "image/jpeg", 0.86),
    );
    return blob
      ? new File([blob], archivo.name.replace(/\.\w+$/, "") + ".jpg", {
          type: "image/jpeg",
        })
      : archivo;
  } catch {
    return archivo;
  }
}
