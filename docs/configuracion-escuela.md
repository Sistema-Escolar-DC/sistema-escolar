# Adaptar el sistema a cualquier escuela

Todo lo que cambia de una escuela a otra se define en **Configuración** (menú lateral, solo el Director). Los valores iniciales son genéricos: no hay datos de ninguna escuela en el programa.

**Cómo empezar:** al entrar por primera vez el Director ve el **asistente de configuración**: nombre y logos, país y moneda, niveles y grados, turnos y períodos, recibos, módulos, seguridad y respaldos. Nada se guarda hasta el último paso. Después, todo se afina en **Configuración**.

**Cómo quedan los cambios:** al pulsar *Guardar configuración*, el servidor revisa todo otra vez, lo aplica y anota en la **bitácora** quién cambió qué (valor anterior → valor nuevo). El botón **Historial** muestra esos cambios. **Exportar** baja la configuración como archivo para copiarla a otra escuela con **Importar…** (la importación pasa por las mismas revisiones). **Restablecer sección** vuelve a los valores de fábrica (se aplica al guardar).

En la tabla de abajo, **Ya funciona** significa que el sistema ya obedece la opción hoy; **Se guarda para el módulo** significa que la opción ya se define y valida aquí, y el módulo que la usa (caja, inventario, personal, documentos…) la aplicará cuando se construya en su fase.

## Identidad y apariencia
| Opción | Estado |
|---|---|
| Nombre, siglas, código del centro, lema, dirección, teléfono, correo, distrito, zona, municipio, lugar de firma, director(a) y cargo | Ya funciona el nombre (menú, pantalla de acceso, pestaña); el resto se guarda para membretes y documentos |
| Logo izquierdo y derecho (se reducen solos), membrete con variables | Logo izquierdo ya funciona (menú y acceso); el resto, para reportes |
| Color principal y de acento, tema claro / oscuro / automático | Ya funciona |
| País, idioma, moneda (código y símbolo, antes o después), formato de números, formato de fechas, primer día de la semana | Moneda, números y fechas ya funcionan en pantalla; el idioma por ahora solo español |
| Zona horaria | Ya funciona (hora de la bitácora y respaldos) |

## Estructura académica
Niveles, grados, nombres y tamaño de secciones, turnos (con horario propio y responsable), duración de la hora clase, bloques del horario (clases, recreos, almuerzo; se pueden generar solos), año escolar con períodos (semestres, trimestres, cuatrimestres, bimestres o a medida), feriados y vacaciones (cada año o una vez), materias y plan de estudios (con ayuda para asignar materias a grados). **Se guarda para el módulo** académico y de horarios.

## Personal y permisos
Horario oficial de entrada y salida de cada turno y quién firma los reportes, horas de la jornada, tolerancia de tardías, alertas de saldo y tardías, saldo en ambos turnos, tipos de permiso (límite, color, si descuenta saldo, si exige documento), cargos y categorías de escalafón, campos del expediente (los de fábrica se pueden ocultar; se agregan los propios), documentos requeridos con vencimiento y aviso, comisiones, turnos de vigilancia, reglas de suplencias, reglas de alertas. **Ya funciona** en el módulo de personal docente: horario de turnos y firmas, jornada, tolerancia, alertas y saldo en ambos turnos. Lo demás **se guarda para** módulos futuros.

## Dinero y caja
Cuotas, aranceles, descuentos y becas (porcentaje o monto), serie y formato de numeración de recibos (`{SERIE}-{AAAA}-{N}`), reinicio del correlativo, copias, pie del recibo, quién anula, impuestos (tasas en centésimas, sin decimales flotantes), métodos de pago, fondo y tolerancia de caja, denominaciones para el arqueo, cierre diario y mensual, quién reabre, límites de gasto y quién aprueba según el monto (con segunda firma), plan de cuentas. Los **rubros** de ingreso y egreso siguen siendo registros del menú *Catálogos* (el asistente puede crear los más comunes). **Se guarda para el módulo** de caja, egresos y contabilidad.

## Inventario y bodega
Categorías de bienes (prefijo y vida útil), formato del código de cada bien, ubicaciones, estados, motivos y aprobación de bajas, stock mínimo y alertas, tallas y prendas de uniformes, categorías de proveedores. **Se guarda para el módulo** de inventario y bodega.

## Usuarios y seguridad
| Opción | Estado |
|---|---|
| Longitud mínima de contraseña, intentos antes de bloquear, minutos de bloqueo, duración de la sesión | Ya funciona |
| Cierre por inactividad (la web cierra la sesión y conserva los cambios sin enviar) | Ya funciona |
| **Roles propios** (por ejemplo “Secretaría”): parten de Contador, Tesorero, Digitador o Consulta y se ajusta el acceso módulo por módulo (sin acceso, lectura, lectura y escritura, todo) | Ya funciona; se asignan en *Usuarios y roles*; un rol no se puede quitar si alguien lo usa |
| Restringir un rol a ciertos turnos o niveles | Se guarda para los módulos de personal y estudiantes |
| Longitud del PIN de aprobación | Se guarda para egresos y cierres |

El Director es el único que entra a Configuración, Usuarios y Respaldo; un rol propio nunca puede hacerlo.

## Módulos y menú
Activar o desactivar cada módulo (oculto en el menú y bloqueado en el servidor; los datos no se borran), orden del menú y a qué pantalla entra cada rol (**ya funciona**). Qué widgets ve cada rol en el inicio se guarda para las pantallas de inicio de cada fase.

## Reportes y documentos
Papel, orientación, márgenes, logos en el encabezado, marca de agua, pie, sello, firmas, **textos de constancias, cartas y actas** con variables entre llaves (`{nombre}`, `{fecha}`, `{director}`…; el editor muestra las disponibles y una vista previa con datos de ejemplo) y agenda de entregas mensuales. **Se guarda para el módulo** de documentos y reportes.

## Datos y respaldos
Frecuencia (diaria, semanal, mensual), hora, cuántas copias conservar y carpeta de Drive propia (solo se tocan las carpetas con nombre de respaldo), mes de inicio del año fiscal, avisos por correo (destinatarios y qué eventos avisan). **Ya funciona.** Los correos salen desde la cuenta de Google que publicó el sistema y nunca llevan valores de la configuración.

> La hora del respaldo automático usa la zona horaria del proyecto de Apps Script (`appsscript.json`, por defecto El Salvador). Si la escuela está en otra zona, cámbiela también allí.

## Seguridad de esta función
- Solo el Director guarda; todo se valida en el servidor con las mismas reglas que la pantalla (tipos, límites, referencias entre tablas, variables de textos, rangos de montos).
- El repositorio es público: la configuración vive en la hoja `CONFIG` de **su** Google Drive, no en el código.
- Las imágenes solo admiten PNG, JPG o WEBP (no SVG) y pesan poco; se muestran siempre como imagen, nunca como código.
