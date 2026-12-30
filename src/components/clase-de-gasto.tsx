import type { Categoria } from "@/domain/gastos";
import { Dialogo } from "./dialogo";

/** Nombres cortos: caben todas las teclas a la vez, también en un móvil. */
const TECLAS: Record<Categoria, string> = {
  compras: "Material",
  equipos: "Equipos y muebles",
  programas: "Programas",
  profesionales: "Profesionales",
  alquiler: "Alquiler",
  suministros: "Luz, agua, internet",
  viajes: "Viajes",
  comidas: "Comidas",
  combustible: "Combustible",
  coche: "Coche y taller",
  publicidad: "Publicidad",
  formacion: "Cursos y libros",
  seguros: "Seguros",
  banco: "Banco",
  ropa: "Ropa",
  regalos: "Regalos",
  personal: "Cosas de casa",
  otros: "Otra cosa",
};

/** Pregunta qué se ha comprado cuando el proveedor no dice nada. Lo que se elige se recuerda. */
export function ClaseDeGasto({
  abierto,
  nombre,
  alElegir,
  alCerrar,
}: {
  abierto: boolean;
  nombre: string;
  alElegir: (c: Categoria) => void;
  alCerrar: () => void;
}) {
  return (
    <Dialogo abierto={abierto} alCerrar={alCerrar} titulo="¿Qué has comprado?">
      <p>
        No sabemos qué vende <b>{nombre}</b>. Elígelo y la próxima vez ya saldrá
        puesto.
      </p>
      <ul className="clases">
        {(Object.entries(TECLAS) as [Categoria, string][]).map(([c, texto]) => (
          <li key={c}>
            <button type="button" onClick={() => alElegir(c)}>
              {texto}
            </button>
          </li>
        ))}
      </ul>
    </Dialogo>
  );
}
