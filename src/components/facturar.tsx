"use client";
import { CalendarDays, FileCheck, Plus, X } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useRef, useState } from "react";
import { euros, leerDecimal, paraCampo } from "@/domain/dinero";
import {
  CLASES,
  cuentaDe,
  faltaEn,
  faltaEnCliente,
  numeroDe,
  type CampoPedido,
  type Cliente,
  type DatosCliente,
  type Emisor,
  type Numeracion,
  type Pedido,
} from "@/domain/emision";
import {
  codigo,
  comparar,
  destinoEmitida,
  fechaCorta,
  periodoDe,
  type Trimestre,
} from "@/domain/trimestre";
import { api, mensaje } from "@/lib/api";
import { BuscadorClientes } from "./clientes";
import { Dialogo } from "./dialogo";
import { FacturaPapel } from "./factura-papel";

type Tipo = Pedido["conceptos"][number]["tipo"];
type LineaTexto = {
  clave: number;
  texto: string;
  cantidad: string;
  precio: string;
  tipo: Tipo;
};
let contador = 0;
const SIN_CLIENTE: DatosCliente = {
  nombre: "",
  nif: "",
  domicilio: "",
  origen: "es",
};

/** Hacer una factura: se escribe a un lado y se ve el papel al otro. */
export function Facturar({
  emisor,
  clientes,
  numeraciones,
  hoy,
  trimestres,
  verifactu,
  iva,
  retencion,
  rectifica,
}: {
  emisor: Emisor;
  clientes: Cliente[];
  /** Por año: en enero aún se puede hacer una con fecha de diciembre. */
  numeraciones: Record<string, Numeracion & { libre: boolean }>;
  hoy: string;
  trimestres: Trimestre[];
  /** Si las facturas se comunican a Hacienda. */
  verifactu: "no" | "pruebas" | "real";
  /** Lo que suele llevar una factura de este negocio. */
  iva: Tipo;
  retencion: number;
  /** Factura que se rectifica, con sus líneas ya en negativo. */
  rectifica: {
    id: string;
    numero: string;
    fecha: string;
    cliente: Cliente;
    conceptos: Pedido["conceptos"];
    retencion: number;
  } | null;
}) {
  const router = useRouter();
  const formulario = useRef<HTMLFormElement>(null);
  const [cliente, setCliente] = useState<DatosCliente | null>(
    rectifica?.cliente ?? null,
  );
  const [fecha, setFecha] = useState(hoy);
  /** Nulo mientras el trabajo sea del mismo día que la factura. */
  const [trabajo, setTrabajo] = useState<string | null>(null);
  const [lineas, setLineas] = useState<LineaTexto[]>(() =>
    (
      rectifica?.conceptos ?? [
        { texto: "", cantidad: 100, precio: 0, tipo: iva },
      ]
    ).map((c) => ({
      clave: ++contador,
      texto: c.texto,
      cantidad: paraCampo(c.cantidad).replace(/,00$/, ""),
      precio: c.precio ? paraCampo(c.precio) : "",
      tipo: c.tipo,
    })),
  );
  const [ret, setRet] = useState(rectifica?.retencion ?? retencion);
  const [motivo, setMotivo] = useState("");
  const [clase, setClase] = useState<keyof typeof CLASES>("R1");
  const [numeroPropio, setNumeroPropio] = useState<string | null>(null);
  const [intentado, setIntentado] = useState(false);
  const [confirmando, setConfirmando] = useState(false);
  const [enviando, setEnviando] = useState(false);
  const [error, setError] = useState("");

  const num = numeraciones[fecha.slice(0, 4)] ?? numeraciones[hoy.slice(0, 4)];
  const numero = (num.libre && numeroPropio) || numeroDe(num);
  const pedido: Pedido = {
    cliente: cliente ?? SIN_CLIENTE,
    fecha,
    ...(trabajo === null ? {} : { trabajo }),
    conceptos: lineas.map((l) => ({
      texto: l.texto.trim(),
      cantidad: leerDecimal(l.cantidad) ?? 0,
      precio: Math.max(0, leerDecimal(l.precio) ?? 0),
      tipo: l.tipo,
    })),
    retencion: ret,
    ...(num.libre && numeroPropio ? { numero: numeroPropio } : {}),
    ...(rectifica
      ? {
          rectifica: rectifica.id,
          motivo: motivo.trim(),
          ...(verifactu === "no" ? {} : { clase }),
        }
      : {}),
  };
  const faltas = faltaEn(pedido, { hoy, desde: num.desde });
  const nota = (campo: CampoPedido) =>
    intentado ? faltas.find((f) => f.campo === campo)?.texto : undefined;
  const total = cuentaDe(pedido).total;
  // A qué trimestre va, si el trabajo es de otro día.
  const destino =
    trabajo && !faltas.some((f) => f.campo === "trabajo" || f.campo === "fecha")
      ? destinoEmitida({ fecha, trabajo }, trimestres)
      : null;
  const sitio = !destino
    ? null
    : destino.tarde
      ? `El ${codigo(destino.tarde)} ya está enviado a Hacienda, así que se guarda en el ${codigo(destino.periodo)}. Pregunta a tu asesor si tienes que corregir lo que enviaste.`
      : comparar(destino.periodo, periodoDe(fecha))
        ? `Va al ${codigo(destino.periodo)}, el trimestre en que hiciste el trabajo.`
        : null;

  const cambiarLinea = (i: number, x: Partial<LineaTexto>) =>
    setLineas((l) => l.map((y, j) => (j === i ? { ...y, ...x } : y)));
  const elegirCliente = (c: DatosCliente) => {
    setCliente(c);
    // A un cliente de otro país no se le pone IVA español ni retención.
    const fuera = c.origen !== "es";
    if (fuera !== ((cliente?.origen ?? "es") !== "es")) {
      setLineas((l) => l.map((x) => ({ ...x, tipo: fuera ? 0 : iva })));
      setRet(fuera ? 0 : retencion);
    }
  };
  const emitir = async () => {
    setEnviando(true);
    setError("");
    try {
      const { id } = await api<{ id: string }>("POST", "emitir", pedido);
      router.push(`/factura/${id}?hecha=1`);
      router.refresh();
    } catch (e) {
      setConfirmando(false);
      setError(mensaje(e));
      setEnviando(false);
    }
  };
  return (
    <div className="mesa facturar">
      <form
        ref={formulario}
        className="hoja dientes"
        noValidate
        onSubmit={(e) => {
          e.preventDefault();
          setIntentado(true);
          setError("");
          if (faltas.length || destino?.bloqueo)
            setTimeout(() =>
              formulario.current
                ?.querySelector<HTMLElement>('[aria-invalid="true"]')
                ?.focus(),
            );
          else setConfirmando(true);
        }}
      >
        {!emisor.domicilio && (
          <p className="cinta">
            <span>
              Falta tu domicilio fiscal. Es obligatorio en las facturas.
            </span>
            <Link href="/ajustes">Escribirlo</Link>
          </p>
        )}
        {rectifica ? (
          <>
            <p>
              Anula la factura <b>{rectifica.numero}</b> del{" "}
              {fechaCorta(rectifica.fecha)}, de {rectifica.cliente.nombre}. Si
              solo cambia una parte, deja aquí la diferencia.
            </p>
            {verifactu !== "no" && (
              <label className="campo">
                ¿Qué ha pasado?
                <select
                  value={clase}
                  onChange={(e) =>
                    setClase(e.target.value as keyof typeof CLASES)
                  }
                >
                  {Object.entries(CLASES).map(([v, t]) => (
                    <option key={v} value={v}>
                      {t}
                    </option>
                  ))}
                </select>
              </label>
            )}
            <label className="campo">
              ¿Por qué la rectificas?
              <input
                value={motivo}
                maxLength={300}
                placeholder="Precio equivocado, devolución…"
                aria-invalid={nota("motivo") ? true : undefined}
                onChange={(e) => setMotivo(e.target.value)}
              />
              {nota("motivo") && (
                <span className="notas error">{nota("motivo")}</span>
              )}
            </label>
            {faltaEnCliente(rectifica.cliente) && (
              <BuscadorClientes
                clientes={clientes}
                elegido={cliente}
                alElegir={setCliente}
                error={nota("cliente")}
                soloEste
              />
            )}
          </>
        ) : (
          <fieldset>
            <legend>¿Para quién es?</legend>
            <BuscadorClientes
              clientes={clientes}
              elegido={cliente}
              alElegir={elegirCliente}
              error={nota("cliente")}
            />
          </fieldset>
        )}

        <fieldset className="conceptos">
          <legend>¿Qué has hecho?</legend>
          {lineas.map((l, i) => {
            const de = lineas.length > 1 ? `, línea ${i + 1}` : "";
            const c = pedido.conceptos[i];
            const mal = (v: unknown) => (nota("conceptos") && !v) || undefined;
            return (
              <div className="concepto" key={l.clave}>
                <input
                  aria-label={`Concepto${de}`}
                  placeholder="Diseño de la carta de invierno"
                  maxLength={300}
                  value={l.texto}
                  aria-invalid={mal(c.texto)}
                  onChange={(e) => cambiarLinea(i, { texto: e.target.value })}
                />
                <label className="campo">
                  Cantidad
                  <input
                    aria-label={`Cantidad${de}`}
                    inputMode="decimal"
                    value={l.cantidad}
                    aria-invalid={mal(c.cantidad)}
                    onChange={(e) =>
                      cambiarLinea(i, { cantidad: e.target.value })
                    }
                  />
                </label>
                <label className="campo">
                  Precio sin IVA
                  <input
                    aria-label={`Precio sin IVA${de}`}
                    inputMode="decimal"
                    placeholder="0,00"
                    value={l.precio}
                    aria-invalid={mal(c.precio)}
                    onChange={(e) =>
                      cambiarLinea(i, { precio: e.target.value })
                    }
                  />
                </label>
                <label className="campo">
                  IVA
                  <select
                    aria-label={`IVA${de}`}
                    value={l.tipo}
                    onChange={(e) =>
                      cambiarLinea(i, { tipo: Number(e.target.value) as Tipo })
                    }
                  >
                    {[2100, 1000, 400, 0].map((t) => (
                      <option key={t} value={t}>
                        {t ? `${t / 100} %` : "Sin IVA"}
                      </option>
                    ))}
                  </select>
                </label>
                {lineas.length > 1 && (
                  <button
                    type="button"
                    className="icono-boton"
                    aria-label={`Quitar línea ${i + 1}`}
                    onClick={() => setLineas((x) => x.filter((y) => y !== l))}
                  >
                    <X size={18} aria-hidden />
                  </button>
                )}
              </div>
            );
          })}
          {nota("conceptos") && (
            <span className="notas error">{nota("conceptos")}</span>
          )}
          {lineas.length < 40 && (
            <button
              type="button"
              className="enlace"
              onClick={() =>
                setLineas((x) => [
                  ...x,
                  {
                    clave: ++contador,
                    texto: "",
                    cantidad: rectifica ? "-1" : "1",
                    precio: "",
                    tipo: x.at(-1)?.tipo ?? iva,
                  },
                ])
              }
            >
              <Plus size={16} aria-hidden /> Añadir otra línea
            </button>
          )}
        </fieldset>

        <div className="tres-campos">
          <label className="campo">
            Número
            <input
              value={num.libre ? (numeroPropio ?? numero) : numero}
              readOnly={!num.libre}
              maxLength={40}
              onChange={(e) => setNumeroPropio(e.target.value)}
            />
            <small>
              {num.libre
                ? "Si ya tenías facturas, pon el que toca. Después va solo."
                : "Va solo, sin saltos."}
            </small>
          </label>
          <label className="campo">
            Fecha
            <input
              type="date"
              value={fecha}
              min={num.desde ?? undefined}
              max={hoy}
              readOnly={verifactu !== "no"}
              aria-invalid={nota("fecha") ? true : undefined}
              onChange={(e) => setFecha(e.target.value)}
            />
            {nota("fecha") ? (
              <span className="notas error">{nota("fecha")}</span>
            ) : verifactu !== "no" ? (
              <small>La de hoy: se comunica al hacerla.</small>
            ) : (
              num.desde && <small>Desde el {fechaCorta(num.desde)}</small>
            )}
          </label>
          <label className="campo">
            Retención IRPF
            <select
              value={ret}
              onChange={(e) => setRet(Number(e.target.value))}
            >
              {[...new Set([0, 700, 1500, 1900, ret])]
                .sort((a, b) => a - b)
                .map((r) => (
                  <option key={r} value={r}>
                    {r
                      ? `${String(r / 100).replace(".", ",")} %`
                      : "Sin retención"}
                  </option>
                ))}
            </select>
            <small>Solo a empresas y profesionales.</small>
          </label>
        </div>

        {!rectifica &&
          (trabajo === null ? (
            <button
              type="button"
              className="enlace"
              onClick={() => setTrabajo("")}
            >
              <CalendarDays size={16} aria-hidden /> El trabajo se hizo otro día
            </button>
          ) : (
            <div className="otro-dia">
              <label className="campo">
                Fecha del trabajo
                <input
                  type="date"
                  autoFocus
                  value={trabajo}
                  max={fecha}
                  aria-invalid={
                    nota("trabajo") || destino?.bloqueo ? true : undefined
                  }
                  onChange={(e) => setTrabajo(e.target.value)}
                />
              </label>
              <button
                type="button"
                className="icono-boton"
                aria-label="Quitar la fecha del trabajo"
                onClick={() => setTrabajo(null)}
              >
                <X size={18} aria-hidden />
              </button>
              <p
                className={
                  nota("trabajo") || destino?.bloqueo
                    ? "error"
                    : destino?.tarde
                      ? "aviso"
                      : "nota"
                }
                role="status"
              >
                {nota("trabajo") ??
                  destino?.bloqueo ??
                  sitio ??
                  "Si te pagaron por adelantado, pon el día del cobro."}
              </p>
            </div>
          ))}

        <div className="barra-acciones">
          {error && (
            <p className="error" role="alert">
              {error}
            </p>
          )}
          <div className="fila-botones">
            <button className="boton azul" disabled={enviando}>
              <FileCheck size={20} aria-hidden />
              {rectifica ? "Hacer la rectificativa" : "Hacer la factura"}
            </button>
            <strong className="importe-grande">{euros(total)}</strong>
          </div>
        </div>
      </form>
      <FacturaPapel
        emisor={emisor}
        pedido={pedido}
        numero={numero}
        rectificada={rectifica}
        verifactu={verifactu}
      />
      <Dialogo
        abierto={confirmando}
        alCerrar={() => setConfirmando(false)}
        titulo={`Factura ${numero}`}
      >
        <p>
          Para <b>{cliente?.nombre}</b>, del {fechaCorta(fecha)}, por{" "}
          <b>{euros(total)}</b>.
        </p>
        {sitio && <p>{sitio}</p>}
        <p>
          {verifactu === "no"
            ? "Al hacerla se guarda en Ingresos"
            : verifactu === "real"
              ? "Al hacerla se envía a Hacienda, se guarda en Ingresos"
              : "Es una prueba, sin validez. Al hacerla se envía al entorno de pruebas de Hacienda, se guarda en Ingresos"}{" "}
          y ya no se cambia ni se borra. Si luego ves un error, podrás
          rectificarla.
        </p>
        <footer>
          <button
            type="button"
            className="boton suave"
            onClick={() => setConfirmando(false)}
          >
            Seguir editando
          </button>
          <button
            type="button"
            className="boton azul"
            disabled={enviando}
            onClick={emitir}
          >
            Sí, hacerla
          </button>
        </footer>
      </Dialogo>
    </div>
  );
}
