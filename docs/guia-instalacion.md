# Guía de instalación (sin programar)

Tiempo estimado: 30 minutos. Se hace una sola vez. Necesita: una cuenta de Google y acceso de administrador al repositorio en GitHub.

**Recomendación:** use una cuenta de Google *de la escuela* (por ejemplo `administracion.escuela@gmail.com`) como dueña de los datos, no una cuenta personal. Así el sistema no depende de una sola persona. Active la verificación en dos pasos en esa cuenta.

El sistema tiene dos partes:

- **Servidor**: un programa de Google (Apps Script) que guarda los datos en hojas de cálculo de Google Drive. Es gratis.
- **Aplicación web**: la pantalla que usa el personal. Se publica gratis con GitHub Pages.

---

## Parte A. Instalar el servidor en Google

1. Entre a <https://script.google.com> con la cuenta dueña de los datos y pulse **Nuevo proyecto**. Arriba, donde dice "Proyecto sin título", escriba **Sistema Escolar**.
2. En este repositorio abra el archivo `dist/apps-script/Codigo.gs`, pulse el botón **Copy raw file** (copiar archivo) y péguelo en el editor de Apps Script, **reemplazando todo** lo que haya en `Código.gs`.
3. A la izquierda pulse el engranaje **Configuración del proyecto** y active **Mostrar el archivo de manifiesto "appsscript.json" en el editor**. Vuelva al editor (ícono `<>`), abra `appsscript.json` y reemplace todo su contenido con el de `dist/apps-script/appsscript.json` del repositorio.
4. Pulse el ícono de **Guardar** (o `Ctrl + S`).
5. En la barra superior elija la función **instalar** en el menú desplegable y pulse **Ejecutar**.
   - Google pedirá permisos. Pulse **Revisar permisos**, elija su cuenta y, si aparece "Google no ha verificado esta aplicación", pulse **Configuración avanzada → Ir a Sistema Escolar (no seguro) → Permitir**. Es normal: el programa es suyo y solo accede a sus propios archivos de Drive y Sheets.
   - Al terminar, abajo aparece el **Registro de ejecución**. Busque la línea: `Su CÓDIGO DE INSTALACIÓN es: XXXX-XXXX`. **Anótelo**; lo necesitará en la Parte C. (Si lo pierde, ejecute la función `mostrarCodigoInstalacion`.)
   - Se crea en su Drive la carpeta **SISTEMA ESCOLAR** con el archivo de configuración y el del año actual, y se programa el respaldo automático de cada noche.
6. Pulse **Implementar → Nueva implementación**. En el engranaje junto a "Seleccionar tipo" elija **Aplicación web** y llene:
   - Descripción: `v1`
   - Ejecutar como: **Yo**
   - Quién tiene acceso: **Cualquier persona**
   - Pulse **Implementar** y **copie la "URL de la aplicación web"** (termina en `/exec`).

> **¿Es seguro "Cualquier persona"?** Significa que cualquiera con la dirección puede ver la pantalla de ingreso, nada más. Los datos solo se entregan a quien tenga usuario y contraseña, cada cambio queda en la bitácora y después de 5 intentos fallidos el usuario se bloquea 15 minutos. Esta opción es necesaria para que la aplicación web pueda comunicarse con Google.

---

## Parte B. Publicar la aplicación web

1. En GitHub, en este repositorio: **Settings → Pages → Build and deployment → Source: GitHub Actions**.
2. **Settings → Secrets and variables → Actions → pestaña Variables → New repository variable**:
   - Name: `APPS_SCRIPT_URL`
   - Value: la URL `/exec` que copió en el paso A6.
   (Es una *variable*, no un secreto: la dirección no da acceso a datos. Ninguna clave se guarda en el repositorio.)
3. Junte (merge) el Pull Request a la rama `main`. En la pestaña **Actions** verá correr "Pruebas y publicación"; al terminar, la aplicación queda en:
   `https://sistema-escolar-dc.github.io/sistema-escolar/`

Si prefiere no usar la variable, igual funciona: en la pantalla de ingreso de cada equipo se puede pegar la dirección una vez.

---

## Parte C. Primer ingreso

1. Abra la dirección de la aplicación. Como es la primera vez, verá **"Primera vez: cree el usuario Director"**.
2. Escriba el **código de instalación** (Parte A5), su nombre, un usuario (por ejemplo `director`) y una contraseña de al menos 8 caracteres.
3. Ya dentro, se abre solo el **asistente de configuración** (nombre, logos, país y moneda, niveles y grados, turnos, recibos, seguridad); tarda unos minutos y todo se puede cambiar después en **Configuración** (ver [`configuracion-escuela.md`](configuracion-escuela.md)). Luego, en **Usuarios y roles**, cree una persona por cada empleado, con su rol:
   - **Director**: todo.
   - **Contador**: catálogos contables y consulta de bitácora.
   - **Tesorero**: proveedores y, en las próximas fases, caja y depósitos.
   - **Digitador**: en las próximas fases, digita recibos.
   - **Consulta**: solo ve.
