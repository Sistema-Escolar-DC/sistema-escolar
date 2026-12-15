// ---------- Respaldos en Drive ----------
// Copia completa de todos los archivos de Sheets en SISTEMA ESCOLAR/Respaldos/<fecha>.
// Se conservan las últimas `respCopias` (configurable). Solo se tocan las carpetas con nombre de respaldo (AAAAMMDD_HHMM). La copia fuera de Google se descarga desde la aplicación.

function carpetaRespaldos_() {
  var propia = ajustes_().respCarpeta;   // carpeta elegida por la escuela en Configuración
  if (propia) return DriveApp.getFolderById(propia);
  var raiz = DriveApp.getFolderById(secreto_('ID_CARPETA'));
  var it = raiz.getFoldersByName('Respaldos');
  return it.hasNext() ? it.next() : raiz.createFolder('Respaldos');
}

function crearRespaldo_() {
  var carpeta = carpetaRespaldos_();
  var nombre = ahoraLocal_().replace(/[-:]/g, '').replace(' ', '_').slice(0, 13);
  var destino = carpeta.createFolder(nombre);
  var ids = [secreto_('ID_GLOBAL')];
  listarAnios_().forEach(function (a) { ids.push(prop_('ID_ANIO_' + a)); });
  ids.forEach(function (id) {
    var f = DriveApp.getFileById(id);
    f.makeCopy(f.getName() + ' (' + nombre + ')', destino);
  });
  var todas = nombresRespaldos_(carpeta);
  for (var i = ajustes_().respCopias; i < todas.length; i++) {
    var it = carpeta.getFoldersByName(todas[i]);
    while (it.hasNext()) it.next().setTrashed(true);
  }
  return nombre;
}

function nombresRespaldos_(carpeta) {
  var it = carpeta.getFolders(), n = [];
  while (it.hasNext()) { var nom = it.next().getName(); if (/^\d{8}_\d{4}$/.test(nom)) n.push(nom); }
  return n.sort().reverse();
}

function accionRespaldoCrear_(ctx) {
  var nombre = crearRespaldo_();
  bit_(ctx, 'respaldo', '', nombre, { archivos: 1 + listarAnios_().length });
  return { nombre: nombre, respaldos: nombresRespaldos_(carpetaRespaldos_()) };
}
function accionRespaldoListar_() {
  return { respaldos: nombresRespaldos_(carpetaRespaldos_()), conservar: ajustes_().respCopias };
}

// ¿Toca respaldar hoy según la frecuencia elegida? (el disparador corre cada día)
function respaldoDebido_() {
  var f = ajustes_().respFrecuencia;
  var d = new Date(Date.now() + ajustes_().zonaMs);
  if (f.indexOf('Semanal') === 0) return d.getUTCDay() === 1;
  if (f.indexOf('Mensual') === 0) return d.getUTCDate() === 1;
  return true;
}

// Disparador diario (lo instala instalar()).
function respaldoDiario() {
  PROPS_ = null;
  cargarPlantilla_();
  if (!respaldoDebido_()) return;
  var ctx = nuevoCtx_();
  var quien = { usuario: 'sistema', _id: '' };
  var nombre;
  try {
    nombre = crearRespaldo_();
  } catch (e) {
    bit_(ctx, 'respaldo_fallido', '', '', { error: String(e && e.message || e).slice(0, 200) }, quien);
    volcarBitacora_(ctx);
    avisar_('Respaldo automático (hecho o fallido)', 'Falló el respaldo automático', 'No se pudo crear la copia de respaldo. Entre al sistema y use Respaldo > Crear copia ahora; si el problema sigue, revise la carpeta de Drive.');
    throw e;
  }
  bit_(ctx, 'respaldo_automatico', '', nombre, null, quien);
  volcarBitacora_(ctx);
  avisar_('Respaldo automático (hecho o fallido)', 'Respaldo automático creado', 'Se creó la copia de respaldo ' + nombre + '.');
}
