// Compila y arranca la aplicación sin clave ni contraseña, con datos nuevos, para las pruebas e2e.
import { spawnSync } from "node:child_process";
import { cpSync, mkdirSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";

const dist = ".next-e2e";
const datos = "./data/e2e";
rmSync(datos, { recursive: true, force: true });
mkdirSync(datos, { recursive: true });
Object.assign(process.env, {
  NEXT_DIST_DIR: dist,
  DATA_DIR: datos,
  PANEL_PASSWORD: "",
  LECTOR: "local",
});
const build = spawnSync("npx next build", { stdio: "inherit", shell: true });
if (build.status) process.exit(build.status);
// Fuera del proyecto, como en la imagen Docker: si a la versión compilada le falta un módulo, aquí se nota.
const copia = mkdtempSync(join(tmpdir(), "anax-facturas-"));
process.on("exit", () => {
  try {
    rmSync(copia, { recursive: true, force: true });
  } catch {
    // Windows no deja borrar módulos nativos en uso; es una carpeta temporal.
  }
});
cpSync(`${dist}/standalone`, copia, { recursive: true });
rmSync(join(copia, "data"), { recursive: true, force: true });
cpSync(`${dist}/static`, join(copia, dist, "static"), { recursive: true });
process.env.DATA_DIR = `${process.cwd()}/data/e2e`;
process.env.PORT = "3101";
process.env.HOSTNAME = "127.0.0.1";
await import(pathToFileURL(join(copia, "server.js")).href);
