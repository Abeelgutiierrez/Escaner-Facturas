import { strToU8, zipSync } from "fflate";

/**
 * Generador mínimo de libros de Excel (solo escritura).
 *
 * Los textos se guardan siempre como texto, nunca como fórmula: lo que ponga
 * una factura no puede ejecutarse al abrir el archivo.
 */
const FUENTES = [
  `<font><sz val="11"/><color rgb="FF0E0F12"/><name val="Calibri"/></font>`,
  `<font><b/><sz val="18"/><color rgb="FF0E0F12"/><name val="Calibri"/></font>`,
  `<font><b/><sz val="11"/><color rgb="FFFFFFFF"/><name val="Calibri"/></font>`,
  `<font><b/><sz val="11"/><color rgb="FF0E0F12"/><name val="Calibri"/></font>`,
  `<font><sz val="11"/><color rgb="FF4D515B"/><name val="Calibri"/></font>`,
  `<font><u/><sz val="11"/><color rgb="FF1858D6"/><name val="Calibri"/></font>`,
  `<font><b/><sz val="14"/><color rgb="FF0E0F12"/><name val="Calibri"/></font>`,
];
const FONDOS = [
  `<fill><patternFill patternType="none"/></fill>`,
  `<fill><patternFill patternType="gray125"/></fill>`,
  ...["FF0E0F12", "FFF2F3F5", "FFE3EDFF"].map(
    (c) =>
      `<fill><patternFill patternType="solid"><fgColor rgb="${c}"/><bgColor indexed="64"/></patternFill></fill>`,
  ),
];
const linea = (lado: string, estilo: string, color: string) =>
  `<${lado} style="${estilo}"><color rgb="${color}"/></${lado}>`;
const BORDES = [
  `<border><left/><right/><top/><bottom/><diagonal/></border>`,
  `<border><left/><right/><top/>${linea("bottom", "thin", "FFDCDFE5")}<diagonal/></border>`,
  `<border><left/><right/>${linea("top", "medium", "FF0E0F12")}<bottom/><diagonal/></border>`,
];
const EUROS = 164;
const FECHA = 165;
const PCT = 166;
const PCT1 = 167;
const FORMATOS: [number, string][] = [
  [EUROS, `#,##0.00\\ "€"`],
  [FECHA, "dd/mm/yyyy"],
  [PCT, "0\\ %"],
  [PCT1, "0.0#\\ %"],
];
/** [fuente, fondo, borde, formato, alineación] */
const ESTILOS = {
  normal: [0, 0, 0, 0, ""],
  titulo: [1, 0, 0, 0, ""],
  nota: [4, 0, 0, 0, ""],
  cabecera: [2, 2, 0, 0, "left"],
  cabeceraNum: [2, 2, 0, 0, "right"],
  texto: [0, 0, 1, 49, ""],
  fecha: [0, 0, 1, FECHA, "left"],
  euros: [0, 0, 1, EUROS, ""],
  pct: [0, 0, 1, PCT, ""],
  pct1: [0, 0, 1, PCT1, ""],
  pctIzq: [0, 0, 1, PCT, "left"],
  pct1Izq: [0, 0, 1, PCT1, "left"],
  enlace: [5, 0, 1, 49, "left"],
  total: [3, 3, 2, 0, ""],
  totalEuros: [3, 3, 2, EUROS, ""],
  resultado: [6, 4, 2, 0, ""],
  resultadoEuros: [6, 4, 2, EUROS, ""],
} as const;
export type Estilo = keyof typeof ESTILOS;
/** Alto de fila (puntos) de los estilos con letra más grande. */
const ALTOS: Partial<Record<Estilo, number>> = {
  titulo: 28,
  resultado: 24,
  resultadoEuros: 24,
  cabecera: 20,
  cabeceraNum: 20,
};
const NOMBRES = Object.keys(ESTILOS) as Estilo[];

