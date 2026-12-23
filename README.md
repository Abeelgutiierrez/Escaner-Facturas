# ANAX Facturas

Escanea o sube tus facturas y el Excel de IVA del trimestre se rellena solo. Para autónomos y pequeños negocios en España.

![Trimestre con sus facturas importadas](docs/trimestre.png)

1. **Escanea** una factura con el móvil o sube varios PDF o fotos a la vez.
2. Se leen solos nombre, NIF, número, fecha, base imponible, % de IVA e importe de IVA, y si es emitida o recibida. **Gratis, en tu propio servidor**, o con IA si pones una clave.
3. **Revisas los datos junto a la factura** y confirmas. Nada entra en el Excel sin tu confirmación.
4. El **Excel** se actualiza con cada factura: hojas de IVA repercutido, IVA soportado y resumen con la diferencia.
5. Al acabar, **finalizas el trimestre** con su nombre y obtienes una carpeta con el Excel y todas las facturas. Un botón empieza el siguiente en blanco.

También se pueden añadir facturas a mano, corregirlas, reabrir un trimestre, y hay avisos si algo no cuadra: NIF incorrecto, suma que no coincide, factura duplicada o fecha de otro trimestre.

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

Abre <http://localhost:3000>, crea una contraseña y pulsa **Ver un ejemplo**: carga un negocio ficticio con tres trimestres y cuatro facturas por revisar. **Empezar con mi negocio** lo borra todo. También puedes subir las facturas de [`ejemplos/`](ejemplos).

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

- `src/domain`: reglas de IVA, NIF, trimestres y comprobaciones. Aquí está también la lectura sin IA (`texto-factura.ts`).
- `src/server`: base de datos, lectura (gratuita y con IA), Excel, carpeta del trimestre y copias.
- `src/app`, `src/components`: pantallas y API.

## Límites

- El resultado es repercutido menos soportado. No rellena las casillas del modelo 303 ni lo presenta, y no calcula prorrata, operaciones intracomunitarias ni inversión del sujeto pasivo.
- No decide si un gasto es deducible: puedes indicar qué parte lo es.
- Una factura por archivo. Si tiene varias páginas, súbela en PDF.

© ANAX. Todos los derechos reservados. Ver [LICENSE](LICENSE).
