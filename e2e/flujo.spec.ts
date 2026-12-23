import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { unzipSync } from "fflate";
import { readFileSync } from "node:fs";

/** Con CAPTURAS=carpeta guarda una imagen de cada pantalla. */
const capturas = process.env.CAPTURAS;
const foto = async (page: Page, nombre: string) => {
  if (capturas)
    await page.screenshot({
      path: `${capturas}/${nombre}.png`,
      fullPage: true,
    });
};
const accesible = async (page: Page) => {
  // Al cambiar de página, Next.js deja el título vacío un instante.
  await expect(page).toHaveTitle(/ANAX/);
  const { violations } = await new AxeBuilder({ page })
    .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"])
    .exclude("iframe")
    .analyze();
  expect(
    violations.map(
      (v) => `${v.id}: ${v.nodes.map((n) => n.target).join(" | ")}`,
    ),
  ).toEqual([]);
};
const sinDesborde = async (page: Page) =>
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth - window.innerWidth,
    ),
  ).toBeLessThanOrEqual(0);
const descargar = async (page: Page, enlace: string) => {
  const espera = page.waitForEvent("download");
  await page.getByRole("link", { name: enlace }).click();
  const d = await espera;
  return {
    nombre: d.suggestedFilename(),
    datos: new Uint8Array(readFileSync(await d.path())),
  };
};
const entrar = async (page: Page, clave = "clave-de-prueba") => {
  await page.goto("/entrar");
  await page.getByLabel("Contraseña", { exact: true }).fill(clave);
  await page.getByRole("button", { name: "Entrar" }).click();
};
const EJEMPLOS = [
  "emitida-web.pdf",
  "emitida-tienda.pdf",
  "recibida-material.pdf",
  "recibida-ordenador.pdf",
  "recibida-restaurante.jpg",
].map((f) => `ejemplos/${f}`);

test.describe.configure({ mode: "serial" });

test("la primera vez se crea la contraseña; después hay que saberla", async ({
  page,
  request,
}) => {
  await page.goto("/archivo");
  await expect(page).toHaveURL(/\/entrar/);
  expect((await request.get("/api/copia")).status()).toBe(401);
  await expect(
    page.getByRole("heading", { name: "Crea tu contraseña" }),
  ).toBeVisible();
  await accesible(page);
  await foto(page, "00-crear-contrasena");
  await page.getByLabel("Contraseña", { exact: true }).fill("clave-de-prueba");
  await page.getByRole("button", { name: "Crear y entrar" }).click();
  await expect(page).toHaveURL(/\/inicio/);

  await page.context().clearCookies();
  await page.goto("/entrar");
  await page.getByLabel("Contraseña", { exact: true }).fill("otra");
  await page.getByRole("button", { name: "Entrar" }).click();
  await expect(page.getByRole("alert").first()).toContainText("no es correcta");
  await accesible(page);
  await foto(page, "01-entrar");
});

test("el negocio de ejemplo enseña la aplicación llena y se borra", async ({
  page,
}) => {
  await entrar(page);
  await page.getByRole("button", { name: "Ver un ejemplo" }).click();
  await expect(
    page.getByRole("heading", { name: "Cuarto trimestre 2026" }),
  ).toBeVisible();
  // Estas cuatro se leen de verdad, dos de ellas desde una foto.
  await expect(page.getByRole("link", { name: /^Revisar/ })).toHaveCount(4, {
    timeout: 60_000,
  });
  await expect(page.locator(".pendientes")).toContainText("Taverna del Raval");
  await accesible(page);
  await foto(page, "30-ejemplo");
  await page.getByRole("tab", { name: /IVA soportado/ }).click();
  await page.getByLabel("Buscar en esta hoja").fill("coworking");
  await expect(page.getByRole("tabpanel").getByRole("row")).toHaveCount(4);
  await page.getByRole("tab", { name: "Resumen" }).click();
  await accesible(page);
  await foto(page, "31-resumen");
  await page.getByRole("link", { name: /^Revisar .*Cruce/ }).click();
  await expect(page.getByLabel("Base imponible")).toHaveValue("47,11");
  await page.waitForTimeout(capturas ? 800 : 0);
  await accesible(page);
  await foto(page, "32-revisar-foto");
  await page.getByRole("link", { name: "Archivo" }).click();
  await page.locator(".columnas a").nth(1).hover();
  await expect(page.locator(".globo")).toContainText("Repercutido");
  await accesible(page);
  await foto(page, "33-archivo");
  await page.getByRole("button", { name: "Empezar con mi negocio" }).click();
  await page
    .getByRole("button", { name: "Borrar el ejemplo y empezar" })
    .click();
  await expect(page).toHaveURL(/\/inicio/);
});

