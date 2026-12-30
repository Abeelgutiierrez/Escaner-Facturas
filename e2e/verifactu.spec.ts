import { expect, test, type Page } from "@playwright/test";
import { writeFileSync } from "node:fs";
import { certificadoDePrueba } from "../scripts/hacienda-simulada";
import {
  accesible,
  cabeEnMovil,
  capturas,
  descargar,
  entrar,
  foto,
} from "./ayudas";

/** Otra instalación, con Verifactu en pruebas y una Hacienda simulada detrás. */
test.use({ baseURL: "http://127.0.0.1:3102" });
test.describe.configure({ mode: "serial" });

const facturar = async (page: Page, cliente: string) => {
  await page.goto("/facturar");
  await page.getByRole("combobox", { name: /Buscar/ }).fill(cliente);
  await page.keyboard.press("Enter");
  await page.getByLabel("Concepto", { exact: true }).fill("Diseño de carteles");
  await page.getByLabel("Precio sin IVA").fill("100");
  await page.getByLabel("Retención IRPF").selectOption("1500");
};
const hacerla = async (page: Page) => {
  await page.getByRole("button", { name: /^Hacer la/ }).click();
  await page.getByRole("button", { name: "Sí, hacerla" }).click();
  await expect(page).toHaveURL(/hecha=1/);
};

test("sin certificado avisa, no factura, y se carga en Ajustes", async ({
  page,
}, info) => {
  await page.goto("/entrar");
  await page.getByLabel("Contraseña", { exact: true }).fill("clave-de-prueba");
  await page
    .getByRole("button")
    .filter({ hasText: /contraseña|Entrar/i })
    .last()
    .click();
  await expect(page).toHaveURL(/\/inicio/);
  await page.getByLabel("Nombre o razón social").fill("Marina Soler Vidal");
  await page.getByLabel("NIF").fill("12345678Z");
  await page.getByRole("button", { name: "Empezar" }).click();
  await expect(page.locator(".avisos-hacienda")).toContainText(
    "Falta tu certificado digital",
  );
  await page.locator(".avisos-hacienda a").click();
  const datos = page
    .locator("section")
    .filter({ hasText: "Tu negocio" })
    .last();
  await datos
    .getByLabel("Domicilio fiscal")
    .fill("Carrer de la Font 12, 08221 Terrassa");
  await datos.getByRole("button", { name: "Guardar cambios" }).click();
  await expect(datos.getByRole("status")).toBeVisible();

  const { p12, contrasena } = certificadoDePrueba();
  const archivo = info.outputPath("certificado.p12");
  writeFileSync(archivo, p12);
  await page.getByLabel(/^Tu certificado digital/).setInputFiles(archivo);
  await page
    .getByLabel("Contraseña del certificado", { exact: true })
    .fill("equivocada");
  await page.getByRole("button", { name: "Cargar el certificado" }).click();
  await expect(page.getByText("no es correcta")).toBeVisible();
  await accesible(page);
  await foto(page, "60-certificado");
  await cabeEnMovil(page, "60-certificado");
  await page
    .getByLabel("Contraseña del certificado", { exact: true })
    .fill(contrasena);
  await page.getByRole("button", { name: "Cargar el certificado" }).click();
  await expect(page.locator("#verifactu")).toContainText("SOLER VIDAL MARINA");
  await expect(page.locator(".avisos-hacienda")).toHaveCount(0);
});

test("la factura lleva QR, se envía sola y Hacienda la acepta", async ({
  page,
}) => {
  await entrar(page);
  await page.goto("/facturar");
  for (const [nombre, nif] of [
    ["Librería Alborada SL", "B12345674"],
    ["Teatro sin Censar SL", "B99999997"],
  ]) {
    await page.getByRole("button", { name: "Nuevo cliente" }).click();
    const alta = page.getByRole("dialog");
    await alta.getByLabel("Nombre o razón social").fill(nombre);
    await alta.getByLabel("NIF").fill(nif);
    await alta.getByLabel("Domicilio fiscal").fill("Calle Mayor 1, Madrid");
    await alta.getByRole("button", { name: "Guardar cliente" }).click();
    await expect(page.locator(".cliente-elegido")).toContainText(nombre);
  }
  await facturar(page, "alborada");
  await expect(
    page.getByRole("article", { name: "Así quedará" }),
  ).toContainText("sin restar la retención: 121,00");
  await accesible(page);
  await foto(page, "61-facturar");
  await cabeEnMovil(page, "61-facturar");
  await hacerla(page);
  await expect(page.locator(".en-hacienda")).toContainText(
    "Hacienda la tiene.",
    {
      timeout: 30_000,
    },
  );
  await page.waitForTimeout(capturas ? 1500 : 0);
  await accesible(page);
  await foto(page, "62-aceptada");
  await cabeEnMovil(page, "62-aceptada");
  const pdf = await descargar(page, "Descargar");
  if (capturas) writeFileSync(`${capturas}/verifactu.pdf`, pdf.datos);
});

