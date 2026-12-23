import { FileSpreadsheet, FileText, Folder } from "lucide-react";

/** Contenido de la carpeta de un trimestre finalizado. */
export function Carpeta({
  nombre,
  archivos,
}: {
  nombre: string;
  archivos: string[];
}) {
  const sueltos = archivos.filter((a) => !a.includes("/"));
  const subcarpetas = ["Facturas emitidas", "Facturas recibidas"].map((s) => ({
    nombre: s,
    archivos: archivos
      .filter((a) => a.startsWith(`${s}/`))
      .map((a) => a.slice(s.length + 1)),
  }));
  return (
    <div className="arbol">
      <p className="arbol-raiz">
        <Folder size={20} aria-hidden /> <b>{nombre}</b>
      </p>
      <ul>
        {sueltos.map((a) => (
          <li key={a}>
            <FileSpreadsheet size={18} aria-hidden className="verde" /> {a}
          </li>
        ))}
        {subcarpetas.map((s) => (
          <li key={s.nombre}>
            <details open={s.archivos.length > 0 && s.archivos.length <= 12}>
              <summary>
                <Folder size={18} aria-hidden /> {s.nombre}{" "}
                <span className="cuenta">{s.archivos.length}</span>
              </summary>
              <ul>
                {s.archivos.map((a) => (
                  <li key={a}>
                    <FileText size={16} aria-hidden /> {a}
                  </li>
                ))}
              </ul>
            </details>
          </li>
        ))}
      </ul>
    </div>
  );
}
