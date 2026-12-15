# Arquitectura (fase 1)

Decisiones de fondo en `arquitectura-sistema-escolar.md` del proyecto: Google Sheets + Apps Script como base de datos, JavaScript sin framework como PWA, GitHub Pages para la web.

## Estructura del repositorio

```
fuente/compartido/   Código que corre igual en navegador y servidor (se empaqueta para ambos)
  comun.js           Dinero en centavos, ids, fechas, validación de campos, permisos por rol
  reglas-personal.js Permisos, saldos (5 h = 1 día), llegadas tardías, horarios propios, alertas
  reglas-academico.js Carga, choques de horario, aulas, reservas, suplencias
  reglas-agenda.js   Eventos, entregas, avisos, calendario, .ics
  esquema.js         MODULOS: definición declarativa de datos, permisos y cómo se muestran
  fusion.js          Fusión de cambios con conflicto por campo y reloj del servidor
fuente/servidor/     Apps Script (.gs) → se concatena en dist/apps-script/Codigo.gs
fuente/web/          PWA: index.html, css, js (motor, almacén, sincronización, vistas), sw.js
herramientas/        construir.mjs (build), empaquetar.mjs, dev-servidor.mjs (práctica local)
pruebas/             node:test + simulador de Apps Script (corre el servidor real en memoria)
dist/apps-script/    Servidor listo para pegar (generado; CI verifica que esté al día)
```

## Cómo agregar un módulo

Agregar una entrada a `MODULOS` en `fuente/compartido/esquema.js` (campos, permisos, `ambito`, `ui`). Con eso el servidor crea la hoja, valida y autoriza, y la web genera menú, lista (búsqueda, filtro, orden, CSV) y formulario. La lógica propia de un módulo (recibos, arqueo, asientos) se agrega con `defView` y, en el servidor, con validaciones en `procesarCambio_`.

## Configuración por escuela (plantilla)

`fuente/compartido/config-escuela.js` declara todas las opciones (grupos → secciones → opciones con tipo, límites y valor por defecto). Esa única definición alimenta la validación (la misma función corre en el servidor y en la web), los valores de fábrica, la pantalla de Configuración y el asistente inicial. Cada opción es una fila clave/valor de la hoja `CONFIG`; listas y tablas se guardan como JSON.

- Solo el Director guarda (`config.guardar`); la revisión `config_rev` evita pisar cambios de otra sesión; cada cambio entra a la bitácora con el valor anterior y el nuevo (`config_guardar`, `config_asistente`, `config_importar`).
- Lo que el servidor necesita en cada solicitud (seguridad, respaldos, zona horaria, año fiscal, roles propios, módulos apagados) se copia a las propiedades del script `CFG_AJUSTES` y `CFG_PLANTILLA` al guardar, para no leer la hoja cada vez (`45-config.gs`). `puede()` consulta `PLANTILLA` (roles propios y módulos apagados) sin cambiar el comportamiento de fábrica.
- En la web, `plantilla.js` aplica colores, tema, logo, formatos, orden del menú, pantalla inicial y cierre por inactividad; `config-ui.js` dibuja los controles de cada tipo de opción.
- Para agregar una opción: una línea en `CONFIG_GRUPOS`. Aparece sola en la pantalla y se valida sola; si el servidor debe obedecerla, léala de `ajustes_()`.

## Datos

- Toda fila: `_id` (uid), `_creado`, `_upd_srv` (reloj del servidor, estrictamente creciente), `_por`, `_del` (borrado lógico), `_cv` (marca del servidor por campo).
- Montos: **centavos enteros** (`aCentavos`, `formatoDinero`). El servidor rechaza cualquier no entero.
- Relaciones solo por id (`t: 'ref'`); el servidor verifica que el registro exista y no esté borrado.
- `ambito: 'g'` → archivo global (catálogos, usuarios, bitácora, configuración). `ambito: 'a'` → un archivo de Sheets por año fiscal. Las columnas nuevas del esquema se agregan solas al final de la hoja.
- Las columnas de texto se marcan con formato "texto": Sheets no convierte fechas ni interpreta `=...` como fórmulas.

## Sincronización

1. La interfaz guarda en IndexedDB y pone el cambio en una **cola** (`campos`, `base` = `_upd_srv` que el usuario tenía). La pantalla muestra fila del servidor + cola; lo no enviado se marca "Pendiente".
2. `Sincronizador` envía la cola (lotes de 100) y los relojes `desde` del archivo global y del año; reintenta al volver la conexión, al volver a la pestaña y cada 60 s.
3. El servidor aplica cada cambio con `fusionar`: un campo choca si alguien más lo cambió **después de `base`** (reloj del servidor, nunca el del equipo). En conflicto gana el servidor en ese campo, el resto se aplica, y el usuario ve el aviso. Limitación: la base la informa el cliente, así que esto evita pérdidas por descuido, no es una barrera de seguridad; la barrera son los permisos por rol.
4. La respuesta trae las filas con `_upd_srv > desde` (paginadas). Un contador por módulo en las propiedades del script evita leer hojas sin cambios.
5. Reintentos son idempotentes (mismo `_id` y mismos valores no cambian nada).

## Seguridad

