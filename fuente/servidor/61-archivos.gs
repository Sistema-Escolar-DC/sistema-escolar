// ---------- Archivos del expediente en Drive ----------
// Los archivos quedan privados en SISTEMA ESCOLAR/Expedientes. No hay enlaces públicos: la aplicación los pide
// a este servidor, que comprueba el rol, que el archivo esté en esa carpeta y que un registro del expediente lo use.

var MAX_ARCHIVO_BYTES = 8 * 1024 * 1024;
var TIPOS_ARCHIVO_ = { pdf: 'application/pdf', jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png' };

function carpetaExpedientes_() {
  var raiz = DriveApp.getFolderById(secreto_('ID_CARPETA'));
  var it = raiz.getFoldersByName('Expedientes');
  return it.hasNext() ? it.next() : raiz.createFolder('Expedientes');
}

function enCarpeta_(archivo, carpeta) {
  var ps = archivo.getParents();
  while (ps.hasNext()) if (ps.next().getId() === carpeta.getId()) return true;
  return false;
}

function archivoDeExpediente_(id, carpeta) {
  if (!/^[A-Za-z0-9_-]{10,80}$/.test(String(id || ''))) throw Err_('DATOS', 'Archivo inválido.');
  var f;
  try { f = DriveApp.getFileById(id); } catch (e) { throw Err_('DATOS', 'El archivo ya no existe en Drive.'); }
  if (!enCarpeta_(f, carpeta)) throw Err_('PERMISO', 'Ese archivo no pertenece a los expedientes.');
  return f;
}

function itemsConArchivo_(ctx, id) {
  return vivas_(ctx, 'expediente_items', 0).filter(function (i) { return i.archivo_id === id; });
}

function magicoValido_(ext, b) {
  if (ext === 'pdf') return b[0] === 37 && b[1] === 80 && b[2] === 68 && b[3] === 70;
  if (ext === 'png') return b[0] === -119 && b[1] === 80 && b[2] === 78 && b[3] === 71;
  return b[0] === -1 && b[1] === -40 && b[2] === -1;
}

function accionArchivosSubir_(ctx, p) {
  var docente = cargarMod_(ctx, MODULOS.docentes, null);
  var fila = docente.filas[docente.idx[String(p.docente || '')]];
  if (!fila || fila._del) throw Err_('DATOS', 'El docente no existe.');
  var nombre = String(p.nombre || '').replace(/[\\\/\r\n]+/g, '_').trim().slice(0, 100);
  var m = /\.([A-Za-z0-9]{2,5})$/.exec(nombre);
  var ext = m ? m[1].toLowerCase() : '';
  if (!TIPOS_ARCHIVO_[ext]) throw Err_('DATOS', 'Solo se aceptan archivos PDF, JPG o PNG.');
  if (typeof p.datos !== 'string' || !p.datos) throw Err_('DATOS', 'Falta el archivo.');
  var bytes;
  try { bytes = Utilities.base64Decode(p.datos); } catch (e) { throw Err_('DATOS', 'No se pudo leer el archivo.'); }
  if (!bytes || bytes.length < 16) throw Err_('DATOS', 'El archivo está vacío.');
  if (bytes.length > MAX_ARCHIVO_BYTES) throw Err_('DATOS', 'El archivo supera los 8 MB.');
  if (!magicoValido_(ext, bytes)) throw Err_('DATOS', 'El contenido no corresponde a un archivo ' + ext.toUpperCase() + '.');
  var guardado = carpetaExpedientes_().createFile(Utilities.newBlob(bytes, TIPOS_ARCHIVO_[ext], (fila.nip || 'doc') + '_' + ahoraLocal_().replace(/[-: ]/g, '').slice(0, 12) + '_' + nombre));
  bit_(ctx, 'archivo_subir', 'expediente_items', String(p.docente), { archivo: nombre, bytes: bytes.length });
  return { id: guardado.getId(), nombre: nombre, tam: bytes.length };
}

function accionArchivosObtener_(ctx, p) {
  var carpeta = carpetaExpedientes_();
  var f = archivoDeExpediente_(p.id, carpeta);
  if (!itemsConArchivo_(ctx, f.getId()).length) throw Err_('PERMISO', 'Ese archivo no está asociado a ningún registro del expediente.');
  var blob = f.getBlob(), bytes = blob.getBytes();
  if (bytes.length > MAX_ARCHIVO_BYTES) throw Err_('DATOS', 'El archivo es demasiado grande para abrirlo desde la aplicación.');
  bit_(ctx, 'archivo_ver', 'expediente_items', f.getId(), { bytes: bytes.length });
  return { nombre: blob.getName(), mime: blob.getContentType(), datos: Utilities.base64Encode(bytes) };
}

// Quita un archivo que se subió pero no llegó a usarse (por ejemplo, el usuario canceló el formulario).
function accionArchivosEliminar_(ctx, p) {
  var f = archivoDeExpediente_(p.id, carpetaExpedientes_());
  if (itemsConArchivo_(ctx, f.getId()).length) throw Err_('DATOS', 'El archivo está en uso; elimine primero el registro del expediente.');
  f.setTrashed(true);
  bit_(ctx, 'archivo_quitar', 'expediente_items', f.getId(), '');
  return { eliminado: true };
}

// Al guardar un registro del expediente: el archivo debe estar en la carpeta del sistema; si se reemplaza, el anterior va a la papelera.
REGLAS_.expediente_items = function (ctx, d, fila, actual) {
  var nuevo = fila.archivo_id || '', previo = actual ? (actual.archivo_id || '') : '';
  if (nuevo && nuevo !== previo) archivoDeExpediente_(nuevo, carpetaExpedientes_());
  if (previo && previo !== nuevo) quitarArchivoSiLibre_(ctx, previo, fila._id);
  return {};
};
REGLAS_ELIMINAR_.expediente_items = function (ctx, d, actual) {
  if (actual.archivo_id) quitarArchivoSiLibre_(ctx, actual.archivo_id, actual._id);
};
function quitarArchivoSiLibre_(ctx, id, exceptoItem) {
  try {
    var otros = itemsConArchivo_(ctx, id).filter(function (i) { return i._id !== exceptoItem; });
    if (otros.length) return;
    var f = archivoDeExpediente_(id, carpetaExpedientes_());
    f.setTrashed(true);
    bit_(ctx, 'archivo_quitar', 'expediente_items', id, 'Se quitó del expediente');
  } catch (e) { console.error('archivo: ' + (e && e.message)); }
}
