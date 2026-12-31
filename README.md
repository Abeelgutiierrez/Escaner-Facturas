# ANAX Facturas

Escanea o sube tus facturas y el Excel de IVA del trimestre se rellena solo. Para autónomos y pequeños negocios en España.

![Añadir una factura](docs/anadir.png)

1. **Añade** una factura: arrastra un PDF, elige una foto o hazla en el momento con el móvil o la cámara del ordenador. También varias a la vez.
2. **Se lee sola**: nombre, NIF, número, fecha, base imponible, IVA y si es un ingreso o un gasto. **Gratis, en tu propio servidor**, o con IA si pones una clave.
3. **¿Está bien?** Ves los datos junto a la factura y pulsas «Sí, guardar». Nada entra en el Excel sin tu confirmación.

En **Registro** está todo lo guardado: el IVA cobrado menos el pagado, el Excel (IVA repercutido, IVA soportado y resumen) y la carpeta con las facturas originales, que puedes descargar cuando quieras. Al acabar, **finalizas el trimestre** y, cuando lo presentas en Hacienda, lo marcas como **enviado**: desde ese momento solo se puede consultar y descargar. Los años se eligen en un desplegable.

![Registro del trimestre](docs/registro.png)

También se pueden añadir facturas a mano, corregirlas, reabrir un trimestre, y hay avisos si algo no cuadra: NIF incorrecto, suma que no coincide, factura duplicada o fecha de otro trimestre.

## Hacer facturas

En **Facturar** eliges un cliente guardado (o lo das de alta), escribes qué has hecho y ves la factura en papel mientras la rellenas. El número va solo, correlativo y sin saltos, y la fecha nunca es anterior a la de la última. Una factura hecha no se cambia ni se borra: se rectifica.

Con **Verifactu** activado, cada factura lleva su código QR, se encadena con la anterior y se comunica a Hacienda en el momento. Ves si la ha aceptado y, si no, por qué. Lo activa quien instala: [cómo](docs/INSTALACION.md#verifactu).

## Dos planes

- **Básico**: leer facturas, registro, Excel, carpeta del trimestre y hacer facturas.
- **Premium**: además, según tu epígrafe del IAE, prepara los modelos **303, 130, 111 y 115** casilla a casilla, avisa de los gastos que Hacienda podría rechazar (si no conoce la tienda, te pregunta qué has comprado y lo recuerda) y saca las sumas y saldos del año.

![Impuestos](docs/impuestos.png)

El plan se cambia en Ajustes, o lo fija quien instala con `PLAN=basico` o `PLAN=premium`. Todavía no hay cobro de suscripciones.

## Instalar para un negocio

Cada negocio tiene su propia instalación, con sus datos separados. No hace falta configurar nada: la contraseña se crea al abrirla por primera vez.

- **EasyPanel**: servicio desde este repositorio, un volumen en `/app/data` y el puerto 3000.
- **Servidor propio**: `sh instalar.sh`. Pregunta lo necesario y deja la aplicación con HTTPS.

Paso a paso en [docs/INSTALACION.md](docs/INSTALACION.md). Qué datos se guardan y a dónde van, en [docs/SEGURIDAD-Y-DATOS.md](docs/SEGURIDAD-Y-DATOS.md).

## Probarla

Con Node.js 24:

```bash
npm ci
npm run dev
```

Abre <http://localhost:3000>, crea una contraseña y pulsa **Ver un ejemplo**: carga un negocio ficticio con tres trimestres y cinco facturas por comprobar. **Empezar con mi negocio** lo borra todo. También puedes subir las facturas de [`ejemplos/`](ejemplos).

## Las dos formas de leer

|                       | Gratuita (por defecto)                            | Con IA                                 |
| --------------------- | ------------------------------------------------- | -------------------------------------- |
| Cómo se activa        | Ya lo está                                        | `ANTHROPIC_API_KEY`                    |
| Coste                 | Ninguno                                           | Por factura, en tu cuenta de Anthropic |
| A dónde va la factura | No sale del servidor                              | A la API de Anthropic                  |
| PDF digitales         | Muy bien                                          | Muy bien                               |
| Fotos y diseños raros | Regular: marca en ámbar lo que no lee con certeza | Mejor                                  |

La gratuita usa PDF.js y Tesseract, y solo da por buenos los importes que cuadran entre sí. Si la IA falla, se usa la gratuita.

## Desarrollo

| Comando            | Qué hace                                                                          |
| ------------------ | --------------------------------------------------------------------------------- |
| `npm run check`    | Lint, tipos y pruebas                                                             |
| `npm run test:e2e` | Compila y prueba en navegador. Con el Edge del sistema: `PW_CHANNEL=msedge`       |
| `npm run restore`  | Lista o recupera copias diarias ([cómo](docs/INSTALACION.md#copias-de-seguridad)) |

Next.js, React y SQLite, en un solo proceso.

- `src/domain`: reglas de IVA, IRPF, modelos, gastos, facturación, NIF y trimestres. Aquí está también la lectura sin IA (`texto-factura.ts`).
- `src/server`: base de datos, lectura (gratuita y con IA), Excel, carpeta del trimestre y copias.
- `src/app`, `src/components`: pantallas y API.

## Límites

- Prepara los modelos; no los presenta ni sustituye a un asesor fiscal. No calcula prorrata, recargo de equivalencia, módulos ni el modelo 349.
- Las compras de más de 300 € se reparten por años a mano: la aplicación avisa, pero no lleva las amortizaciones.
- **Verifactu**: programado y probado contra una Hacienda simulada y los esquemas oficiales, pero **todavía no contra el entorno de pruebas de la Agencia Tributaria**, que exige un certificado real. Antes de vender hay que hacer esa prueba y firmar la declaración responsable. Solo funciona en modalidad VERI\*FACTU y con IVA: no admite IGIC, IPSI, facturas simplificadas ni exportaciones de bienes.
- Con Verifactu, la factura lleva siempre la fecha del día. Si el trabajo se hizo antes, se indica aparte y el IVA va a ese trimestre. Si ya está enviado a Hacienda, se queda en el de la factura y avisa: la corrección hay que presentarla fuera de la aplicación.
- La lectura gratuita acierta la mayoría de los datos, no todos: lo que no puede confirmar lo marca para que lo mires. Los importes se comprueban con cuentas; un número de factura mal leído en una foto mala puede pasar sin aviso.
- Una factura por archivo; si un PDF trae varias, avisa. Si tiene más de 5 páginas, se leen las 3 primeras y las 2 últimas.

© ANAX. Todos los derechos reservados. Ver [LICENSE](LICENSE).
