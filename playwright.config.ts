import { defineConfig } from "@playwright/test";

// En un equipo sin el Chromium de Playwright: PW_CHANNEL=msedge npm run test:e2e
export default defineConfig({
  testDir: "./e2e",
  fullyParallel: false,
  workers: 1,
  timeout: 90_000,
  expect: { timeout: 15_000 },
  use: {
    baseURL: "http://127.0.0.1:3101",
    channel: process.env.PW_CHANNEL,
    // Una cámara de mentira, para probar la foto en el momento.
    launchOptions: {
      args: [
        "--use-fake-device-for-media-stream",
        "--use-fake-ui-for-media-stream",
      ],
    },
    locale: "es-ES",
    timezoneId: "Europe/Madrid",
    trace: "retain-on-failure",
  },
  webServer: {
    // Se prueba la versión de producción, la misma que lleva la imagen Docker.
    command: "node scripts/servidor-pruebas.mjs",
    url: "http://127.0.0.1:3101/api/health",
    reuseExistingServer: false,
    timeout: 240_000,
  },
});
