"use client";
import {
  Check,
  CircleAlert,
  CircleCheck,
  PencilLine,
  Plus,
  RefreshCw,
  Trash2,
  X,
} from "lucide-react";
import { useRouter } from "next/navigation";
import { useMemo, useState, type ReactNode, useRef } from "react";
import {
  cuotaDe,
  euros,
  leerDecimal,
  paraCampo,
  porcentajeParaCampo,
} from "@/domain/dinero";
import {
  CAMPOS,
  cambiarTipo,
  comprobar,
  totalCalculado,
  type Campo,
  type Datos,
  type Factura,
  type TipoFactura,
} from "@/domain/factura";
import { SITIO } from "@/domain/libro";
import { contiene, type Trimestre } from "@/domain/trimestre";
import { api, ErrorApi, mensaje } from "@/lib/api";
import { Dialogo } from "./dialogo";
import { Ficha } from "./ficha";

type LineaTexto = { clave: number; base: string; tipo: string; cuota: string };
/** Los números se editan como texto y se convierten al comprobarlos. */
type Texto = Omit<
  Datos,
  "lineas" | "recargo" | "retencion" | "total" | "deducible"
> & {
  lineas: LineaTexto[];
  recargo: string;
  retencion: string;
  total: string;
  deducible: string;
};
let contador = 0;
const aTexto = (d: Datos): Texto => ({
  ...d,
  lineas: d.lineas.map((l) => ({
    clave: ++contador,
    base: paraCampo(l.base),
    tipo: porcentajeParaCampo(l.tipo),
    cuota: paraCampo(l.cuota),
  })),
  recargo: d.recargo ? paraCampo(d.recargo) : "",
  retencion: d.retencion ? paraCampo(d.retencion) : "",
  total: paraCampo(d.total),
  deducible: String(d.deducible),
});
const enRango = (n: number | null, max: number) =>
  n !== null && n >= 0 && n <= max ? n : null;
const aDatos = (t: Texto): Datos => ({
  ...t,
  lineas: t.lineas.map((l) => ({
    base: leerDecimal(l.base),
    tipo: enRango(leerDecimal(l.tipo), 10000),
    cuota: leerDecimal(l.cuota),
  })),
  recargo: leerDecimal(t.recargo) ?? 0,
  retencion: leerDecimal(t.retencion) ?? 0,
  total: leerDecimal(t.total),
  deducible:
    Math.round(enRango(leerDecimal(t.deducible), 10000) ?? 10000) / 100,
});
const mal = (texto: string) =>
  texto.trim() !== "" && leerDecimal(texto) === null;