test("ciclo completo de un trimestre", async ({ page }) => {
  const fallos: string[] = [];
  page.on("console", (m) => {
    if (m.type() === "error" && !/40[49]/.test(m.text())) fallos.push(m.text());
  });
  page.on("pageerror", (e) => fallos.push(String(e)));

  await test.step("primera configuración", async () => {
    await entrar(page);
    await expect(page).toHaveURL(/\/inicio/);
    await page.getByLabel("Nombre o razón social").fill("Marina Soler Vidal");
    await page.getByLabel("NIF").fill("12345678Z");
    await page.getByLabel("Trimestre").selectOption("1");
    await page.getByLabel("Año").fill("2026");
    await accesible(page);
    await foto(page, "02-inicio");
    await page.getByRole("button", { name: "Empezar" }).click();
    await expect(
      page.getByRole("heading", { name: "Primer trimestre 2026" }),
    ).toBeVisible();
    await foto(page, "03-vacio");
  });

  await test.step("sube cinco facturas a la vez", async () => {
    await page.getByTestId("archivos").setInputFiles(EJEMPLOS);
    await expect(page.getByRole("link", { name: /^Revisar/ })).toHaveCount(5, {
      timeout: 60_000,
    });
    await expect(page.getByText("0,00 €").first()).toBeVisible();
    await accesible(page);
    await foto(page, "04-pendientes");
  });

  await test.step("no deja finalizar con facturas sin revisar", async () => {
    await page.getByRole("button", { name: "Finalizar trimestre" }).click();
    await expect(page.getByRole("dialog")).toContainText(
      "Quedan 5 facturas sin revisar",
    );
    await page.keyboard.press("Escape");
    await expect(page.getByRole("dialog")).toBeHidden();
  });

  await test.step("revisa y confirma una por una", async () => {
    await page
      .getByRole("link", { name: /^Revisar/ })
      .first()
      .click();
    await expect(
      page.getByRole("heading", { name: "Revisa los datos" }),
    ).toBeVisible();
    await page.waitForTimeout(capturas ? 1500 : 0);
    await accesible(page);
    await foto(page, "05-revisar");
    for (let quedan = 5; quedan > 0; quedan--) {
      await expect(page.getByLabel("Nº de factura")).not.toHaveValue("");
      if (quedan === 1) await foto(page, "06-revisar-ultima");
      const antes = page.url();
      await page.getByRole("button", { name: "Confirmar e importar" }).click();
      await page.waitForURL((u) => u.href !== antes);
    }
    await expect(page).toHaveURL(/trimestre\/\d+\?nueva=/);
  });

  await test.step("la cuenta y el Excel cuadran", async () => {
    const cuenta = page.locator(".cuenta-iva");
    await expect(cuenta).toContainText("Repercutido".toLowerCase());
    await foto(page, "07-libro");
    await page.getByRole("tab", { name: /IVA soportado/ }).click();
    await expect(page.getByRole("tabpanel").getByRole("row")).toHaveCount(6);
    await foto(page, "08-soportado");
    await accesible(page);
    const excel = await descargar(page, "Descargar Excel");
    expect(excel.nombre).toBe("IVA Primer trimestre 2026.xlsx");
    expect(Object.keys(unzipSync(excel.datos))).toContain("xl/workbook.xml");
  });

  await test.step("avisa de un duplicado al añadir a mano", async () => {
    await page.getByRole("link", { name: "Añadir a mano" }).click();
    await page.getByRole("button", { name: "Confirmar e importar" }).click();
    await expect(page.getByRole("alert").first()).toContainText("Faltan datos");
    await accesible(page);
    await foto(page, "09-a-mano-errores");
    await page.getByText("Un proveedor, a mí").click();
    await page.getByLabel("Nombre del proveedor").fill("Papelería Norte SL");
    await page.getByLabel("Nº de factura").fill("P-77");
    await page.getByLabel("Fecha").fill("2026-03-10");
    await page.getByLabel("Base imponible").fill("100");
    await page.getByLabel("Porcentaje de IVA").fill("21");
    await expect(page.getByLabel("Importe de IVA")).toHaveValue("21,00");
    await page.getByRole("button", { name: "Confirmar e importar" }).click();
    await expect(page.getByRole("link", { name: "P-77" })).toBeVisible();

    await page.getByRole("link", { name: "Añadir a mano" }).click();
    await page.getByText("Un proveedor, a mí").click();
    await page.getByLabel("Nombre del proveedor").fill("Papelería Norte SL");
    await page.getByLabel("Nº de factura").fill("P-77");
    await page.getByLabel("Fecha").fill("2026-03-10");
    await page.getByLabel("Base imponible").fill("100");
    await page.getByLabel("Porcentaje de IVA").fill("21");
    await page.getByRole("button", { name: "Confirmar e importar" }).click();
    await expect(
      page.getByRole("button", { name: "Importar de todas formas" }),
    ).toBeVisible();
    await page.getByRole("link", { name: "Primer trimestre 2026" }).click();
  });

  await test.step("corrige y elimina una factura importada", async () => {
    await page.getByRole("tab", { name: /IVA soportado/ }).click();
    await page.getByRole("link", { name: "P-77" }).click();
    await page.getByLabel("Base imponible").fill("200");
    await page.getByRole("button", { name: "Guardar cambios" }).click();
    await expect(page.getByRole("tabpanel")).toContainText("42,00");
    await page.getByRole("link", { name: "P-77" }).click();
    await page.getByRole("button", { name: "Eliminar" }).click();
    await page
      .getByRole("dialog")
      .getByRole("button", { name: "Eliminar factura" })
      .click();
    await expect(page).toHaveURL(/trimestre\/\d+$/);
    await expect(page.getByRole("link", { name: "P-77" })).toHaveCount(0);
  });

  await test.step("finaliza con nombre y descarga la carpeta", async () => {
    await page.getByRole("button", { name: "Finalizar trimestre" }).click();
    const dialogo = page.getByRole("dialog");
    await expect(dialogo.getByLabel("Nombre de la carpeta")).toHaveValue(
      "Primer trimestre 2026",
    );
    await accesible(page);
    await foto(page, "10-finalizar");
    await dialogo.getByRole("button", { name: "Finalizar trimestre" }).click();
    await expect(
      page.getByRole("region", { name: "Carpeta del trimestre" }),
    ).toBeVisible();
    await accesible(page);
    await foto(page, "11-finalizado");
    const zip = await descargar(page, "Descargar carpeta");
    expect(zip.nombre).toBe("Primer trimestre 2026.zip");
    const dentro = Object.keys(unzipSync(zip.datos));
    expect(dentro.filter((n) => /Facturas emitidas\/.+/.test(n))).toHaveLength(
      2,
    );
    expect(dentro.filter((n) => /Facturas recibidas\/.+/.test(n))).toHaveLength(
      3,
    );
    expect(dentro).toContain(
      "Primer trimestre 2026/IVA Primer trimestre 2026.xlsx",
    );
  });

  await test.step("un trimestre finalizado no se puede editar", async () => {
    await page.getByRole("tabpanel").getByRole("link").first().click();
    await expect(page.locator(".ficha")).toBeVisible();
    await expect(page.getByRole("button", { name: /Guardar/ })).toHaveCount(0);
    await accesible(page);
    await foto(page, "12-ficha");
    await page.getByRole("link", { name: "Primer trimestre 2026" }).click();
  });

  await test.step("empieza el siguiente en blanco", async () => {
    await page.getByRole("button", { name: "Nuevo trimestre" }).click();
    await expect(page.getByRole("dialog")).toContainText(
      "Segundo trimestre 2026",
    );
    await page.getByRole("button", { name: "Crear trimestre" }).click();
    await expect(
      page.getByRole("heading", { name: "Segundo trimestre 2026" }),
    ).toBeVisible();
    await expect(page.locator(".igual")).toContainText("0,00 €");
    await page.getByRole("link", { name: "Archivo" }).click();
    await expect(
      page.getByRole("link", { name: "Primer trimestre 2026", exact: true }),
    ).toBeVisible();
    await accesible(page);
    await foto(page, "13-archivo");
    await page.getByRole("link", { name: "Ajustes" }).click();
    await expect(page.getByRole("heading", { name: "Ajustes" })).toBeVisible();
    await accesible(page);
    await foto(page, "14-ajustes");
    await page.getByLabel("Contraseña actual").fill("clave-de-prueba");
    await page.getByLabel("Contraseña nueva").fill("clave-de-prueba-2");
    await page.getByRole("button", { name: "Cambiar contraseña" }).click();
    await expect(page.getByText("Contraseña cambiada")).toBeVisible();
    await page.reload();
    await expect(page.getByRole("heading", { name: "Ajustes" })).toBeVisible();
  });
  expect(fallos).toEqual([]);
});

