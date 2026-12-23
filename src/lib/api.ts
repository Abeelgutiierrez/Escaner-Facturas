export class ErrorApi extends Error {
  constructor(
    mensaje: string,
    readonly codigo?: string,
  ) {
    super(mensaje);
  }
}
/** Llama a la API y convierte cualquier fallo en un mensaje que se puede enseñar. */
export async function api<T = unknown>(
  metodo: "POST" | "PUT" | "DELETE",
  ruta: string,
  cuerpo?: unknown,
): Promise<T> {
  let r: Response;
  try {
    r = await fetch(`/api/${ruta}`, {
      method: metodo,
      ...(cuerpo instanceof Blob || cuerpo instanceof FormData
        ? { body: cuerpo }
        : cuerpo === undefined
          ? {}
          : {
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify(cuerpo),
            }),
    });
  } catch {
    throw new ErrorApi(
      "No hay conexión. Comprueba internet y vuelve a intentarlo.",
    );
  }
  // Recarga completa: la sesión ha caducado y no debe quedar nada en memoria.
  // eslint-disable-next-line @next/next/no-location-assign-relative-destination
  if (r.status === 401) location.href = "/entrar";
  const datos = await r.json().catch(() => ({}));
  if (!r.ok)
    throw new ErrorApi(
      datos.error ||
        (r.status === 413
          ? "El archivo pesa demasiado. Súbelo con menos calidad."
          : "Algo ha fallado en el servidor. Vuelve a intentarlo."),
      datos.codigo,
    );
  return datos as T;
}
export const mensaje = (e: unknown) =>
  e instanceof ErrorApi ? e.message : "Algo ha fallado. Vuelve a intentarlo.";
