# ANAX Facturas

Escanea o sube tus facturas y el Excel de IVA del trimestre se rellena solo. Para autónomos y pequeños negocios en España.

![Trimestre con sus facturas importadas](docs/trimestre.png)

1. **Escanea** una factura con el móvil o sube varios PDF o fotos a la vez.
2. La IA lee nombre, NIF, número, fecha, base imponible, % de IVA e importe de IVA, y decide si es emitida o recibida.
3. **Revisas los datos junto a la factura** y confirmas. Nada entra en el Excel sin tu confirmación.
4. El **Excel** se actualiza con cada factura: hojas de IVA repercutido, IVA soportado y resumen con la diferencia.
5. Al acabar, **finalizas el trimestre** con su nombre y obtienes una carpeta con el Excel y todas las facturas. Un botón empieza el siguiente en blanco.

También se pueden añadir facturas a mano, corregirlas, reabrir un trimestre, y hay avisos si algo no cuadra: NIF incorrecto, suma que no coincide, factura duplicada o fecha de otro trimestre.

## Instalar para un negocio

Cada negocio tiene su propia instalación, con sus datos separados. Hacen falta una contraseña y una clave de la API de Anthropic.

- **EasyPanel**: servicio desde este repositorio, dos variables, un volumen en `/app/data` y el puerto 3000.
- **Servidor propio**: `sh instalar.sh`. Pregunta lo necesario y deja la aplicación con HTTPS.

Paso a paso en [docs/INSTALACION.md](docs/INSTALACION.md). Qué datos se guardan y a dónde van, en [docs/SEGURIDAD-Y-DATOS.md](docs/SEGURIDAD-Y-DATOS.md).

## Probarla sin clave

Con Node.js 24:

```bash
npm ci
LECTOR=simulado PANEL_PASSWORD=demostracion npm run dev
```

En PowerShell:

```powershell
npm ci
$env:LECTOR='simulado'; $env:PANEL_PASSWORD='demostracion'; npm run dev
```

Abre <http://localhost:3000>, pon de NIF `12345678Z`, elige el primer trimestre de 2026 y sube las facturas de [`ejemplos/`](ejemplos). Son ficticias. El modo demostración solo sabe leer esas.

## Desarrollo

| Comando            | Qué hace                                                                          |
| ------------------ | --------------------------------------------------------------------------------- |
| `npm run check`    | Lint, tipos y pruebas                                                             |
| `npm run test:e2e` | Compila y prueba en navegador. Con el Edge del sistema: `PW_CHANNEL=msedge`       |
| `npm run restore`  | Lista o recupera copias diarias ([cómo](docs/INSTALACION.md#copias-de-seguridad)) |

Next.js, React y SQLite, en un solo proceso.

- `src/domain`: reglas de IVA, NIF, trimestres y comprobaciones. Sin dependencias.
- `src/server`: base de datos, lectura con IA, Excel, carpeta del trimestre y copias.
- `src/app`, `src/components`: pantallas y API.

## Límites

- El resultado es repercutido menos soportado. No rellena las casillas del modelo 303 ni lo presenta, y no calcula prorrata, operaciones intracomunitarias ni inversión del sujeto pasivo.
- No decide si un gasto es deducible: puedes indicar qué parte lo es.
- Una factura por archivo. Si tiene varias páginas, súbela en PDF.

© ANAX. Todos los derechos reservados. Ver [LICENSE](LICENSE).
