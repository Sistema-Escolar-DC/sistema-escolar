# Guía: despliegue automático del servidor (se hace una sola vez)

**Qué logra:** cada vez que se aprueba (merge) un cambio en `main` que modifica el servidor, GitHub lo sube solo a Google Apps Script y actualiza la implementación existente. La dirección `/exec` **no cambia** y ya no hay que copiar y pegar código (Parte D de la guía de instalación).

Tiempo: 20 minutos. Necesita: la cuenta de Google **dueña del proyecto de Apps Script** (la de la escuela) y acceso de administrador al repositorio en GitHub.

> **Regla de oro:** las credenciales de este paso son como una contraseña. Se pegan **solo** en los secretos de GitHub (paso 5). No las envíe por chat, correo ni las suba al repositorio.

---

## 1. Activar la API de Apps Script

1. Con la cuenta dueña del proyecto, abra <https://script.google.com/home/usersettings>.
2. Active el interruptor **API de Google Apps Script** (debe quedar en azul, "Activada").

Sin esto, el despliegue falla con "User has not enabled the Apps Script API".

## 2. Copiar el ID del proyecto y el ID de la implementación

1. Abra el proyecto en <https://script.google.com> → engranaje **Configuración del proyecto** → copie el **ID de secuencia de comandos** (texto largo de letras y números). Este es el `APPS_SCRIPT_ID`.
2. **Implementar → Administrar implementaciones.** Elija la implementación activa tipo "Aplicación web" (la que creó en la Parte A paso 6) y copie su **ID de implementación** (empieza con `AKfycb…`). Este es el `APPS_SCRIPT_DEPLOYMENT_ID`.
   - Comprobación: la dirección `/exec` que usa el sistema es `https://script.google.com/macros/s/` + ese ID + `/exec`. Si coincide, es la correcta.
   - No cree una implementación nueva: se perdería la dirección actual.

## 3. Obtener las credenciales de clasp (en su computadora)

clasp es la herramienta oficial de Google para subir código a Apps Script.

1. Instale **Node.js** (versión LTS) desde <https://nodejs.org> si no lo tiene. Instalar con todo por defecto.
2. Abra una terminal (Windows: busque **Símbolo del sistema** o **PowerShell**) y ejecute:

   ```
   npx @google/clasp@3.4.1 login
   ```

   Si pregunta "Ok to proceed (y)", escriba `y` y Enter.
3. Se abre el navegador. Elija la **cuenta dueña del proyecto**, pulse **Permitir** (si dice "Google no ha verificado esta aplicación": **Configuración avanzada → Continuar**). Al terminar la terminal dice que inició sesión.
4. Eso crea el archivo `.clasprc.json` en su carpeta de usuario:
   - Windows: `C:\Users\SU_USUARIO\.clasprc.json`
   - Mac / Linux: `~/.clasprc.json`

   (Si el navegador no logra volver a la terminal, repita con `npx @google/clasp@3.4.1 login --no-localhost` y pegue el código que le muestre.)

## 4. Abrir el archivo de credenciales

Ábralo con el Bloc de notas (Windows: clic derecho → Abrir con → Bloc de notas), seleccione **todo** (`Ctrl + A`) y copie (`Ctrl + C`). Debe empezar con `{` y terminar con `}`.

## 5. Crear los tres secretos en GitHub

En el repositorio: **Settings → Secrets and variables → Actions → pestaña Secrets → New repository secret**. Cree uno por uno:

- Name: `CLASPRC_JSON` → Secret: todo el contenido copiado en el paso 4.
- Name: `APPS_SCRIPT_ID` → Secret: el ID del paso 2.1.
- Name: `APPS_SCRIPT_DEPLOYMENT_ID` → Secret: el ID del paso 2.2.

Los nombres deben quedar **exactamente así** (mayúsculas y guiones bajos). Después de guardar, GitHub nunca vuelve a mostrar el valor.

## 6. Limpiar y probar

1. Cierre el Bloc de notas **sin guardar cambios** y borre `.clasprc.json` de su computadora (ya vive en GitHub). Si algún día necesita rehacer el paso 3, el login lo crea otra vez.
2. En GitHub: pestaña **Actions → "Desplegar servidor en Apps Script" → Run workflow → Run workflow**.
3. Espere 1–2 minutos. Debe terminar en verde ✅. Si falla, abra la ejecución y lea el mensaje en rojo (ver "Si algo falla").
4. En la aplicación web: **Mi cuenta y sincronización → Probar conexión** muestra la versión del servidor. En Apps Script, **Implementar → Administrar implementaciones** mostrará una versión nueva con la descripción `main xxxxxxx`.

## Cómo funciona de ahí en adelante

1. Se aprueba un Pull Request (merge a `main`).
2. Si el cambio toca `dist/apps-script/`, GitHub corre las pruebas, sube el código, crea una versión nueva y actualiza la implementación. No hay que hacer nada más.
3. La aplicación web se publica sola en GitHub Pages, como antes, y muestra el botón **Novedades** con los cambios.
4. Mientras no existan los secretos, el flujo no hace nada (solo deja un aviso amarillo en Actions) y se sigue usando la Parte D manual.

Apps Script permite hasta 200 versiones por proyecto; por eso solo se despliega cuando cambia el servidor, no en cada merge.

## Si algo falla

- **"Faltan secretos"**: revise que los tres nombres estén escritos exactamente igual.
- **"User has not enabled the Apps Script API"**: repita el paso 1 con la cuenta dueña del proyecto.
- **Error de autenticación / `invalid_grant` / "Could not read API credentials"**: la credencial dejó de valer (cambió la contraseña de la cuenta, la revocó o pasaron meses sin usarla). Repita los pasos 3, 4 y 5 (solo `CLASPRC_JSON`, se reemplaza el valor).
- **"Requested entity was not found"**: algún ID está mal o la cuenta del paso 3 no es dueña del proyecto. Revise el paso 2.
- **Cualquier otro problema:** el despliegue manual de la Parte D de la guía de instalación sigue funcionando siempre; no hay urgencia.

## Seguridad

- La credencial permite modificar sus proyectos de Apps Script. Si cree que se filtró: <https://myaccount.google.com/permissions> → elimine "clasp" y repita los pasos 3 a 5.
- Los secretos no se entregan a Pull Requests de personas externas. Aun así, no dé acceso de escritura al repositorio a quien no sea de confianza: quien pueda juntar cambios en `main` puede cambiar el servidor.

---

# Para quien publica cambios: cómo alimentar «Qué hay de nuevo»

Cada cambio visible para el personal se anota en `fuente/web/novedades.json` (la más nueva arriba) y se sube el número de `version` en `package.json` al mismo valor. Las pruebas fallan si no coinciden.

```json
{
  "version": "0.3.0",
  "fecha": "2026-12-20",
  "titulo": "Título corto",
  "cambios": ["Qué cambió, en lenguaje simple.", "Otra mejora."]
}
```

Después `npm run build` y subir también `dist/`. Cada persona verá un número rojo en el botón **Novedades** hasta que abra la lista en su equipo.