- Usuarios con rol; contraseña con sal propia + "pimienta" solo en propiedades del script; token firmado `id.vence.versión.firma` que se invalida al cambiar clave, rol o estado; 5 intentos fallidos bloquean 15 min. Recuperación por correo: código de 8 dígitos de un solo uso, vence en 15 min, solo se guarda su hash en la caché del script (`fuente/servidor/21-recuperar.gs`).
- El token viaja en el cuerpo del POST, nunca en la URL. No hay JSONP ni código remoto cargado.
- Cada cambio, inicio de sesión (incluidos fallidos) y permiso denegado queda en la bitácora (solo se agrega).
- La web usa Content-Security-Policy estricta y escapa todo texto antes de insertarlo.
- `construir.mjs` falla si encuentra secretos en `fuente/` o `docs/`. El repositorio es público: ninguna clave vive en él (todo está en Script Properties).
- Al cerrar sesión se borran los datos locales del equipo; si entra otra persona, no hereda los del usuario anterior.

## Límites conocidos y siguiente paso

- Sheets lee cada hoja completa al sincronizar cambios: cómodo hasta unos 20 000 movimientos al año; después conviene migrar a Postgres detrás de la misma API (`Datos` en el cliente y las acciones `sync` en el servidor son la única interfaz).
- Aún no hay dispositivos autorizados, cierre de períodos ni correlativos de recibos asignados por el servidor (fase 2).
- Los cálculos contables (partida doble, saldos) vivirán en el servidor con pruebas automáticas antes de usar dinero real.

## Módulo de personal docente

- **Las reglas viven en `fuente/compartido/reglas-*.js` como funciones puras.** El servidor las exige al guardar (`fuente/servidor/35-37-*.gs`, ganchos `REGLAS_[módulo]`) y la web las usa para avisar antes de enviar. Si una regla cambia, cambia en un solo sitio. El servidor además fija campos derivados (jornada del permiso, minutos de atraso, docente y materia de cada clase, estado «Tarde» de una entrega): lo que envía el cliente en esos campos se ignora.
- **Esquema:** además de `valida`/`req`, los módulos admiten `unicos` (combinaciones que no se repiten, sin importar mayúsculas), `protegido` (no se elimina un registro que otro módulo usa, en todos los años) y `etiqueta` compuesta. Tipos nuevos: `hora`, `color`, `enlace` (solo https), `horario`.
- **Qué es anual y qué global:** docentes, plazas, expedientes, tipos de permiso, feriados, materias, plan de estudios, franjas, aulas y comités son globales; permisos, asistencia, secciones, carga, horario, reservas, suplencias, eventos, entregas y avisos son de cada año.
- **Siembra:** la primera sincronización crea los tipos de permiso, las franjas del horario y, por año, los feriados nacionales (con id fijo: restaurar un respaldo no los duplica). El Director los ajusta.
- **Generador de horarios** (`fuente/web/js/generador.js`): solo en el navegador, función pura con semilla. Coloca primero lo más restringido, reparte cada materia en días distintos, repara moviendo una clase cuando no cabe y se queda con la mejor de varias variantes. El servidor vuelve a validar cada clase al guardarla, así que un cliente defectuoso no puede crear choques.
- **Sin dependencias de terceros:** la política de seguridad de la web (`script-src 'self'`) no permite CDN ni `eval`. Por eso los gráficos son SVG propios (`graficos.js`), la calculadora usa un analizador propio (`calculadora.js`) y los reportes se exportan con escritores propios de PDF (Helvetica estándar) y Excel (`exportar.js`). Las pruebas leen de vuelta lo que escriben (CRC del zip, tabla xref del PDF).
- **Informes:** `informes.js` construye un modelo neutro (títulos, bloques de tabla, firmas) y `exportar.js` lo muestra, lo imprime o lo exporta. Para agregar un informe basta con una entrada en `INFORMES` y un caso en `construirInforme`.
- **Excel propio:** `xlsx.js` lee y escribe .xlsx (zip con `DecompressionStream`, sin librerías) con listas desplegables, textos que conservan ceros, fechas y horas. `docentes-importar.js` (puro, con pruebas) convierte la plantilla en registros y los cruza con lo existente (nuevo, actualizar, igual); importar nunca elimina ni quita turnos.
- **Correo:** `60-correo.gs` envía el PDF de cada docente con `MailApp`, siempre al correo guardado del docente (nunca el que mande el cliente), solo Director y Contador, validando que sea PDF y respetando la cuota diaria de Google.
- **Archivos del expediente:** `61-archivos.gs` guarda PDF/JPG/PNG (máx. 8 MB, se comprueba el contenido real) en `SISTEMA ESCOLAR/Expedientes`, sin enlaces públicos. `archivos.obtener` exige rol y que un registro del expediente use el archivo. Solo esta acción admite solicitudes de más de 1.5 MB.
- **Google Calendar:** `62-calendario.gs` publica eventos y fechas límite de entregas. La tabla del servidor `calendar_enlaces` (no se sincroniza) recuerda qué evento de Google corresponde a cada registro, así que publicar se puede repetir: crea, actualiza y quita según haga falta. Se activa en Configuración → Datos y respaldos → Google Calendar.
- **Permisos de Google:** el manifiesto ahora pide también `script.send_mail` y `calendar`. Tras desplegar, el dueño del proyecto debe autorizarlos una vez (ver la guía de instalación).
- **Fuera de alcance por ahora:** importar los Excel antiguos de permisos y llegadas tardías, envío programado automático del consolidado, importar el formato de prematrícula del MINED y leer .xls/.xlsb antiguos.