export type Celda = {
  v?: string | number;
  /** Fórmula sin el signo igual; `v` es su resultado ya calculado. */
  f?: string;
  s?: Estilo;
  /** Ruta relativa a otro archivo de la misma carpeta. */
  enlace?: string;
} | null;
export type Hoja = {
  nombre: string;
  anchos: number[];
  filas: Celda[][];
  /** Número de filas de arriba que quedan fijas al desplazarse. */
  fijas?: number;
  /** Rango con filtro, por ejemplo «A4:J20». */
  filtro?: string;
  apaisada?: boolean;
};

const xml = (s: string) =>
  s
    // Caracteres que XML no admite.
    .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\ufffe\uffff]/g, "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");

/** 0 → A, 25 → Z, 26 → AA */
export function columna(i: number): string {
  return (
    (i >= 26 ? columna(Math.floor(i / 26) - 1) : "") +
    String.fromCharCode(65 + (i % 26))
  );
}
/** Fecha ISO como número de serie de Excel. */
export const serie = (iso: string) =>
  Math.round(Date.parse(`${iso}T00:00:00Z`) / 86_400_000) + 25569;

const CABECERA = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n`;
const NS = `xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"`;
const REL =
  "http://schemas.openxmlformats.org/officeDocument/2006/relationships";
const PAQ = "http://schemas.openxmlformats.org/package/2006";

function hojaXml(h: Hoja, activa: boolean) {
  const enlaces: { ref: string; destino: string }[] = [];
  const filas = h.filas
    .map((fila, r) => {
      const celdas = fila
        .map((c, i) => {
          if (!c) return "";
          const ref = `${columna(i)}${r + 1}`;
          const s = ` s="${NOMBRES.indexOf(c.s ?? "normal")}"`;
          if (c.enlace) enlaces.push({ ref, destino: c.enlace });
          if (c.f)
            return `<c r="${ref}"${s}><f>${xml(c.f)}</f><v>${c.v ?? 0}</v></c>`;
          if (typeof c.v === "number")
            return `<c r="${ref}"${s}><v>${c.v}</v></c>`;
          if (!c.v) return `<c r="${ref}"${s}/>`;
          return `<c r="${ref}"${s} t="inlineStr"><is><t xml:space="preserve">${xml(c.v)}</t></is></c>`;
        })
        .join("");
      const alto = Math.max(
        17,
        ...fila.map((c) => ALTOS[c?.s ?? "normal"] ?? 0),
      );
      return `<row r="${r + 1}" ht="${alto}" customHeight="1">${celdas}</row>`;
    })
    .join("");
  const panel = h.fijas
    ? `<pane ySplit="${h.fijas}" topLeftCell="A${h.fijas + 1}" activePane="bottomLeft" state="frozen"/><selection pane="bottomLeft"/>`
    : "";
  const hoja =
    `${CABECERA}<worksheet ${NS}><sheetPr><pageSetUpPr fitToPage="1"/></sheetPr>` +
    `<sheetViews><sheetView showGridLines="0"${activa ? ' tabSelected="1"' : ""} workbookViewId="0">${panel}</sheetView></sheetViews>` +
    `<sheetFormatPr defaultRowHeight="17" customHeight="1"/>` +
    `<cols>${h.anchos.map((a, i) => `<col min="${i + 1}" max="${i + 1}" width="${a}" customWidth="1"/>`).join("")}</cols>` +
    `<sheetData>${filas}</sheetData>` +
    (h.filtro ? `<autoFilter ref="${h.filtro}"/>` : "") +
    (enlaces.length
      ? `<hyperlinks>${enlaces.map((e, i) => `<hyperlink ref="${e.ref}" r:id="rId${i + 1}"/>`).join("")}</hyperlinks>`
      : "") +
    `<pageMargins left="0.5" right="0.5" top="0.6" bottom="0.6" header="0.3" footer="0.3"/>` +
    `<pageSetup paperSize="9" orientation="${h.apaisada ? "landscape" : "portrait"}" fitToWidth="1" fitToHeight="0"/></worksheet>`;
  const relaciones = enlaces.length
    ? `${CABECERA}<Relationships xmlns="${PAQ}/relationships">${enlaces
        .map(
          (e, i) =>
            `<Relationship Id="rId${i + 1}" Type="${REL}/hyperlink" Target="${xml(e.destino.split("/").map(encodeURIComponent).join("/"))}" TargetMode="External"/>`,
        )
        .join("")}</Relationships>`
    : null;
  return { hoja, relaciones };
}

