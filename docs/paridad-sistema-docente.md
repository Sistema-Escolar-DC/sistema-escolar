# Paridad con el «Sistema de Gestión Docente» de archivo único

Comparación de funciones entre el sistema anterior (un solo archivo HTML) y este. No contiene datos de personas ni de la escuela.

## Ya existía en este sistema
Año fiscal, permisos con saldos, llegadas tardías, calendario, entregas y avisos, estadísticas, calculadoras, reportes en PDF/Excel, bitácora, respaldo, usuarios y roles, trabajo sin conexión con sincronización.

## Agregado en esta versión
- Menú lateral con secciones desplegables (el estado se recuerda en cada equipo).
- Selector de turno y de año en la barra superior; el turno filtra las pantallas de personal.
- Buscador global (Ctrl+K), campana de avisos, reloj, cierre de sesión por inactividad (configurable) y módulos ocultables.
- Docentes: DUI (solo roles con acceso a expedientes), partida, jornada, orden, plantilla de Excel, importación con vista previa, exportar e imprimir nómina.
- Enviar expedientes por correo y descargarlos en ZIP.
- Documentos del expediente en Drive.
- Publicación en Google Calendar.

## No se implementó (y por qué)
- Importar los Excel antiguos de permisos y llegadas tardías: es una migración puntual; la plantilla de docentes cubre el alta masiva.
- Envíos programados del consolidado: requieren disparadores y generar PDF en el servidor.
- Vaciar un turno, marcador biométrico/SIGES y formato de prematrícula del MINED: dependen de formatos externos que no hay que mantener aquí.
- Leer .xls/.xlsb: se pide guardar como .xlsx.
- Logos en reportes y acceso: la configuración recorta valores a 200 caracteres; requeriría una acción propia para imágenes.
