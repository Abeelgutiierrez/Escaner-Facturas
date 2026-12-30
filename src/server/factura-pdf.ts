import path from "node:path";
import { GlobalFonts, PDFDocument, type SKRSContext2D } from "@napi-rs/canvas";
import { euros, numero, porcentaje } from "@/domain/dinero";
import { cuentaDe, importeDe, type Emision } from "@/domain/emision";
import type { Datos } from "@/domain/factura";
import { fechaCorta } from "@/domain/trimestre";

/** Factura en PDF, tamaño A4 y con texto de verdad: se puede copiar, buscar y volver a leer. */
const ANCHO = 595;
const ALTO = 842;
const MARGEN = 48;
const DERECHA = ANCHO - MARGEN;
const TEXTO = "AnaxTexto";
const TITULOS = "AnaxTitulos";
let listas = false;
function tipografias() {
  if (listas) return;
  const f = (n: string) => path.join(process.cwd(), "src/app/fonts", n);
  GlobalFonts.registerFromPath(f("instrument-sans.woff2"), TEXTO);
  GlobalFonts.registerFromPath(f("unbounded.woff2"), TITULOS);
  listas = true;
}

/** Parte un texto en renglones que caben en el ancho. */
function renglones(c: SKRSContext2D, texto: string, ancho: number) {
  const salida: string[] = [];
  for (const parrafo of texto.split("\n")) {
    let linea = "";
    for (let palabra of parrafo.split(/\s+/)) {
      if (linea && c.measureText(`${linea} ${palabra}`).width > ancho) {
        salida.push(linea);
        linea = "";
      }
      // Una palabra más larga que el renglón, como una dirección web.
      while (c.measureText(palabra).width > ancho && palabra.length > 1) {
        let n = palabra.length - 1;
        while (n > 1 && c.measureText(palabra.slice(0, n)).width > ancho) n--;
        salida.push(palabra.slice(0, n));
        palabra = palabra.slice(n);
      }
      linea = linea ? `${linea} ${palabra}` : palabra;
    }
    salida.push(linea);
  }
  return salida;
}