test("en el móvil todo cabe y se puede escanear", async ({ browser }) => {
  const contexto = await browser.newContext({
    viewport: { width: 375, height: 812 },
    deviceScaleFactor: 2,
    hasTouch: true,
    isMobile: true,
  });
  const page = await contexto.newPage();
  await entrar(page, "clave-de-prueba-2");
  await expect(
    page.getByRole("button", { name: "Escanear factura" }),
  ).toBeVisible();
  await sinDesborde(page);
  await page
    .getByTestId("archivos")
    .setInputFiles("ejemplos/recibida-restaurante.jpg");
  await expect(page.getByRole("alert").first()).toContainText(
    "recibida-restaurante",
  );
  await foto(page, "20-movil-repetida");

  await page.goto("/archivo");
  await sinDesborde(page);
  await foto(page, "21-movil-archivo");
  await page
    .getByRole("link", { name: "Primer trimestre 2026", exact: true })
    .click();
  await expect(page.locator(".finalizado")).toBeVisible();
  await sinDesborde(page);
  await accesible(page);
  await foto(page, "22-movil-finalizado");
  await page.getByRole("button", { name: "Reabrir para corregir" }).click();
  await page.getByRole("button", { name: "Reabrir trimestre" }).click();
  await expect(
    page.getByRole("button", { name: "Escanear factura" }),
  ).toBeVisible();
  await foto(page, "23-movil-libro");
  await page.getByRole("tab", { name: /IVA soportado/ }).click();
  await page.getByRole("tabpanel").getByRole("link").last().click();
  await expect(
    page.getByRole("button", { name: "Guardar cambios" }),
  ).toBeVisible();
  await sinDesborde(page);
  await accesible(page);
  await foto(page, "24-movil-factura");
  await page.goto("/ajustes");
  await sinDesborde(page);
  await contexto.close();
});