export function Revision({
  factura,
  inicial,
  trimestres,
  trimestreId,
  nifNegocio,
  contactos,
  siguiente,
}: {
  /** Nula si se añade a mano. */
  factura: Factura | null;
  inicial: Datos;
  /** Trimestres abiertos a los que se puede llevar la factura. */
  trimestres: Trimestre[];
  trimestreId: number;
  nifNegocio: string;
  /** Clientes y proveedores anteriores, para no escribirlos otra vez. */
  contactos: { nombre: string; nif: string; tipo: TipoFactura }[];
  /** Siguiente factura por revisar. */
  siguiente: string | null;
}) {
  const router = useRouter();
  const formulario = useRef<HTMLFormElement>(null);
  const [t, setT] = useState(() => aTexto(inicial));
  const [elegido, setElegido] = useState<number | null>(null);
  const [tocados, setTocados] = useState<Set<Campo>>(new Set());
  const [intentado, setIntentado] = useState(false);
  const [error, setError] = useState("");
  const [duplicada, setDuplicada] = useState("");
  const [enviando, setEnviando] = useState(false);
  const [sellada, setSellada] = useState(false);
  const [borrando, setBorrando] = useState(false);
  const [extras, setExtras] = useState(
    Boolean(inicial.recargo || inicial.retencion || inicial.deducible < 100),
  );

  const importada = factura?.estado === "importada";
  const datos = useMemo(() => aDatos(t), [t]);
  // Una factura nueva va al trimestre de su fecha, si está abierto.
  const destino =
    elegido ??
    (importada
      ? trimestreId
      : (trimestres.find((x) => contiene(x, datos.fecha))?.id ?? trimestreId));
  const periodo = trimestres.find((x) => x.id === destino)!;
  const { errores, avisos } = comprobar(datos, { periodo, nifNegocio });
  // Si está todo, basta con mirarlo; el formulario sale al corregir o si falta algo.
  const [editando, setEditando] = useState(!factura || errores.length > 0);
  const lectura = factura?.lectura ?? null;
  const emitida = t.tipo === "emitida";
  const quien = emitida ? "cliente" : "proveedor";
  const suma = totalCalculado(datos);
  const deEsteTipo = contactos.filter((c) => c.tipo === t.tipo);

  const cambiar = (campo: Campo, cambio: Partial<Texto>) => {
    setT((x) => ({ ...x, ...cambio }));
    setTocados((s) => new Set(s).add(campo));
    setDuplicada("");
    setError("");
  };
  const cambiarLinea = (i: number, cambio: Partial<LineaTexto>) => {
    const lineas = t.lineas.map((l, j) => {
      if (j !== i) return l;
      const nueva = { ...l, ...cambio };
      if (!("cuota" in cambio)) {
        const base = leerDecimal(nueva.base);
        const tipo = enRango(leerDecimal(nueva.tipo), 10000);
        if (base !== null && tipo !== null)
          nueva.cuota = paraCampo(cuotaDe(base, tipo));
      }
      return nueva;
    });
    cambiar("lineas", { lineas });
  };

  const notas = (campo: Campo): { clase: string; texto: string }[] => [
    ...(intentado
      ? errores
          .filter((n) => n.campo === campo)
          .map((n) => ({ clase: "error", texto: n.texto }))
      : []),
    ...avisos
      .filter((n) => n.campo === campo)
      .map((n) => ({ clase: "aviso", texto: n.texto })),
    ...(!importada && lectura?.dudas.includes(campo) && !tocados.has(campo)
      ? [
          {
            clase: "duda",
            texto: "No se lee del todo bien. Compruébalo.",
          },
        ]
      : []),
  ];
  const marca = (campo: Campo) => {
    const n = notas(campo);
    return {
      "aria-describedby": n.length ? `nota-${campo}` : undefined,
      "aria-invalid": n.some((x) => x.clase === "error") || undefined,
      className: n.length ? `con-${n[0].clase}` : undefined,
    };
  };
  const verNotas = (campo: Campo) => {
    const n = notas(campo);
    return n.length ? (
      <span id={`nota-${campo}`} className="notas">
        {n.map((x, i) => (
          <span key={i} className={x.clase}>
            {x.texto}
          </span>
        ))}
      </span>
    ) : null;
  };

  const ponerTipo = (tipo: TipoFactura) => {
    const { nombre, nif } = cambiarTipo(datos, tipo, lectura);
    cambiar("tipo", { tipo, nombre, nif, deducible: "100" });
  };
  const guardar = async (aceptarDuplicada = false) => {
    setIntentado(true);
    if (errores.length) {
      setEditando(true);
      // Lleva al primer dato que falta.
      setTimeout(() =>
        formulario.current
          ?.querySelector<HTMLElement>('[aria-invalid="true"]')
          ?.focus(),
      );
    }
    if (errores.length || [t.recargo, t.retencion, t.total].some(mal)) {
      setError(
        errores.length
          ? "Faltan datos. Completa los campos marcados."
          : "Hay un importe que no es un número.",
      );
      return;
    }
    setEnviando(true);
    setError("");
    try {
      const cuerpo = { datos, trimestreId: destino, aceptarDuplicada };
      const f = factura
        ? await api<Factura>("PUT", `facturas/${factura.id}`, cuerpo)
        : await api<Factura>("POST", "facturas", cuerpo);
      if (!importada) {
        // Un instante para ver caer el sello.
        setSellada(true);
        await new Promise((r) => setTimeout(r, 650));
      }
      router.push(
        !importada && siguiente
          ? `/factura/${siguiente}?anterior=${f.id}`
          : importada
            ? `/trimestre/${destino}?nueva=${f.id}`
            : `/?guardada=${f.id}`,
      );
      router.refresh();
    } catch (e) {
      if (e instanceof ErrorApi && e.codigo === "duplicada")
        setDuplicada(e.message);
      else setError(mensaje(e));
      setEnviando(false);
    }
  };
  const borrar = async () => {
    setEnviando(true);
    try {
      await api("DELETE", `facturas/${factura!.id}`);
      router.push(
        !importada && siguiente
          ? `/factura/${siguiente}`
          : importada
            ? `/trimestre/${trimestreId}`
            : "/",
      );
      router.refresh();
    } catch (e) {
      setBorrando(false);
      setError(mensaje(e));
      setEnviando(false);
    }
  };
  const releer = async () => {
    try {
      await api("POST", `facturas/${factura!.id}/leer`);
      router.refresh();
    } catch (e) {
      setError(mensaje(e));
    }
  };

  const avisosLectura: ReactNode[] = [
    ...(factura?.error ? [factura.error] : []),
    ...(importada ? [] : (lectura?.avisos ?? [])),
  ];
  return (
    <form
      ref={formulario}
      className={`revision ${sellada ? "sellada" : ""}`}
      noValidate
      onSubmit={(e) => {
        e.preventDefault();
        void guardar();
      }}
    >
      {sellada && (
        <span className="sello cae" aria-hidden>
          Guardada
        </span>
      )}
      {avisosLectura.map((a, i) => (
        <p key={i} className="cinta">
          <CircleAlert size={18} aria-hidden /> {a}
        </p>
      ))}

      {editando ? (
        <>
          <fieldset className="tipo">
            <legend>¿Qué es?</legend>
            {(
              [
                ["recibida", "Un gasto", "Me la han hecho a mí"],
                ["emitida", "Un ingreso", "La he hecho yo"],
              ] as [TipoFactura, string, string][]
            ).map(([valor, texto, hoja]) => (
              <label key={valor} className={t.tipo === valor ? "elegido" : ""}>
                <input
                  type="radio"
                  name="tipo"
                  checked={t.tipo === valor}
                  onChange={() => ponerTipo(valor)}
                />
                <b>{texto}</b>
                <span>{hoja}</span>
              </label>
            ))}
            {verNotas("tipo")}
          </fieldset>

          <label className="campo">
            Nombre del {quien}
            <input
              value={t.nombre}
              maxLength={200}
              list="contactos"
              autoComplete="off"
              onChange={(e) => {
                const nombre = e.target.value;
                const c = deEsteTipo.find((x) => x.nombre === nombre);
                cambiar("nombre", { nombre, ...(c ? { nif: c.nif } : {}) });
              }}
              {...marca("nombre")}
            />
            <datalist id="contactos">
              {deEsteTipo.map((c) => (
                <option key={c.nif} value={c.nombre}>
                  {c.nif}
                </option>
              ))}
            </datalist>
            {verNotas("nombre")}
          </label>
          <div className="tres-campos">
            <label className="campo">
              NIF
              <input
                value={t.nif}
                maxLength={30}
                autoCapitalize="characters"
                onChange={(e) => cambiar("nif", { nif: e.target.value })}
                {...marca("nif")}
              />
              {verNotas("nif")}
            </label>
            <label className="campo">
              Nº de factura
              <input
                value={t.numero}
                maxLength={80}
                onChange={(e) => cambiar("numero", { numero: e.target.value })}
                {...marca("numero")}
              />
              {verNotas("numero")}
            </label>
            <label className="campo">
              Fecha
              <input
                type="date"
                value={t.fecha}
                onChange={(e) => cambiar("fecha", { fecha: e.target.value })}
                {...marca("fecha")}
              />
              {verNotas("fecha")}
            </label>
          </div>

          <fieldset className="lineas">
            <legend>IVA de la factura</legend>
            <div className="linea cabecera" aria-hidden>
              <span>Base imponible</span>
              <span>% IVA</span>
              <span>Importe IVA</span>
            </div>
            {t.lineas.map((l, i) => {
              const de = t.lineas.length > 1 ? `, línea ${i + 1}` : "";
              const falta = (v: number | null) =>
                (intentado && v === null) || undefined;
              return (
                <div className="linea" key={l.clave}>
                  <input
                    aria-label={`Base imponible${de}`}
                    aria-invalid={falta(datos.lineas[i].base)}
                    inputMode="decimal"
                    placeholder="0,00"
                    value={l.base}
                    onChange={(e) => cambiarLinea(i, { base: e.target.value })}
                  />
                  <input
                    aria-label={`Porcentaje de IVA${de}`}
                    aria-invalid={falta(datos.lineas[i].tipo)}
                    inputMode="decimal"
                    list="tipos-iva"
                    placeholder="21"
                    value={l.tipo}
                    onChange={(e) => cambiarLinea(i, { tipo: e.target.value })}
                  />
                  <input
                    aria-label={`Importe de IVA${de}`}
                    aria-invalid={falta(datos.lineas[i].cuota)}
                    inputMode="decimal"
                    placeholder="0,00"
                    value={l.cuota}
                    onChange={(e) => cambiarLinea(i, { cuota: e.target.value })}
                  />
                  {t.lineas.length > 1 && (
                    <button
                      type="button"
                      className="icono-boton"
                      aria-label={`Quitar línea ${i + 1}`}
                      onClick={() =>
                        cambiar("lineas", {
                          lineas: t.lineas.filter((_, j) => j !== i),
                        })
                      }
                    >
                      <X size={18} aria-hidden />
                    </button>
                  )}
                </div>
              );
            })}
            <datalist id="tipos-iva">
              {["21", "10", "4", "0"].map((v) => (
                <option key={v} value={v} />
              ))}
            </datalist>
            {verNotas("lineas")}
            {t.lineas.length < 20 && (
              <button
                type="button"
                className="enlace"
                onClick={() =>
                  cambiar("lineas", {
                    lineas: [
                      ...t.lineas,
                      { clave: ++contador, base: "", tipo: "10", cuota: "" },
                    ],
                  })
                }
              >
                <Plus size={16} aria-hidden /> Añadir otro tipo de IVA
              </button>
            )}
          </fieldset>

          {extras ? (
            <div className="tres-campos extras">
              <label className="campo">
                Retención IRPF
                <input
                  inputMode="decimal"
                  placeholder="0,00"
                  value={t.retencion}
                  aria-invalid={mal(t.retencion) || undefined}
                  onChange={(e) =>
                    cambiar("retencion", { retencion: e.target.value })
                  }
                />
                {verNotas("retencion")}
              </label>
              <label className="campo">
                Recargo de equivalencia
                <input
                  inputMode="decimal"
                  placeholder="0,00"
                  value={t.recargo}
                  aria-invalid={mal(t.recargo) || undefined}
                  onChange={(e) =>
                    cambiar("recargo", { recargo: e.target.value })
                  }
                />
                {verNotas("recargo")}
              </label>
              {!emitida && (
                <label className="campo">
                  % de IVA deducible
                  <input
                    inputMode="numeric"
                    value={t.deducible}
                    onChange={(e) =>
                      setT((x) => ({
                        ...x,
                        deducible: e.target.value.replace(/\D/g, ""),
                      }))
                    }
                  />
                  <small>50 en un coche de uso mixto, por ejemplo.</small>
                </label>
              )}
            </div>
          ) : (
            <button
              type="button"
              className="enlace"
              onClick={() => setExtras(true)}
            >
              <Plus size={16} aria-hidden /> Retención, recargo
              {emitida ? "" : " o IVA deducible en parte"}
            </button>
          )}

          <div className="total">
            <label className="campo">
              Total de la factura
              <input
                inputMode="decimal"
                placeholder={paraCampo(suma)}
                value={t.total}
                aria-invalid={mal(t.total) || undefined}
                onChange={(e) => cambiar("total", { total: e.target.value })}
                {...(mal(t.total) ? {} : marca("total"))}
              />
              {verNotas("total")}
            </label>
            {datos.total !== null &&
              Math.abs(datos.total - suma) <= 2 &&
              suma !== 0 && (
                <p className="bien">
                  <CircleCheck size={18} aria-hidden /> La suma cuadra:{" "}
                  {euros(suma)}
                </p>
              )}
          </div>

          {trimestres.length > 1 && (
            <label className="campo">
              Trimestre
              <select
                value={destino}
                onChange={(e) => setElegido(Number(e.target.value))}
              >
                {trimestres.map((x) => (
                  <option key={x.id} value={x.id}>
                    {x.nombre}
                  </option>
                ))}
              </select>
            </label>
          )}

          {factura && !importada && factura.archivo && (
            <button
              type="button"
              className="enlace"
              disabled={enviando}
              onClick={releer}
            >
              <RefreshCw size={16} aria-hidden /> Volver a leer la factura
            </button>
          )}
        </>
      ) : (
        <>
          <Ficha
            d={datos}
            guardada={importada}
            notas={CAMPOS.flatMap((campo) =>
              notas(campo).map((n) => ({ campo, texto: n.texto })),
            )}
          />
          <div className="destino">
            <p>
              {importada ? "Está en" : "Se guardará en"}{" "}
              <b>
                {SITIO[t.tipo]}, {periodo.nombre}
              </b>
              .
            </p>
            {!importada && (
              <button
                type="button"
                className="enlace"
                onClick={() => ponerTipo(emitida ? "recibida" : "emitida")}
              >
                {emitida ? "No, es un gasto" : "No, es un ingreso"}
              </button>
            )}
            {verNotas("tipo")}
          </div>
        </>
      )}

      <div className="barra-acciones">
        {error && (
          <p className="error" role="alert">
            {error}
          </p>
        )}
        {duplicada && (
          <p className="cinta" role="alert">
            <CircleAlert size={18} aria-hidden /> {duplicada}
          </p>
        )}
        <div className="fila-botones">
          {duplicada ? (
            <button
              type="button"
              className="boton"
              disabled={enviando}
              onClick={() => guardar(true)}
            >
              Guardar de todas formas
            </button>
          ) : (
            (editando || !importada) && (
              <button className="boton azul" disabled={enviando}>
                <Check size={20} aria-hidden />{" "}
                {editando ? "Guardar" : "Sí, guardar"}
              </button>
            )
          )}
          {!editando && (
            <button
              type="button"
              className="boton suave"
              disabled={enviando}
              onClick={() => setEditando(true)}
            >
              <PencilLine size={18} aria-hidden /> Corregir
            </button>
          )}
          {factura && (
            <button
              type="button"
              className="icono-boton peligro"
              aria-label="Borrar factura"
              title="Borrar factura"
              disabled={enviando}
              onClick={() => setBorrando(true)}
            >
              <Trash2 size={20} aria-hidden />
            </button>
          )}
        </div>
      </div>
      {factura && (
        <Dialogo
          abierto={borrando}
          alCerrar={() => setBorrando(false)}
          titulo="Borrar factura"
        >
          <p>
            {importada
              ? "Saldrá del registro y del Excel, y se borrará su archivo."
              : "Se borrará su archivo y no llegará al registro."}{" "}
            No se puede deshacer.
          </p>
          <footer>
            <button
              type="button"
              className="boton suave"
              onClick={() => setBorrando(false)}
            >
              Cancelar
            </button>
            <button
              type="button"
              className="boton rojo"
              disabled={enviando}
              onClick={borrar}
            >
              Borrar factura
            </button>
          </footer>
        </Dialogo>
      )}
    </form>
  );
}