function estilosXml() {
  const xfs = NOMBRES.map((n) => {
    const [fuente, fondo, borde, formato, alinear] = ESTILOS[n];
    return `<xf numFmtId="${formato}" fontId="${fuente}" fillId="${fondo}" borderId="${borde}" xfId="0" applyNumberFormat="1" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment vertical="center"${alinear ? ` horizontal="${alinear}"` : ""}${n === "enlace" ? ' indent="1"' : ""}/></xf>`;
  });
  return (
    `${CABECERA}<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">` +
    `<numFmts count="${FORMATOS.length}">${FORMATOS.map(([id, f]) => `<numFmt numFmtId="${id}" formatCode="${xml(f)}"/>`).join("")}</numFmts>` +
    `<fonts count="${FUENTES.length}">${FUENTES.join("")}</fonts>` +
    `<fills count="${FONDOS.length}">${FONDOS.join("")}</fills>` +
    `<borders count="${BORDES.length}">${BORDES.join("")}</borders>` +
    `<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>` +
    `<cellXfs count="${xfs.length}">${xfs.join("")}</cellXfs>` +
    `<cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>`
  );
}

export function crearXlsx(hojas: Hoja[]): Uint8Array {
  const n = hojas.length;
  const archivos: Record<string, Uint8Array> = {
    "[Content_Types].xml": strToU8(
      `${CABECERA}<Types xmlns="${PAQ}/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>${hojas.map((_, i) => `<Override PartName="/xl/worksheets/sheet${i + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`).join("")}</Types>`,
    ),
    "_rels/.rels": strToU8(
      `${CABECERA}<Relationships xmlns="${PAQ}/relationships"><Relationship Id="rId1" Type="${REL}/officeDocument" Target="xl/workbook.xml"/></Relationships>`,
    ),
    "xl/workbook.xml": strToU8(
      `${CABECERA}<workbook ${NS}><sheets>${hojas.map((h, i) => `<sheet name="${xml(h.nombre)}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`).join("")}</sheets>` +
        `<definedNames>${hojas
          .map((h, i) =>
            h.filtro
              ? `<definedName name="_xlnm._FilterDatabase" localSheetId="${i}" hidden="1">'${xml(h.nombre)}'!${h.filtro.replace(/([A-Z]+)(\d+)/g, "$$$1$$$2")}</definedName>`
              : "",
          )
          .join(
            "",
          )}</definedNames><calcPr calcId="191029" fullCalcOnLoad="1"/></workbook>`,
    ),
    "xl/_rels/workbook.xml.rels": strToU8(
      `${CABECERA}<Relationships xmlns="${PAQ}/relationships">${hojas.map((_, i) => `<Relationship Id="rId${i + 1}" Type="${REL}/worksheet" Target="worksheets/sheet${i + 1}.xml"/>`).join("")}<Relationship Id="rId${n + 1}" Type="${REL}/styles" Target="styles.xml"/></Relationships>`,
    ),
    "xl/styles.xml": strToU8(estilosXml()),
  };
  hojas.forEach((h, i) => {
    const { hoja, relaciones } = hojaXml(h, i === 0);
    archivos[`xl/worksheets/sheet${i + 1}.xml`] = strToU8(hoja);
    if (relaciones)
      archivos[`xl/worksheets/_rels/sheet${i + 1}.xml.rels`] =
        strToU8(relaciones);
  });
  return zipSync(archivos);
}
