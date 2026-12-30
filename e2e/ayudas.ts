import AxeBuilder from "@axe-core/playwright";
import { expect, type Page } from "@playwright/test";
import { readFileSync } from "node:fs";

/** Con CAPTURAS=carpeta guarda una imagen de cada pantalla. */
export const capturas = process.env.CAPTURAS;
export const foto = async (page: Page, nombre: string) => {
  if (capturas)
    await page.screenshot({
      path: `${capturas}/${nombre}.png`,
      fullPage: true,
    });
};
export const accesible = async (page: Page) => {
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
  // axe no avisa si el texto es del mismo color que el botón.
  const invisibles = await page.evaluate(() =>
    [...document.querySelectorAll(".boton")]
      .filter((b) => {
        const { color, backgroundColor } = getComputedStyle(b);
        return color === backgroundColor;
      })
      .map((b) => b.textContent),
  );
  expect(invisibles).toEqual([]);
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
export const sinDesborde = async (page: Page) =>
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth - window.innerWidth,
    ),
  ).toBeLessThanOrEqual(0);
export const descargar = async (page: Page, enlace: string) => {
  const espera = page.waitForEvent("download");
  await page.getByRole("link", { name: enlace }).click();
  const d = await espera;
  return {
    nombre: d.suggestedFilename(),
    datos: new Uint8Array(readFileSync(await d.path())),
  };
};
export const entrar = async (page: Page, clave = "clave-de-prueba") => {
  await page.goto("/entrar");
  await page.getByLabel("Contraseña", { exact: true }).fill(clave);
  await page.getByRole("button", { name: "Entrar" }).click();
};
export const cabeEnMovil = async (page: Page, nombre: string) => {
  const medida = page.viewportSize()!;
  await page.setViewportSize({ width: 320, height: 640 });
  await sinDesborde(page);
  await page.setViewportSize({ width: 375, height: 812 });
  await sinDesborde(page);
  await foto(page, `${nombre}-movil`);
  await page.setViewportSize(medida);
};
