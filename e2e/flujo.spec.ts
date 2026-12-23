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
  // A medio aparecer, un diálogo no tiene su contraste final.
  await page.evaluate(() =>
    Promise.all(
      document
        .getAnimations()
        .filter((a) => a.effect?.getComputedTiming().iterations !== Infinity)
        .map((a) => a.finished.catch(() => {})),
    ).then(() => {}),
  );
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
    page.getByRole("heading", { name: "Mete aquí la factura" }),
  ).toBeVisible();
  // Estas cuatro se leen de verdad, dos de ellas desde una foto.
  const pendientes = page.locator(".pendientes a");
  await expect(pendientes).toHaveCount(4, { timeout: 60_000 });
  await expect(page.locator(".pendientes")).toContainText("Taverna del Raval");
  await accesible(page);
  await foto(page, "30-ejemplo");

  await pendientes.filter({ hasText: "Cruce" }).click();
  await expect(
    page.getByRole("heading", { name: "¿Está bien?" }),
  ).toBeVisible();
  await expect(page.locator(".ficha")).toContainText("9,89 € sobre 47,11 €");
  await expect(page.locator(".destino")).toContainText(
    "Gastos, Cuarto trimestre 2026",
  );
  await page.waitForTimeout(capturas ? 800 : 0);
  await accesible(page);
  await foto(page, "32-revisar-foto");

  await page.getByRole("link", { name: "Registro", exact: true }).click();
  await expect(
    page.getByRole("heading", { name: "Cuarto trimestre 2026" }),
  ).toBeVisible();
  await expect(page.getByText("Faltan 4 facturas por comprobar")).toBeVisible();
  await accesible(page);
  await foto(page, "33-registro");
  // Lleno de facturas, también cabe en un móvil estrecho.
  const medida = page.viewportSize()!;
  await page.setViewportSize({ width: 320, height: 640 });
  await sinDesborde(page);
  await page.goto("/");
  await sinDesborde(page);
  await page.goto("/registro");
  await page.setViewportSize(medida);
  await page.getByRole("tab", { name: /Gastos/ }).click();
  await page.getByLabel("Buscar factura").fill("coworking");
  await expect(page.getByRole("tabpanel").getByRole("row")).toHaveCount(3);
  await page
    .getByRole("navigation", { name: "Trimestres" })
    .getByRole("link", { name: /3T 2026/ })
    .click();
  await expect(
    page.getByRole("heading", { name: "Tercer trimestre 2026" }),
  ).toBeVisible();
  await expect(page.getByText("Trimestre finalizado")).toBeVisible();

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
  const guardarAMano = async () => {
    await page.goto("/");
    await page.getByRole("link", { name: /escribirla a mano/ }).click();
    await page.getByText("Un gasto").click();
    await page.getByLabel("Nombre del proveedor").fill("Papelería Norte SL");
    await page.getByLabel("Nº de factura").fill("P-77");
    await page.getByLabel("Fecha").fill("2026-03-10");
    await page.getByLabel("Base imponible").fill("100");
    await page.getByLabel("Porcentaje de IVA").fill("21");
    await expect(page.getByLabel("Importe de IVA")).toHaveValue("21,00");
    await page.getByRole("button", { name: "Guardar" }).click();
  };

  await test.step("primera configuración", async () => {
    await entrar(page);
    await expect(page).toHaveURL(/\/inicio/);
    await page.getByLabel("Nombre o razón social").fill("Marina Soler Vidal");
    await page.getByLabel("NIF").fill("12345678Z");
    await accesible(page);
    await foto(page, "02-inicio");
    await page.getByRole("button", { name: "Elegir otro" }).click();
    await page.getByLabel("Trimestre").selectOption("1");
    await page.getByLabel("Año").fill("2026");
    await page.getByRole("button", { name: "Empezar" }).click();
    await expect(
      page.getByRole("heading", { name: "Mete aquí la factura" }),
    ).toBeVisible();
    await accesible(page);
    await foto(page, "03-vacio");
  });

  await test.step("una factura: se sube, se mira y se guarda", async () => {
    await page.getByTestId("archivos").setInputFiles(EJEMPLOS[0]);
    await expect(page).toHaveURL(/\/factura\//);
    await expect(
      page.getByRole("heading", { name: "¿Está bien?" }),
    ).toBeVisible({ timeout: 60_000 });
    await expect(page.locator(".destino")).toContainText(
      "Ingresos, Primer trimestre 2026",
    );
    await page.waitForTimeout(capturas ? 1500 : 0);
    await accesible(page);
    await foto(page, "05-revisar");
    await page.getByRole("button", { name: "Sí, guardar" }).click();
    await expect(page).toHaveURL(/\?guardada=/);
    await expect(page.locator(".hecha")).toContainText(
      "Ingresos, Primer trimestre 2026",
    );
    await accesible(page);
    await foto(page, "06-guardada");
  });

  await test.step("varias a la vez: se comprueban seguidas", async () => {
    await page.getByTestId("archivos").setInputFiles(EJEMPLOS.slice(1));
    await expect(page.locator(".pendientes a")).toHaveCount(4, {
      timeout: 60_000,
    });
    await foto(page, "04-pendientes");
    await page.goto("/registro");
    await page.getByRole("button", { name: "Finalizar trimestre" }).click();
    await expect(page.getByRole("dialog")).toContainText(
      "Quedan 4 facturas por comprobar",
    );
    await page.getByRole("link", { name: "Ver las pendientes" }).click();
    await page.getByRole("link", { name: "Comprobar todas" }).click();
    for (let quedan = 4; quedan > 0; quedan--) {
      const si = page.getByRole("button", { name: "Sí, guardar" });
      await expect(si).toBeVisible();
      const antes = page.url();
      await si.click();
      await page.waitForURL((u) => u.href !== antes);
    }
    await expect(page).toHaveURL(/\?guardada=/);
  });

  await test.step("la cuenta, el Excel y la carpeta cuadran", async () => {
    await page.getByRole("link", { name: "Registro", exact: true }).click();
    await expect(page.locator(".igual")).toContainText("A pagar a Hacienda");
    await page.getByRole("tab", { name: /Gastos/ }).click();
    await expect(page.getByRole("tabpanel").getByRole("row")).toHaveCount(4);
    await accesible(page);
    await foto(page, "07-registro");
    const excel = await descargar(page, "Descargar el Excel");
    expect(excel.nombre).toBe("IVA Primer trimestre 2026.xlsx");
    expect(Object.keys(unzipSync(excel.datos))).toContain("xl/workbook.xml");
    // La carpeta se puede descargar sin esperar a finalizar.
    const zip = await descargar(page, "Descargar la carpeta");
    expect(Object.keys(unzipSync(zip.datos))).toHaveLength(6);
  });

  await test.step("foto en el momento con la cámara del ordenador", async () => {
    await page.goto("/");
    await page.getByRole("button", { name: "Hacer una foto" }).click();
    const disparar = page.getByRole("button", { name: "Hacer la foto" });
    await expect(disparar).toBeEnabled();
    await expect(disparar).toBeInViewport({ ratio: 1 });
    // La imagen de la cámara se ve grande, sea cual sea su resolución.
    expect(
      (await page.locator(".visor").boundingBox())!.height,
    ).toBeGreaterThan(300);
    await accesible(page);
    await foto(page, "08-camara");
    await disparar.click();
    // La cámara de mentira no enseña una factura: se puede escribir a mano o borrar.
    await expect(
      page.getByRole("heading", { name: "Completa los datos" }),
    ).toBeVisible({ timeout: 60_000 });
    await page.getByRole("button", { name: "Borrar factura" }).click();
    await page
      .getByRole("dialog")
      .getByRole("button", { name: "Borrar factura" })
      .click();
    await expect(
      page.getByRole("heading", { name: "Mete aquí la factura" }),
    ).toBeVisible();
  });

  await test.step("a mano: pide lo que falta y avisa de un duplicado", async () => {
    await page.getByRole("link", { name: /escribirla a mano/ }).click();
    await page.getByRole("button", { name: "Guardar" }).click();
    await expect(page.getByRole("alert").first()).toContainText("Faltan datos");
    await accesible(page);
    await foto(page, "09-a-mano-errores");
    await guardarAMano();
    await expect(page.locator(".hecha")).toContainText("Papelería Norte SL");
    await guardarAMano();
    await expect(
      page.getByRole("button", { name: "Guardar de todas formas" }),
    ).toBeVisible();
  });

  await test.step("corrige y borra una factura guardada", async () => {
    await page.goto("/registro");
    await page.getByRole("tab", { name: /Gastos/ }).click();
    await page.getByRole("link", { name: "Papelería Norte SL" }).click();
    await page.getByRole("button", { name: "Corregir" }).click();
    await page.getByLabel("Base imponible").fill("200");
    await page.getByLabel("Total de la factura").fill("242");
    await page.getByRole("button", { name: "Guardar" }).click();
    await expect(page.getByRole("tabpanel")).toContainText("42,00");
    await page.getByRole("link", { name: "Papelería Norte SL" }).click();
    await page.getByRole("button", { name: "Borrar factura" }).click();
    await page
      .getByRole("dialog")
      .getByRole("button", { name: "Borrar factura" })
      .click();
    await expect(page).toHaveURL(/trimestre\/\d+$/);
    await expect(
      page.getByRole("link", { name: "Papelería Norte SL" }),
    ).toHaveCount(0);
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
    await expect(page.getByText("Trimestre finalizado")).toBeVisible();
    await accesible(page);
    await foto(page, "11-finalizado");
    const zip = await descargar(page, "Descargar la carpeta");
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
    await expect(
      page.getByRole("button", { name: /Guardar|Corregir|Borrar/ }),
    ).toHaveCount(0);
    await accesible(page);
    await foto(page, "12-ficha");
  });

  await test.step("empieza el siguiente en blanco", async () => {
    await page.getByRole("link", { name: "Añadir", exact: true }).click();
    await expect(
      page.getByRole("heading", { name: "Empieza un trimestre" }),
    ).toBeVisible();
    await accesible(page);
    await foto(page, "13-sin-trimestre");
    await page.getByRole("button", { name: "Nuevo trimestre" }).click();
    await expect(page.getByRole("dialog")).toContainText(
      "Segundo trimestre 2026",
    );
    await page.getByRole("button", { name: "Crear trimestre" }).click();
    await expect(
      page.getByRole("heading", { name: "Mete aquí la factura" }),
    ).toBeVisible();
    await page.goto("/archivo");
    await expect(
      page.getByRole("heading", { name: "Segundo trimestre 2026" }),
    ).toBeVisible();
    await expect(page.locator(".igual")).toContainText("0,00 €");
    await page.getByRole("link", { name: "Ajustes" }).click();
    await expect(page.getByRole("heading", { name: "Ajustes" })).toBeVisible();
    await accesible(page);
    await foto(page, "14-ajustes");
    await page.getByLabel("Contraseña actual").fill("clave-de-prueba");
    await page.getByLabel("Contraseña nueva").fill("clave-de-prueba-2");
    await page.getByRole("button", { name: "Cambiar contraseña" }).click();
    await expect(page.getByText("Contraseña cambiada")).toBeVisible();
    await page.reload();
    await page.getByRole("button", { name: "Cerrar sesión" }).click();
    await expect(page).toHaveURL(/\/entrar/);
  });
  expect(fallos).toEqual([]);
});

