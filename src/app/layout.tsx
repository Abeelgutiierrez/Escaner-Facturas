import type { Metadata, Viewport } from "next";
import localFont from "next/font/local";
import "./estilos.css";

const texto = localFont({
  src: "./fonts/instrument-sans.woff2",
  weight: "400 700",
  variable: "--fuente-texto",
});
const titulares = localFont({
  src: "./fonts/unbounded.woff2",
  weight: "200 900",
  variable: "--fuente-titulares",
});

export const metadata: Metadata = {
  title: { default: "ANAX Facturas", template: "%s | ANAX Facturas" },
  description: "Escanea tus facturas y ten el IVA del trimestre en Excel.",
  robots: { index: false, follow: false },
};
export const viewport: Viewport = { themeColor: "#000000" };

export default function Raiz({ children }: { children: React.ReactNode }) {
  return (
    <html lang="es" className={`${texto.variable} ${titulares.variable}`}>
      <body>{children}</body>
    </html>
  );
}
