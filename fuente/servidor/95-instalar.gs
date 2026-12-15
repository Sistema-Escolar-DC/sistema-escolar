// ---------- Instalación (se ejecuta una sola vez desde el editor de Apps Script) ----------

function crearArchivo_(ctx, nombre, mods) {
  var ss = SpreadsheetApp.create(nombre);
  var predeterminada = ss.getSheets()[0];
  var carpeta = DriveApp.getFolderById(secreto_('ID_CARPETA'));
  DriveApp.getFileById(ss.getId()).moveTo(carpeta);
  mods.forEach(function (m) { asegurarHoja_(ss, m); });
  ctx.abiertos[ss.getId()] = ss;
  return { ss: ss, predeterminada: predeterminada };
}

function crearArchivoAnio_(ctx, anio) {
  var mods = Object.keys(MODULOS).map(function (k) { return MODULOS[k]; }).filter(function (m) { return m.ambito === 'a'; });
  var r = crearArchivo_(ctx, 'ESCUELA ' + anio, mods);
  r.ss.deleteSheet(r.predeterminada);
  setProps_({ ['ID_ANIO_' + anio]: r.ss.getId() });
}

function instalar() {
  PROPS_ = null;
  if (prop_('ID_GLOBAL')) {
    Logger.log('El sistema ya estaba instalado. No se creó nada nuevo.');
    mostrarCodigoInstalacion();
    return;
  }
  var ctx = nuevoCtx_();
  var carpeta = DriveApp.createFolder('SISTEMA ESCOLAR');
  var codigo = aleatorio_(8).toUpperCase();
  setProps_({
    ID_CARPETA: carpeta.getId(),
    PIMIENTA: aleatorio_(48),
    CLAVE_TOKEN: aleatorio_(64),
    CODIGO_INSTALACION: codigo.slice(0, 4) + '-' + codigo.slice(4),
  });
  var mods = Object.keys(MODULOS).map(function (k) { return MODULOS[k]; }).filter(function (m) { return m.ambito === 'g'; });
  var r = crearArchivo_(ctx, 'ESCUELA - CONFIGURACION', mods);
  escribirConfigHoja_(r.ss, configATextos(configDefecto()));
  r.ss.deleteSheet(r.predeterminada);
  setProps_({ ID_GLOBAL: r.ss.getId() });
  crearArchivoAnio_(ctx, anioActual_());
  instalarRespaldoDiario();
  Logger.log('INSTALACIÓN TERMINADA.');
  mostrarCodigoInstalacion();
}

function mostrarCodigoInstalacion() {
  PROPS_ = null;
  var c = prop_('CODIGO_INSTALACION');
  if (c) Logger.log('Su CÓDIGO DE INSTALACIÓN es: ' + c + '   (se usa una sola vez, al crear el primer usuario Director desde la web)');
  else Logger.log('El primer usuario Director ya fue creado; el código de instalación ya no existe.');
}

// El disparador corre cada día a la hora elegida en Configuración; la frecuencia (diaria, semanal, mensual) la decide respaldoDiario().
function instalarRespaldoDiario() {
  var hora = ajustes_().respHora;
  ScriptApp.getProjectTriggers().forEach(function (t) {
    if (t.getHandlerFunction() === 'respaldoDiario') ScriptApp.deleteTrigger(t);
  });
  ScriptApp.newTrigger('respaldoDiario').timeBased().everyDays(1).atHour(hora).create();
  Logger.log('Respaldo automático programado (entre las ' + hora + ' y las ' + (hora + 1) + ' h).');
}

// Recuperación si se olvida la contraseña del Director (solo quien edita el proyecto de Apps Script puede hacerlo).
// 1) En Configuración del proyecto > Propiedades de la secuencia de comandos, agregue:
//      RESET_USUARIO = el usuario    RESET_CLAVE = la nueva contraseña (mínimo 8 caracteres)
//    Opcional: RESET_CORREO = el correo donde recibirá códigos de recuperación ("Olvidé mi contraseña").
// 2) Ejecute esta función. Las propiedades se borran solas al terminar; también levanta el bloqueo por intentos fallidos.
function restablecerClave() {
  PROPS_ = null;
  var nombre = String(prop_('RESET_USUARIO')).trim().toLowerCase();
  var clave = prop_('RESET_CLAVE');
  if (!nombre || !clave) { Logger.log('Primero cree las propiedades RESET_USUARIO y RESET_CLAVE (vea la guía de instalación).'); return; }
  var ctx = nuevoCtx_();
  conBloqueo_(function () {
    var f = buscarUsuario_(ctx, nombre);
    if (!f) throw Err_('DATOS', 'No existe el usuario ' + nombre);
    validarClave_(clave, nombre);
    var correo = leerCorreo_(prop_('RESET_CORREO'));
    var d = usuariosDe_(ctx);
    var n = Object.assign({}, f);
    if (correo) n.correo = correo;
    n.sal = aleatorio_(24); n.hash = hashClave_(clave, n.sal); n.activo = true;
    n.version_sesion = (Number(f.version_sesion) || 1) + 1; n._upd_srv = ts_(ctx);
    reemplazarFila_(d, n);
    volcar_(ctx);
  });
  var P = PropertiesService.getScriptProperties();
  P.deleteProperty('RESET_USUARIO'); P.deleteProperty('RESET_CLAVE'); P.deleteProperty('RESET_CORREO');
  CacheService.getScriptCache().remove('fallos:' + nombre);
  bit_(ctx, 'clave_restablecida', 'usuarios', '', { usuario: nombre }, { usuario: 'editor de Apps Script' });
  volcarBitacora_(ctx);
  Logger.log('Contraseña restablecida para ' + nombre + '. Ya puede iniciar sesión.');
}
