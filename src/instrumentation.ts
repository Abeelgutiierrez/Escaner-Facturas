/** Se ejecuta una vez al arrancar: retoma lecturas a medias y programa las copias. */
export async function register() {
  if (process.env.NEXT_RUNTIME !== "nodejs") return;
  const { atenderCola } = await import("./server/cola");
  const { programarCopias } = await import("./server/copias");
  atenderCola();
  programarCopias();
}