4. Para instalarla como aplicación en el teléfono o la computadora: en Chrome, menú ⋮ → **Instalar Sistema Escolar** (o "Agregar a pantalla de inicio").

Cada persona debe usar **su propio usuario**. No comparta contraseñas: la bitácora registra quién hizo cada cambio.

---

## Parte D. Actualizar a una versión nueva

**Automático (recomendado):** si ya activó el despliegue automático ([`guia-despliegue-automatico.md`](guia-despliegue-automatico.md)), no hace nada: al juntar el cambio en `main`, GitHub actualiza el servidor solo.

**Manual** (si el automático no está activado o falló). Cuando haya una versión nueva del servidor (el archivo `dist/apps-script/Codigo.gs` cambió):

1. Abra el proyecto en Apps Script, reemplace el contenido de `Código.gs` con el nuevo y guarde.
2. **Implementar → Administrar implementaciones →** lápiz ✏️ **→ Versión: Nueva versión → Implementar**. La dirección `/exec` **no cambia**.
   - Si Google pide **permisos nuevos** (los avisos por correo usan el permiso de enviar correo), revíselos y acepte igual que en la instalación. Para ver el aviso, ejecute una vez cualquier función desde el editor (por ejemplo `mostrarCodigoInstalacion`).
3. Compruébelo en la aplicación: **Mi cuenta y sincronización → Probar conexión** muestra la versión del servidor.

La aplicación web se actualiza sola al juntar cambios en `main`; si hay versión nueva, el sistema avisa que se recargue la página.

---

## Respaldos

- **Automático**: se copian todos los archivos a `SISTEMA ESCOLAR / Respaldos` en Drive (por defecto cada noche y se conservan 30; frecuencia, hora, cantidad y carpeta se eligen en **Configuración → Datos y respaldos**). También hay un botón en **Respaldo** para hacerlo al momento.
- **Fuera de Google (recomendado cada mes y al cerrar el año)**: en **Respaldo → Descargar respaldo** se baja un archivo `.json`. Guárdelo en una memoria USB o en otra cuenta. **Restaurar** vuelve a agregar lo que falte; nunca reemplaza datos existentes.

## Problemas frecuentes

- **"No se pudo conectar"**: revise la dirección `/exec` (debe terminar en `/exec`, no en `/dev`) y que la implementación tenga acceso "Cualquier persona".
- **"El servidor aún no está instalado"**: falta ejecutar `instalar` (A5).
- **Olvidó la contraseña de un usuario**: el Director la cambia en *Usuarios y roles*.
- **Olvidó la contraseña del Director**: en Apps Script → Configuración del proyecto → **Propiedades de la secuencia de comandos** agregue `RESET_USUARIO` (el usuario) y `RESET_CLAVE` (la contraseña nueva, mínimo 8 caracteres); luego ejecute la función `restablecerClave`. Opcional: `RESET_CORREO` guarda también el correo de recuperación de esa cuenta. Las propiedades se borran solas y se levanta el bloqueo por intentos fallidos.
- **Olvidó su contraseña (cualquier usuario)**: en la pantalla de ingreso, «¿Olvidó su contraseña?» envía un código de 8 dígitos al correo guardado en su usuario (vence en 15 minutos, un solo uso, máximo 5 intentos; 1 pedido por minuto y 3 por hora por usuario; la escuela no gasta los últimos 20 correos diarios de Google). Para que funcione, el Director debe haber guardado el correo del usuario en Usuarios y roles. El Director también puede enviar el código o escribir una contraseña nueva desde esa pantalla; ambas cosas levantan el bloqueo. Todo queda en la bitácora.
- **No edite a mano** las hojas de cálculo (en especial `usuarios` y `bitacora`): el sistema depende de su formato. Para consultar datos use la aplicación o descargue un respaldo.

## Permisos nuevos (versión 0.3.0): correo y Google Calendar

El servidor ahora puede enviar correos (expedientes a docentes) y publicar en Google Calendar. Son permisos nuevos de la cuenta dueña del proyecto, y Google no los aplica solo:

1. Abra el proyecto en Apps Script con la cuenta dueña.
2. Elija cualquier función (por ejemplo `respaldoDiario`) y pulse **Ejecutar**.
3. Google pedirá permisos: **Revisar permisos → Permitir** (si aparece "no verificada": Configuración avanzada → Ir a… → Permitir).
4. Si usa el despliegue automático, repita el paso 1 de la sección «Cómo funciona de ahí en adelante» solo si Google lo pide; la autorización de los pasos 2 y 3 se hace una vez.

Mientras no se autoricen, el resto del sistema sigue funcionando; solo fallarán «Enviar expedientes» y «Google Calendar». Los correos salen de la cuenta dueña y Google limita los envíos diarios (el sistema muestra cuántos quedan).