test("un NIF que Hacienda no conoce se corrige", async ({ page }) => {
  await entrar(page);
  await facturar(page, "censar");
  await hacerla(page);
  const caja = page.locator(".en-hacienda");
  await expect(caja).toContainText("Enviándose a Hacienda");
  await foto(page, "63-enviando");
  await expect(caja).toContainText("ha encontrado un error", {
    timeout: 60_000,
  });
  await expect(page.locator(".avisos-hacienda")).toContainText("Hacienda");
  await accesible(page);
  await foto(page, "64-con-error");
  await cabeEnMovil(page, "64-con-error");
  await page.getByRole("button", { name: "Corregir y enviar" }).click();
  await accesible(page);
  await foto(page, "65-corregir");
  await page.getByLabel(/Hacienda no lo conoce/).check();
  await page.getByRole("button", { name: "Enviar otra vez" }).click();
  await expect(caja).toContainText("Hacienda la tiene.", { timeout: 60_000 });
});

test("anular, comprobar, descargar y declaración responsable", async ({
  page,
}) => {
  await entrar(page);
  await page.goto("/registro");
  await page
    .getByRole("link", { name: /Teatro sin Censar/ })
    .first()
    .click();
  await page.getByRole("button", { name: "La hice por error" }).click();
  await accesible(page);
  await foto(page, "66-anular");
  await page.getByRole("button", { name: "Sí, anularla" }).click();
  await expect(page.locator(".en-hacienda")).toContainText(
    "Enviando la anulación",
  );
  await expect(page.getByRole("link", { name: "Rectificar" })).toHaveCount(0);
  await foto(page, "67-anulada");
  await page.goto("/registro");
  await expect(page.getByText("Anuladas, no cuentan")).toBeVisible();

  await page.goto("/ajustes#verifactu");
  await page.getByRole("button", { name: "Comprobar los registros" }).click();
  await expect(page.getByText("Los 4 registros están intactos")).toBeVisible();
  await accesible(page);
  await foto(page, "68-ajustes");
  await cabeEnMovil(page, "68-ajustes");
  const xml = await descargar(page, "Descargar registros");
  expect(xml.nombre).toMatch(/\.xml$/);
  expect(new TextDecoder().decode(xml.datos)).toContain("RegistroAnulacion");
  await page
    .getByRole("link", { name: "Declaración responsable del programa" })
    .click();
  await expect(page.getByRole("heading", { level: 1 })).toContainText(
    "Declaración responsable del sistema informático de facturación",
  );
  await accesible(page);
  await foto(page, "69-declaracion");
  await cabeEnMovil(page, "69-declaracion");
});

test("un trabajo de otro trimestre va al suyo", async ({ page }) => {
  await entrar(page);
  await facturar(page, "alborada");
  // En el móvil, la barra fija de abajo no puede tapar el campo.
  await page.setViewportSize({ width: 375, height: 700 });
  await page.getByRole("button", { name: "El trabajo se hizo otro" }).click();
  const trabajo = page.getByLabel("Fecha del trabajo", { exact: true });
  await expect
    .poll(() =>
      trabajo.evaluate((e) => {
        const r = e.getBoundingClientRect();
        return e.contains(
          document.elementFromPoint(r.x + r.width / 2, r.bottom - 4),
        );
      }),
    )
    .toBe(true);
  if (capturas) await page.screenshot({ path: `${capturas}/71-movil.png` });
  await page.setViewportSize({ width: 1280, height: 800 });
  await trabajo.fill(`${new Date().getFullYear() - 1}-12-28`);
  await hacerla(page);
  await expect(page.locator(".hecha")).toContainText("Cuarto trimestre");
  await expect(page.locator(".ficha")).toContainText("Fecha del trabajo28/12/");
  await page.waitForTimeout(capturas ? 1500 : 0);
  await accesible(page);
  await foto(page, "70-otro-trimestre");
  await cabeEnMovil(page, "70-otro-trimestre");
  const pdf = await descargar(page, "Descargar");
  if (capturas) writeFileSync(`${capturas}/trabajo.pdf`, pdf.datos);
});