export function crearPdf(e: Emision, d: Datos): Buffer {
  tipografias();
  const doc = new PDFDocument({
    title: `Factura ${d.numero}`,
    author: e.emisor.nombre,
  });
  let c!: SKRSContext2D;
  let y = 0;
  const escribir = (
    texto: string,
    x: number,
    {
      peso = 400,
      cuerpo = 10,
      titulos = false,
      derecha = false,
      color = "#0e0f12",
      alto = y,
    } = {},
  ) => {
    c.font = `${peso} ${cuerpo}px ${titulos ? TITULOS : TEXTO}`;
    c.fillStyle = color;
    c.textAlign = derecha ? "right" : "left";
    c.fillText(texto, x, alto);
  };
  const raya = (grosor = 1.5, color = "#0e0f12") => {
    c.fillStyle = color;
    c.fillRect(MARGEN, y, DERECHA - MARGEN, grosor);
  };
  const gris = { color: "#4d515b" };
  const COL = { cantidad: 330, precio: 412, iva: 462 };
  const cabeceraTabla = () => {
    raya(2);
    y += 17;
    escribir("Concepto", MARGEN, gris);
    escribir("Cantidad", COL.cantidad, { ...gris, derecha: true });
    escribir("Precio", COL.precio, { ...gris, derecha: true });
    escribir("IVA", COL.iva, { ...gris, derecha: true });
    escribir("Importe", DERECHA, { ...gris, derecha: true });
    y += 9;
    raya(0.7, "#b9c2d3");
  };
  const pagina = (primera: boolean) => {
    if (!primera) doc.endPage();
    c = doc.beginPage(ANCHO, ALTO) as unknown as SKRSContext2D;
    y = MARGEN + 22;
    if (primera) return;
    escribir(`Factura ${d.numero}`, MARGEN, { peso: 600, cuerpo: 11 });
    y += 16;
    cabeceraTabla();
  };
  const sitio = (alto: number) => {
    if (y + alto > ALTO - MARGEN) pagina(false);
  };

  pagina(true);
  escribir(e.rectifica ? "Factura rectificativa" : "Factura", MARGEN, {
    peso: 700,
    cuerpo: e.rectifica ? 20 : 28,
    titulos: true,
  });
  escribir(`Número ${d.numero}`, DERECHA, {
    peso: 600,
    cuerpo: 12,
    derecha: true,
    alto: y - 12,
  });
  escribir(`Fecha ${fechaCorta(d.fecha)}`, DERECHA, {
    cuerpo: 11,
    derecha: true,
    alto: y + 4,
  });
  y += 46;

  // Emisor y cliente, uno al lado del otro.
  const mitad = (DERECHA - MARGEN) / 2;
  const arriba = y;
  let abajo = y;
  const parte = (
    x: number,
    titulo: string,
    p: { nombre: string; nif: string; domicilio: string },
  ) => {
    y = arriba;
    escribir(titulo, x, gris);
    y += 17;
    c.font = `600 12px ${TEXTO}`;
    for (const r of renglones(c, p.nombre, mitad - 24)) {
      escribir(r, x, { peso: 600, cuerpo: 12 });
      y += 15;
    }
    escribir(`NIF ${p.nif}`, x);
    y += 14;
    c.font = `400 10px ${TEXTO}`;
    for (const r of renglones(c, p.domicilio, mitad - 24)) {
      escribir(r, x);
      y += 14;
    }
    abajo = Math.max(abajo, y);
  };
  parte(MARGEN, "De", e.emisor);
  parte(MARGEN + mitad, "Cliente", e.cliente);
  y = abajo + 22;

  cabeceraTabla();
  y += 18;
  for (const linea of e.conceptos) {
    c.font = `400 10px ${TEXTO}`;
    const texto = renglones(c, linea.texto, COL.cantidad - MARGEN - 62);
    const alto = texto.length * 14 + 10;
    if (y + alto > ALTO - MARGEN) {
      pagina(false);
      y += 18;
    }
    escribir(numero(linea.cantidad).replace(/,00$/, ""), COL.cantidad, {
      derecha: true,
    });
    escribir(numero(linea.precio), COL.precio, { derecha: true });
    escribir(porcentaje(linea.tipo), COL.iva, { derecha: true });
    escribir(euros(importeDe(linea)), DERECHA, { derecha: true, peso: 600 });
    for (const r of texto) {
      escribir(r, MARGEN);
      y += 14;
    }
    y += 10;
  }

  const cuenta = cuentaDe(e);
  sitio(cuenta.lineas.length * 34 + 110);
  y -= 6;
  raya(2);
  y += 22;
  const X = 330;
  const total = (texto: string, valor: string) => {
    escribir(texto, X, gris);
    escribir(valor, DERECHA, { derecha: true });
    y += 17;
  };
  for (const l of cuenta.lineas) {
    total("Base imponible", euros(l.base));
    total(l.tipo ? `IVA ${porcentaje(l.tipo)}` : "IVA 0 %", euros(l.cuota));
  }
  if (e.retencion)
    total(
      `Retención IRPF ${porcentaje(e.retencion)}`,
      euros(-cuenta.retencion),
    );
  y += 14;
  escribir("Total", X, { peso: 600, cuerpo: 13 });
  escribir(euros(cuenta.total), DERECHA, {
    peso: 700,
    cuerpo: 19,
    titulos: true,
    derecha: true,
  });
  y += 40;

  const pie = [
    ...e.menciones,
    ...(e.emisor.pago && cuenta.total > 0
      ? [`Forma de pago: ${e.emisor.pago}`]
      : []),
  ];
  for (const t of pie) {
    c.font = `400 10px ${TEXTO}`;
    const l = renglones(c, t, DERECHA - MARGEN);
    sitio(l.length * 14 + 8);
    for (const r of l) {
      escribir(r, MARGEN);
      y += 14;
    }
    y += 8;
  }
  doc.endPage();
  return doc.close();
}
