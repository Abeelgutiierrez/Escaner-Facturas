// Compila y arranca la aplicación en modo demostración, con datos nuevos, para las pruebas e2e.
import { spawnSync } from "node:child_process";
import { cpSync, mkdirSync, rmSync } from "node:fs";

const dist = ".next-e2e";
const datos = "./data/e2e";
rmSync(datos, { recursive: true, force: true });
mkdirSync(datos, { recursive: true });
Object.assign(process.env, {
  NEXT_DIST_DIR: dist,
  DATA_DIR: datos,
  PANEL_PASSWORD: "clave-de-prueba",
  LECTOR: "simulado",
  LECTOR_ESPERA: "300",
});
const build = spawnSync("npx next build", { stdio: "inherit", shell: true });
if (build.status) process.exit(build.status);
cpSync(`${dist}/static`, `${dist}/standalone/${dist}/static`, {
  recursive: true,
});
process.env.DATA_DIR = `${process.cwd()}/data/e2e`;
process.env.PORT = "3101";
process.env.HOSTNAME = "127.0.0.1";
await import(`../${dist}/standalone/server.js`);
