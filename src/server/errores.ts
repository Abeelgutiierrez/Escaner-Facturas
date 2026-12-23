/** Error que se enseña tal cual a la persona. */
export class ErrorUsuario extends Error {
  constructor(
    mensaje: string,
    readonly estado = 400,
    readonly codigo?: string,
  ) {
    super(mensaje);
  }
}
