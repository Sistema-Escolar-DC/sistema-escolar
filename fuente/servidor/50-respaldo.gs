// ---------- Respaldos en Drive ----------
// Copia completa de todos los archivos de Sheets en SISTEMA ESCOLAR/Respaldos/<fecha>.
// Se conservan los últimos COPIAS_RESPALDO. La copia fuera de Google se descarga desde la aplicación.

function carpetaRespaldos_() {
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
  for (var i = COPIAS_RESPALDO; i < todas.length; i++) {
    var it = carpeta.getFoldersByName(todas[i]);
    while (it.hasNext()) it.next().setTrashed(true);
  }
  return nombre;
}

function nombresRespaldos_(carpeta) {
  var it = carpeta.getFolders(), n = [];
  while (it.hasNext()) n.push(it.next().getName());
  return n.sort().reverse();
}

function accionRespaldoCrear_(ctx) {
  var nombre = crearRespaldo_();
  bit_(ctx, 'respaldo', '', nombre, { archivos: 1 + listarAnios_().length });
  return { nombre: nombre, respaldos: nombresRespaldos_(carpetaRespaldos_()) };
}
function accionRespaldoListar_() {
  return { respaldos: nombresRespaldos_(carpetaRespaldos_()), conservar: COPIAS_RESPALDO };
}

// Disparador diario (lo instala instalar()).
function respaldoDiario() {
  PROPS_ = null;
  var ctx = nuevoCtx_();
  var nombre = crearRespaldo_();
  bit_(ctx, 'respaldo_automatico', '', nombre, null, { usuario: 'sistema', _id: '' });
  volcarBitacora_(ctx);
}
