# Instalación y mantenimiento

Reglas generales:

- **Una instalación por negocio**, con su dominio y su volumen de datos.
- **Un solo contenedor** por instalación. No la escales en réplicas.
- Siempre con **HTTPS**. Sin él, además, el móvil puede no abrir la cámara.

## Qué necesitas

1. Un servidor con Docker, o EasyPanel. Con 1 GB de memoria libre hay de sobra.
2. Opcional: una **clave de la API de Anthropic**, si quieres que lea la IA. Se crea en <https://platform.claude.com>. Usa una distinta por negocio: así ves el gasto de cada uno y puedes ponerle un límite. El modelo por defecto, Claude Opus 5.6, no admite organizaciones con retención cero de datos.

## EasyPanel

1. **Create project** y dentro **+ Service → App**.
2. **Source → GitHub**: este repositorio, rama `main`.
3. **Build → Dockerfile**.
4. **Environment**: déjalo vacío. La contraseña se crea en el paso 7. Si prefieres fijarla tú, añade `PANEL_PASSWORD=...`; para leer con IA, `ANTHROPIC_API_KEY=...`.
5. **Mounts → Add Volume**: ruta **`/app/data`**. Sin este volumen se pierden las facturas al actualizar.
6. **Domains**: el dominio del negocio, o el que crea EasyPanel, al puerto **3000**.
7. **Deploy** y abre el dominio **enseguida**: la primera persona que entra crea la contraseña. Después, rellena nombre, NIF y trimestre, o pulsa **Ver un ejemplo**.

Comprueba `https://<dominio>/api/health`: debe decir `"status":"ok"`, y `"lector":"local"` (gratuita) o `"ia"`. Después sube una factura real y revisa que la lee.

## Servidor propio

```bash
git clone https://github.com/Abeelgutiierrez/Escaner-Facturas.git anax-facturas
cd anax-facturas
sh instalar.sh
```

Pregunta la contraseña, la clave y el dominio (todo opcional), y guarda las respuestas en `.env`. Si das un dominio que ya apunta al servidor, activa HTTPS solo (puertos 80 y 443 libres).

## Variables

Todas son opcionales.

| Variable            | Para qué                                                                                           |
| ------------------- | -------------------------------------------------------------------------------------------------- |
| `PANEL_PASSWORD`    | Fija la contraseña desde el servidor. Mientras tenga valor, manda sobre la creada en la aplicación |
| `ANTHROPIC_API_KEY` | Leer las facturas con IA. Sin ella se leen gratis en el servidor                                   |
| `ANTHROPIC_MODEL`   | Modelo de la IA. Por defecto `claude-opus-5-6`                                                     |
| `LECTOR=local`      | Lectura gratuita aunque haya clave                                                                 |
| `PLAN`              | `basico` o `premium`: fija el plan. Sin ella se elige en Ajustes                                   |
| `SESSION_SECRET`    | Firma de las sesiones. Si falta, se crea una y se guarda con los datos                             |
| `DATA_DIR`          | Carpeta de datos. En Docker ya es `/app/data`                                                      |

## Verifactu

Viene apagado. Se activa por instalación, con estas variables:

| Variable              | Para qué                                                                            |
| --------------------- | ----------------------------------------------------------------------------------- |
| `VERIFACTU`           | `pruebas` (entorno de pruebas de Hacienda, sin validez) o `real`. Sin ella, apagado |
| `PRODUCTOR_NOMBRE`    | Quien fabrica y vende el programa, no quien lo usa. Va en cada registro             |
| `PRODUCTOR_NIF`       | Su NIF                                                                              |
| `PRODUCTOR_DOMICILIO` | Su dirección postal, para la declaración responsable                                |
| `PRODUCTOR_FIRMA`     | Fecha y lugar en que firma la declaración, como `1 de enero de 2027, Madrid`        |

