# Instalación y mantenimiento

Reglas generales:

- **Una instalación por negocio**, con su dominio y su volumen de datos.
- **Un solo contenedor** por instalación. No la escales en réplicas.
- Siempre con **HTTPS**. Sin él, además, el móvil puede no abrir la cámara.

## Qué necesitas

1. Una **contraseña** larga para entrar.
2. Una **clave de la API de Anthropic**, creada en <https://platform.claude.com>. Usa una distinta por negocio: así ves el gasto de cada uno y puedes ponerle un límite. El modelo por defecto, Claude Opus 5.6, no admite organizaciones con retención cero de datos.
3. Un servidor con Docker, o EasyPanel.

## EasyPanel

1. **Create project** y dentro **+ Service → App**.
2. **Source → GitHub**: este repositorio, rama `main`.
3. **Build → Dockerfile**.
4. **Environment**:

   ```env
   PANEL_PASSWORD=...
   ANTHROPIC_API_KEY=...
   ```

5. **Mounts → Add Volume**: ruta **`/app/data`**. Sin este volumen se pierden las facturas al actualizar.
6. **Domains**: el dominio del negocio, o el que crea EasyPanel, al puerto **3000**.
7. **Deploy**. Abre el dominio, entra y rellena nombre, NIF y trimestre.

Comprueba `https://<dominio>/api/health`: debe decir `"status":"ok"` y `"lector":"ok"`. Después sube una factura real y revisa que la lee.

## Servidor propio

```bash
git clone https://github.com/Abeelgutiierrez/Escaner-Facturas.git anax-facturas
cd anax-facturas
sh instalar.sh
```

Pregunta la contraseña, la clave y el dominio, y guarda las respuestas en `.env`. Si das un dominio que ya apunta al servidor, activa HTTPS solo (puertos 80 y 443 libres).

## Variables

| Variable            | Obligatoria | Para qué                                                               |
| ------------------- | ----------- | ---------------------------------------------------------------------- |
| `PANEL_PASSWORD`    | Sí          | Contraseña de acceso. Al cambiarla se cierran todas las sesiones       |
| `ANTHROPIC_API_KEY` | Para la IA  | Sin ella solo se añaden facturas a mano                                |
| `ANTHROPIC_MODEL`   | No          | Modelo de lectura. Por defecto `claude-opus-5-6`                       |
| `SESSION_SECRET`    | No          | Firma de las sesiones. Si falta, se crea una y se guarda con los datos |
| `LECTOR=simulado`   | No          | Modo demostración, sin IA. No lo uses con un negocio real              |
| `DATA_DIR`          | No          | Carpeta de datos. En Docker ya es `/app/data`                          |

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

| Qué pasa                                 | Qué hacer                                                                            |
| ---------------------------------------- | ------------------------------------------------------------------------------------ |
| «Falta la contraseña»                    | Define `PANEL_PASSWORD` y vuelve a desplegar                                         |
| Las facturas desaparecen al actualizar   | Falta el volumen en `/app/data`                                                      |
| «La clave de la IA no es válida»         | Revisa `ANTHROPIC_API_KEY`. Las facturas ya subidas se pueden volver a leer          |
| No lee ninguna factura                   | Mira el saldo y los límites de la cuenta de Anthropic y los registros del contenedor |
| Subir una foto falla en el móvil         | Si hay un proxy propio, permite cuerpos de al menos 25 MB                            |
| Tras entrar vuelve a pedir la contraseña | Usa HTTPS y comprueba que el proxy envía `X-Forwarded-Proto` y `X-Forwarded-Host`    |
