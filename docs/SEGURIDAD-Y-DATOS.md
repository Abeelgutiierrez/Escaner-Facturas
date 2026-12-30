# Seguridad y datos

## Qué se guarda y dónde

Todo está en el servidor del negocio, en `/app/data`: la base de datos, los archivos de las facturas, las carpetas de los trimestres y las copias diarias. No hay analítica ni servicios de terceros en la web.

## Qué sale del servidor

**Por defecto, nada.** Con Verifactu activado, los datos de cada factura que haces (tu nombre y NIF, los del cliente, conceptos e importes) se envían a la Agencia Tributaria. Las facturas se leen dentro del servidor, con PDF.js y Tesseract.

Solo si se configura `ANTHROPIC_API_KEY`, al subir una factura su imagen o PDF se envía a la API de Anthropic para leerla, junto con el nombre y el NIF del negocio. Las facturas añadidas a mano no se envían.

El modelo por defecto exige que Anthropic conserve los datos 30 días. Si rechaza una factura por sus filtros de seguridad, la petición pasa a otro modelo de Anthropic.

Las facturas contienen datos personales. Antes de usarlo con un cliente conviene que un profesional revise:

- que quien aloje el servidor, y Anthropic si se usa la IA, figuran como encargados del tratamiento, y la transferencia internacional;
- el registro de actividades y la información a los interesados del negocio;
- cuánto tiempo hay que conservar las facturas. La aplicación no borra nada por su cuenta.

## Medidas

- La contraseña creada en la aplicación se guarda cifrada (scrypt). Solo se puede crear en una instalación sin estrenar: si hay datos, no.
- Acceso con contraseña, sesiones firmadas de 30 días y límite de intentos por IP.
- Todas las páginas, archivos y rutas de la API exigen sesión, salvo la de entrada y `/api/health`.
- Las acciones que cambian datos solo se aceptan desde la propia web.
- Los archivos se comprueban por su contenido, no por su nombre, con un máximo de 20 MB.
- El texto de las facturas se trata como datos: no puede dar órdenes a la IA ni convertirse en fórmulas del Excel. Y nada se importa sin que una persona lo confirme.
- El certificado digital se guarda cifrado en `certificado.bin` y su contraseña no se guarda. La llave está en la base de datos: ni el archivo ni una copia sirven por separado, pero quien controle el servidor entero sí podría usarlo.
- Los registros de Verifactu no se pueden cambiar ni borrar desde la aplicación. Si alguien los toca por fuera, la comprobación diaria lo detecta y lo avisa.
- Política de seguridad de contenido y cabeceras de protección. El contenedor no se ejecuta como administrador.

## Lo que depende de quien la instala

- Abrir la aplicación y crear la contraseña nada más desplegarla.
- HTTPS, una contraseña larga y el servidor al día.
- Guardar copias completas fuera del servidor. **No van cifradas**: trátalas como las propias facturas.
- Es una contraseña por negocio: no hay usuarios separados ni registro de quién hizo cada cambio.
