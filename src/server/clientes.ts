import {
  ClienteSchema,
  faltaEnCliente,
  type Cliente,
  type DatosCliente,
} from "@/domain/emision";
import { origenDe } from "@/domain/gastos";
import { db } from "./db";
import { ErrorUsuario } from "./errores";
import { contactos } from "./facturas";

const guardados = () =>
  db()
    .prepare("SELECT id, nombre, nif, domicilio, origen FROM clientes")
    .all() as Cliente[];

/** Los dados de alta y los que aparecen en facturas emitidas, por orden alfabético. */
export function clientes(): Cliente[] {
  const lista = guardados();
  const hay = new Set(lista.map((c) => c.nif));
  for (const c of contactos())
    if (c.tipo === "emitida" && !hay.has(c.nif))
      lista.push({
        id: null,
        nombre: c.nombre,
        nif: c.nif,
        domicilio: "",
        origen: origenDe(c.nif, c.nombre),
      });
  return lista.sort((a, b) => a.nombre.localeCompare(b.nombre, "es"));
}

/** Da de alta un cliente o, si ya hay uno con ese NIF, guarda sus datos nuevos. */
export function guardarCliente(
  entrada: DatosCliente,
  id: number | null = null,
): Cliente {
  const c = ClienteSchema.parse(entrada);
  const falta = faltaEnCliente(c);
  if (falta) throw new ErrorUsuario(falta, 422);
  const mismo = guardados().find((x) => x.nif === c.nif);
  if (id && mismo && mismo.id !== id)
    throw new ErrorUsuario(
      `Ya tienes un cliente con ese NIF: ${mismo.nombre}.`,
      409,
    );
  const actual = id ?? mismo?.id;
  if (actual)
    db()
      .prepare(
        "UPDATE clientes SET nombre = ?, nif = ?, domicilio = ?, origen = ? WHERE id = ?",
      )
      .run(c.nombre, c.nif, c.domicilio, c.origen, actual);
  else
    db()
      .prepare(
        "INSERT INTO clientes (nombre, nif, domicilio, origen, creado) VALUES (?, ?, ?, ?, ?)",
      )
      .run(c.nombre, c.nif, c.domicilio, c.origen, new Date().toISOString());
  return guardados().find((x) => x.nif === c.nif)!;
}
