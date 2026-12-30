import type { NextConfig } from "next";

const config: NextConfig = {
  distDir: process.env.NEXT_DIST_DIR || ".next",
  output: "standalone",
  serverExternalPackages: [
    "better-sqlite3",
    "@napi-rs/canvas",
    "pdfjs-dist",
    "tesseract.js",
  ],
  // El lector gratuito carga estos archivos por su ruta: hay que nombrarlos para que viajen con la aplicación.
  outputFileTracingIncludes: {
    "/*": [
      "./ejemplos/**/*",
      // Las tipografías de las facturas en PDF.
      "./src/app/fonts/*",
      "./node_modules/@napi-rs/canvas*/**/*",
      "./node_modules/@tesseract.js-data/spa/4.0.0_best_int/*",
      "./node_modules/pdfjs-dist/package.json",
      "./node_modules/pdfjs-dist/legacy/build/pdf.mjs",
      "./node_modules/pdfjs-dist/legacy/build/pdf.worker.mjs",
      "./node_modules/pdfjs-dist/{cmaps,standard_fonts,wasm,iccs}/**/*",
      "./node_modules/tesseract.js/**/*",
      "./node_modules/tesseract.js-core/*",
      // Lo que Tesseract pide desde su propio proceso.
      "./node_modules/{bmp-js,is-url,node-fetch,regenerator-runtime,tr46,wasm-feature-detect,webidl-conversions,whatwg-url,zlibjs}/**/*",
    ],
  },
  devIndicators: false,
  agentRules: false,
  poweredByHeader: false,
  async headers() {
    return [
      {
        source: "/:path*",
        headers: [
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "Referrer-Policy", value: "same-origin" },
          { key: "X-Frame-Options", value: "SAMEORIGIN" },
          {
            key: "Permissions-Policy",
            value: "camera=(self), microphone=(), geolocation=()",
          },
          {
            key: "Content-Security-Policy",
            value:
              "default-src 'self'; script-src 'self' 'unsafe-inline'" +
              (process.env.NODE_ENV === "development" ? " 'unsafe-eval'" : "") +
              "; style-src 'self' 'unsafe-inline'; img-src 'self' blob: data:; font-src 'self'; connect-src 'self'; frame-src 'self'; frame-ancestors 'self'; object-src 'none'; base-uri 'self'; form-action 'self'",
          },
        ],
      },
    ];
  },
};
export default config;