**Rellenar las cuatro es firmar la declaración responsable** de la versión instalada. Antes, el fabricante tiene que comprobar que la cumple. En `real` no se puede facturar sin ella.

Después, quien usa la aplicación carga su certificado digital (.p12 o .pfx) en **Ajustes → Envío a Hacienda**.

Primero, en pruebas:

1. Monta **una instalación aparte**, solo para probar, con `VERIFACTU=pruebas`. Las facturas de prueba no se pueden mezclar con las de verdad: con ellas dentro, `real` no deja facturar.
2. Carga un certificado real. El entorno de pruebas también lo exige.
3. Haz una factura, una rectificativa y una anulación. Las tres deben acabar aceptadas.
4. Lee el QR del PDF con el móvil: debe abrir la web de pruebas de Hacienda y encontrar la factura.

Ten en cuenta:

- Con una factura hecha en `real`, ya no se puede apagar aunque se quite la variable.
- La hora del servidor tiene que ser exacta.
- Si falla la conexión, se reintenta cada 5 minutos y se avisa en todas las pantallas de cuántas faltan.
- **Volver a una copia antigua es peligroso**: las facturas hechas después ya están en Hacienda, y sus números se repetirían. Hacienda rechazaría las nuevas por repetidas, y la aplicación no deja saltar números. Si se ha perdido todo, no hagas facturas hasta resolverlo con el fabricante.
- El certificado no va en las copias. Al mudarse de servidor hay que volver a cargarlo.

## Actualizar

Descarga antes una copia completa en **Ajustes**. Después, en EasyPanel pulsa **Deploy**; en servidor propio, `git pull && sh instalar.sh`. La base de datos se adapta sola.

## Copias de seguridad

Hay dos, para dos problemas distintos:

- **Diaria y automática**, en `/app/data/copias`. Guarda 14 días de datos, sin los archivos de las facturas. Está en el mismo servidor: sirve para deshacer un error, no si se pierde el servidor.
- **Completa y manual**, en **Ajustes → Descargar copia completa**: datos, facturas y carpetas en un ZIP. Descárgala al menos al finalizar cada trimestre y guárdala fuera del servidor.

**Volver a otro día**, en la consola del contenedor:

```bash
node scripts/restaurar.mjs              # lista los días
node scripts/restaurar.mjs 2026-03-14   # prepara ese día
```

Reinicia el servicio para aplicarla. La base de datos anterior queda guardada como `facturas.db.antes-…`.

**Mudarse de servidor o recuperarse de una pérdida**: instala la aplicación de cero, entra y, en la primera pantalla, abre **Tengo una copia de otra instalación**. Solo se puede en una instalación sin configurar, para no pisar datos.

## Problemas frecuentes

| Qué pasa                                 | Qué hacer                                                                                              |
| ---------------------------------------- | ------------------------------------------------------------------------------------------------------ |
| He olvidado la contraseña                | Define `PANEL_PASSWORD` con una nueva y vuelve a desplegar. Mientras la dejes, será la que vale        |
| No sé qué contraseña tiene               | Mira `PANEL_PASSWORD` en Environment. Si la quitas en una instalación sin estrenar, la creas al entrar |
| «Falta la contraseña»                    | Hay datos pero ninguna contraseña. Define `PANEL_PASSWORD` y vuelve a desplegar                        |
| Las facturas desaparecen al actualizar   | Falta el volumen en `/app/data`                                                                        |
| «La clave de la IA no es válida»         | Revisa `ANTHROPIC_API_KEY`. Las facturas ya subidas se pueden volver a leer                            |
| Una foto se lee mal                      | Repítela con luz, sin arrugas y con la factura entera. Los PDF originales se leen mucho mejor          |
| Subir una foto falla en el móvil         | Si hay un proxy propio, permite cuerpos de al menos 25 MB                                              |
| Tras entrar vuelve a pedir la contraseña | Usa HTTPS y comprueba que el proxy envía `X-Forwarded-Proto` y `X-Forwarded-Host`                      |
