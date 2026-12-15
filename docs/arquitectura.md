# Arquitectura (fase 1)

Decisiones de fondo en `arquitectura-sistema-escolar.md` del proyecto: Google Sheets + Apps Script como base de datos, JavaScript sin framework como PWA, GitHub Pages para la web.

## Estructura del repositorio

```
fuente/compartido/   Código que corre igual en navegador y servidor (se empaqueta para ambos)
  comun.js           Dinero en centavos, ids, fechas, validación de campos, permisos por rol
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

- Usuarios con rol; contraseña con sal propia + "pimienta" solo en propiedades del script; token firmado `id.vence.versión.firma` que se invalida al cambiar clave, rol o estado; 5 intentos fallidos bloquean 15 min.
- El token viaja en el cuerpo del POST, nunca en la URL. No hay JSONP ni código remoto cargado.
- Cada cambio, inicio de sesión (incluidos fallidos) y permiso denegado queda en la bitácora (solo se agrega).
- La web usa Content-Security-Policy estricta y escapa todo texto antes de insertarlo.
- `construir.mjs` falla si encuentra secretos en `fuente/` o `docs/`. El repositorio es público: ninguna clave vive en él (todo está en Script Properties).
- Al cerrar sesión se borran los datos locales del equipo; si entra otra persona, no hereda los del usuario anterior.

## Límites conocidos y siguiente paso

- Sheets lee cada hoja completa al sincronizar cambios: cómodo hasta unos 20 000 movimientos al año; después conviene migrar a Postgres detrás de la misma API (`Datos` en el cliente y las acciones `sync` en el servidor son la única interfaz).
- Aún no hay dispositivos autorizados, cierre de períodos ni correlativos de recibos asignados por el servidor (fase 2).
- Los cálculos contables (partida doble, saldos) vivirán en el servidor con pruebas automáticas antes de usar dinero real.
