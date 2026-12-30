// Compila y arranca la aplicación sin clave ni contraseña, con datos nuevos, para las pruebas e2e.
import { spawn, spawnSync } from "node:child_process";
import { cpSync, mkdirSync, mkdtempSync, rmSync } from "node:fs";
import { createServer } from "node:http";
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
// Aparte, otra instalación con Verifactu en pruebas que envía a una Hacienda simulada.
const conVerifactu = `${process.cwd()}/data/e2e-verifactu`;
rmSync(conVerifactu, { recursive: true, force: true });
mkdirSync(conVerifactu, { recursive: true });
const { nuevaHacienda, servidor } = await import("./hacienda-simulada.ts");
createServer(servidor(nuevaHacienda(20))).listen(3103, "127.0.0.1");
const segunda = spawn(process.execPath, [join(copia, "server.js")], {
  stdio: "inherit",
  env: {
    ...process.env,
    DATA_DIR: conVerifactu,
    PORT: "3102",
    HOSTNAME: "127.0.0.1",
    VERIFACTU: "pruebas",
    VERIFACTU_SERVIDOR: "http://127.0.0.1:3103/",
    PRODUCTOR_NOMBRE: "Programas de Prueba SL",
    PRODUCTOR_NIF: "B76543214",
    PRODUCTOR_DOMICILIO: "Calle Inventada 1, 28001 Madrid",
    PRODUCTOR_FIRMA: "1 de enero de 2027, Madrid",
  },
});
process.on("exit", () => segunda.kill());
for (const s of ["SIGINT", "SIGTERM"]) process.on(s, () => process.exit());

process.env.DATA_DIR = `${process.cwd()}/data/e2e`;
process.env.PORT = "3101";
process.env.HOSTNAME = "127.0.0.1";
await import(pathToFileURL(join(copia, "server.js")).href);
