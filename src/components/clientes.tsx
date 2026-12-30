"use client";
import { PencilLine, Plus, Search } from "lucide-react";
import { createPortal } from "react-dom";
import { useId, useRef, useState, type KeyboardEvent } from "react";
import {
  faltaEnCliente,
  type Cliente,
  type DatosCliente,
} from "@/domain/emision";
import { ORIGENES, origenDe, type Origen } from "@/domain/gastos";
import { api, mensaje } from "@/lib/api";
import { Dialogo } from "./dialogo";

const simple = (s: string) =>
  s
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase();
/** Países de fuera de la UE, por orden alfabético y con su nombre en español. */
const PAISES = (() => {
  const nombre = new Intl.DisplayNames("es", { type: "region" });
  const UE = "ATBEBGCYCZDEDKEEESFIFRGRHRHUIEITLTLULVMTNLPLPTROSESISK";
  const dos = (s: string): string[] => s.match(/../g) ?? [];
  return dos(
    "ADAEAFAGAIALAMAOARASAUAWAZBABBBDBFBHBIBJBMBNBOBRBSBTBWBYBZCACDCFCGCHCICKCLCMCNCOCRCUCVDJDMDODZECEGERETFJFKFMFOGAGBGDGEGGGHGIGLGMGNGQGTGUGWGYHKHNHTIDILIMINIQIRISJEJMJOJPKEKGKHKIKMKNKPKRKWKYKZLALBLCLILKLRLSLYMAMCMDMEMGMHMKMLMMMNMOMRMSMUMVMWMXMYMZNANCNENGNINONPNRNZOMPAPEPFPGPHPKPRPSPWPYQARSRURWSASBSCSDSGSLSMSNSOSRSSSTSVSYSZTCTDTGTHTJTLTMTNTOTRTTTVTWTZUAUGUSUYUZVAVCVEVGVIVNVUWSXKYEZAZMZW",
  )
    .filter((c) => !dos(UE).includes(c))
    .map((c) => ({ codigo: c, nombre: nombre.of(c) ?? c }))
    .sort((a, b) => a.nombre.localeCompare(b.nombre, "es"));
})();
const VACIO: Cliente = {
  id: null,
  nombre: "",
  nif: "",
  domicilio: "",
  origen: "es",
};

/** Elegir un cliente de los guardados, buscándolo, o dar de alta uno nuevo. */
export function BuscadorClientes({
  clientes,
  elegido,
  alElegir,
  error,
  soloEste = false,
}: {
  clientes: Cliente[];
  elegido: DatosCliente | null;
  alElegir: (c: Cliente) => void;
  error?: string;
  /** No se puede cambiar por otro: solo completar sus datos. */
  soloEste?: boolean;
}) {
  const id = useId();
  const campo = useRef<HTMLInputElement>(null);
  const [lista, setLista] = useState(clientes);
  const [texto, setTexto] = useState("");
  const [abierta, setAbierta] = useState(false);
  const [marcado, setMarcado] = useState(0);
  const [ficha, setFicha] = useState<Cliente | null>(null);
  // Una vez abierta se queda montada: así, al cerrarse, el foco vuelve a su botón.
  const [usada, setUsada] = useState(false);
  const abrirFicha = (c: Cliente) => {
    setUsada(true);
    setFicha(c);
  };
  const busca = simple(texto.trim());
  const salen = lista.filter((c) =>
    simple(`${c.nombre} ${c.nif}`).includes(busca),
  );
  const elegir = (c: Cliente) => {
    setAbierta(false);
    setTexto("");
    // Uno sacado de una factura antigua no tiene domicilio: se pide ahora.
    if (faltaEnCliente(c)) abrirFicha(c);
    else alElegir(c);
  };
  const teclas = (e: KeyboardEvent) => {
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      if (!abierta) return setAbierta(true);
      const paso = e.key === "ArrowDown" ? 1 : -1;
      setMarcado((marcado + paso + salen.length) % (salen.length || 1));
    } else if (e.key === "Enter") {
      e.preventDefault();
      if (abierta && salen[marcado]) elegir(salen[marcado]);
    } else if (e.key === "Escape") setAbierta(false);
  };
  return (
    <div className="clientes">
      {elegido ? (
        <div className="cliente-elegido">
          <div>
            <b>{elegido.nombre}</b>
            <small>
              {elegido.nif}. {elegido.domicilio}
            </small>
          </div>
          <button
            type="button"
            className="icono-boton"
            aria-label={`Cambiar los datos de ${elegido.nombre}`}
            title="Cambiar sus datos"
            onClick={() =>
              abrirFicha(
                lista.find((c) => c.nif === elegido.nif) ?? {
                  ...elegido,
                  id: null,
                },
              )
            }
          >
            <PencilLine size={19} aria-hidden />
          </button>
        </div>
      ) : null}
      <div className="buscador" hidden={soloEste}>
        <Search size={19} aria-hidden />
        <input
          ref={campo}
          role="combobox"
          aria-label={elegido ? "Buscar otro cliente" : "Buscar cliente"}
          aria-expanded={abierta}
          aria-controls={`${id}-lista`}
          aria-autocomplete="list"
          aria-activedescendant={
            abierta && salen[marcado] ? `${id}-${marcado}` : undefined
          }
          aria-invalid={error ? true : undefined}
          aria-describedby={error ? `${id}-error` : undefined}
          placeholder={
            elegido ? "Buscar otro cliente" : "Buscar por nombre o NIF"
          }
          autoComplete="off"
          value={texto}
          onFocus={() => setAbierta(true)}
          onClick={() => setAbierta(true)}
          onBlur={() => setAbierta(false)}
          onChange={(e) => {
            setTexto(e.target.value);
            setMarcado(0);
            setAbierta(true);
          }}
          onKeyDown={teclas}
        />
        <button
          type="button"
          className="tecla-mas"
          aria-label="Nuevo cliente"
          title="Nuevo cliente"
          onClick={() =>
            abrirFicha({ ...VACIO, nombre: salen.length ? "" : texto.trim() })
          }
        >
          <Plus size={22} aria-hidden />
        </button>
        <ul
          id={`${id}-lista`}
          role="listbox"
          aria-label="Clientes"
          hidden={!abierta}
          // El clic no debe quitar el foco del buscador antes de elegir.
          onPointerDown={(e) => e.preventDefault()}
        >
          {salen.map((c, i) => (
            <li
              key={c.nif || c.nombre}
              id={`${id}-${i}`}
              role="option"
              aria-selected={i === marcado}
              onPointerEnter={() => setMarcado(i)}
              onClick={() => elegir(c)}
            >
              <b>{c.nombre}</b>
              <small>{c.nif}</small>
            </li>
          ))}
          {!salen.length && (
            <li role="option" aria-selected={false} aria-disabled>
              <small>
                {lista.length
                  ? "Ningún cliente coincide. Añádelo con el botón +."
                  : "Aún no tienes clientes. Añade el primero con el botón +."}
              </small>
            </li>
          )}
        </ul>
      </div>
      {error && (
        <span id={`${id}-error`} className="notas error">
          {error}
        </span>
      )}
      {/* Fuera del formulario de la factura: un formulario no puede ir dentro de otro. */}
      {usada &&
        createPortal(
          <Dialogo
            abierto={ficha !== null}
            alCerrar={() => setFicha(null)}
            titulo={
              ficha?.id || ficha?.nif ? "Datos del cliente" : "Nuevo cliente"
            }
          >
            {ficha && (
              <FichaCliente
                inicial={ficha}
                alCancelar={() => setFicha(null)}
                alGuardar={(c) => {
                  setLista((l) =>
                    [
                      ...l.filter((x) => x.nif !== c.nif && x.id !== c.id),
                      c,
                    ].sort((a, b) => a.nombre.localeCompare(b.nombre, "es")),
                  );
                  setFicha(null);
                  alElegir(c);
                }}
              />
            )}
          </Dialogo>,
          document.body,
        )}
    </div>
  );
}