test("en el móvil todo cabe y se puede hacer una foto", async ({ browser }) => {
  const contexto = await browser.newContext({
    viewport: { width: 375, height: 812 },
    deviceScaleFactor: 2,
    hasTouch: true,
    isMobile: true,
  });
  const page = await contexto.newPage();
  await entrar(page, "clave-de-prueba-2");
  await expect(
    page.getByRole("button", { name: "Hacer una foto" }),
  ).toBeVisible();
  await sinDesborde(page);
  // También en los móviles más estrechos.
  const medida = page.viewportSize()!;
  await page.setViewportSize({ width: 320, height: 640 });
  await sinDesborde(page);
  await page.setViewportSize(medida);
  await accesible(page);
  await foto(page, "20-movil-anadir");
  await page
    .getByTestId("archivos")
    .setInputFiles("ejemplos/recibida-restaurante.jpg");
  await expect(page.getByRole("alert").first()).toContainText(
    "recibida-restaurante",
  );
  await sinDesborde(page);

  await page.goto("/registro");
  await page
    .getByRole("navigation", { name: "Trimestres" })
    .getByRole("link", { name: /1T 2026/ })
    .click();
  await expect(page.getByText("Trimestre finalizado")).toBeVisible();
  await sinDesborde(page);
  await accesible(page);
  await foto(page, "22-movil-registro");
  await page.getByRole("button", { name: "Reabrir para corregir" }).click();
  await page.getByRole("button", { name: "Reabrir trimestre" }).click();
  await expect(
    page.getByRole("button", { name: "Finalizar trimestre" }),
  ).toBeVisible();
  await page.getByRole("tab", { name: /Gastos/ }).click();
  await page.getByRole("tabpanel").getByRole("link").last().click();
  await expect(page.getByRole("button", { name: "Corregir" })).toBeVisible();
  await sinDesborde(page);
  await accesible(page);
  await foto(page, "24-movil-factura");
  // En un móvil pequeño, los datos se ven enteros sin tapar ni desplazar.
  await page.setViewportSize({ width: 375, height: 667 });
  await page.evaluate(() => window.scrollTo(0, 0));
  const abajo = await page
    .locator(".destino")
    .evaluate((e) => e.getBoundingClientRect().bottom);
  const barra = await page
    .locator(".barra-acciones")
    .evaluate((e) => e.getBoundingClientRect());
  expect(abajo).toBeLessThanOrEqual(barra.top);
  expect(barra.bottom).toBeLessThanOrEqual(667);
  if (capturas)
    await page.screenshot({ path: `${capturas}/26-movil-bajo.png` });
  await page.setViewportSize({ width: 375, height: 812 });
  await page.getByRole("button", { name: "Corregir" }).click();
  await sinDesborde(page);
  await foto(page, "25-movil-corregir");
  await page.goto("/ajustes");
  await sinDesborde(page);
  await contexto.close();
});
