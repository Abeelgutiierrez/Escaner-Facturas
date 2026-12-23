import type { MetadataRoute } from "next";

/** Permite añadir la aplicación a la pantalla de inicio del móvil. */
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "ANAX Facturas",
    short_name: "Facturas",
    start_url: "/",
    display: "standalone",
    background_color: "#f2f3f5",
    theme_color: "#000000",
    lang: "es",
    icons: [{ src: "/icon.svg", sizes: "any", type: "image/svg+xml" }],
  };
}