function FichaCliente({
  inicial,
  alGuardar,
  alCancelar,
}: {
  inicial: Cliente;
  alGuardar: (c: Cliente) => void;
  alCancelar: () => void;
}) {
  const [c, setC] = useState(inicial);
  const [error, setError] = useState("");
  const [enviando, setEnviando] = useState(false);
  const cambiar = (x: Partial<Cliente>) => setC((y) => ({ ...y, ...x }));
  return (
    <form
      noValidate
      onSubmit={async (e) => {
        e.preventDefault();
        e.stopPropagation();
        const falta = c.nombre.trim()
          ? faltaEnCliente(c)
          : "Escribe el nombre del cliente.";
        if (falta) return setError(falta);
        setEnviando(true);
        setError("");
        try {
          alGuardar(await api<Cliente>("POST", "clientes", c));
        } catch (x) {
          setError(mensaje(x));
          setEnviando(false);
        }
      }}
    >
      <label className="campo">
        Nombre o razón social
        <input
          value={c.nombre}
          maxLength={200}
          autoFocus={!inicial.nombre}
          onChange={(e) => cambiar({ nombre: e.target.value })}
        />
      </label>
      <div className="dos-campos iguales">
        <label className="campo">
          NIF
          <input
            value={c.nif}
            maxLength={30}
            autoCapitalize="characters"
            onChange={(e) => {
              const nif = e.target.value;
              // Con el NIF de otro país, el país se pone solo.
              const o = origenDe(nif, "");
              cambiar({ nif, ...(o !== "es" ? { origen: o } : {}) });
            }}
          />
        </label>
        <label className="campo">
          País
          <select
            value={c.origen}
            onChange={(e) => cambiar({ origen: e.target.value as Origen })}
          >
            {Object.entries(ORIGENES).map(([v, t]) => (
              <option key={v} value={v}>
                {t}
              </option>
            ))}
          </select>
        </label>
      </div>
      {c.origen === "fuera" && (
        <label className="campo">
          ¿Qué país?
          <select
            value={c.pais ?? ""}
            onChange={(e) => cambiar({ pais: e.target.value || undefined })}
          >
            <option value="">Elige uno</option>
            {PAISES.map((p) => (
              <option key={p.codigo} value={p.codigo}>
                {p.nombre}
              </option>
            ))}
          </select>
        </label>
      )}
      <label className="campo">
        Domicilio fiscal
        <input
          value={c.domicilio}
          maxLength={250}
          autoFocus={Boolean(inicial.nombre)}
          placeholder="Calle, número, código postal y ciudad"
          onChange={(e) => cambiar({ domicilio: e.target.value })}
        />
      </label>
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
      <footer>
        <button type="button" className="boton suave" onClick={alCancelar}>
          Cancelar
        </button>
        <button className="boton" disabled={enviando}>
          Guardar cliente
        </button>
      </footer>
    </form>
  );
}
