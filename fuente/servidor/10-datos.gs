// ---------- Acceso a Google Sheets ----------
// Cada módulo es una pestaña. Columnas de sistema primero, luego los campos del esquema.

function abrir_(ctx, id) {
  if (!ctx.abiertos[id]) ctx.abiertos[id] = SpreadsheetApp.openById(id);
  return ctx.abiertos[id];
}

function ssGlobal_(ctx) { return abrir_(ctx, secreto_('ID_GLOBAL')); }

function ssDe_(ctx, mod, anio) {
  if (mod.ambito === 'g') return ssGlobal_(ctx);
  var id = prop_('ID_ANIO_' + Number(anio));
  if (!id) throw Err_('DATOS', 'El año ' + anio + ' no existe. Pida al Director que lo cree.');
  return abrir_(ctx, id);
}

function columnas_(mod) {
  var c = SISTEMA.slice();
  for (var i = 0; i < mod.campos.length; i++) c.push(mod.campos[i].k);
  return c;
}

function formatoTexto_(mod, col) {
  if (col === '_upd_srv' || col === '_del') return false;
  if (SISTEMA.indexOf(col) >= 0) return true;
  for (var i = 0; i < mod.campos.length; i++) {
    if (mod.campos[i].k === col) return ['numero', 'dinero', 'bool'].indexOf(mod.campos[i].t) < 0;
  }
  return true;
}

// Crea la pestaña si falta y agrega al final las columnas nuevas del esquema (migración simple).
function asegurarHoja_(ss, mod) {
  var h = ss.getSheetByName(mod.clave) || ss.insertSheet(mod.clave);
  var n = h.getLastColumn();
  var actuales = n ? h.getRange(1, 1, 1, n).getValues()[0].map(String) : [];
  var esperadas = columnas_(mod);
  var faltan = esperadas.filter(function (c) { return actuales.indexOf(c) < 0; });
  if (faltan.length) {
    var desde = actuales.length + 1;
    var total = actuales.length + faltan.length;
    if (h.getMaxColumns() < total) h.insertColumnsAfter(h.getMaxColumns(), total - h.getMaxColumns());
    for (var i = 0; i < faltan.length; i++) {
      // el formato "texto" evita que Sheets convierta fechas, ceros a la izquierda o fórmulas (=...)
      if (formatoTexto_(mod, faltan[i])) h.getRange(1, desde + i, h.getMaxRows(), 1).setNumberFormat('@');
    }
    h.getRange(1, desde, 1, faltan.length).setValues([faltan]);
    h.setFrozenRows(1);
    actuales = actuales.concat(faltan);
  }
  return { hoja: h, cols: actuales };
}

function desdeCelda_(mod, col, v) {
  if (col === '_cv') { try { return v ? JSON.parse(v) : {}; } catch (e) { return {}; } }
  if (col === '_upd_srv' || col === '_del') return Number(v) || 0;
  var campo = null;
  for (var i = 0; i < mod.campos.length; i++) if (mod.campos[i].k === col) campo = mod.campos[i];
  if (!campo) return v === null || v === undefined ? '' : String(v);
  switch (campo.t) {
    case 'numero': case 'dinero': return v === '' || v === null ? null : Number(v);
    case 'bool': return v === true || v === 'TRUE' || v === 1;
    case 'fecha':
      if (Object.prototype.toString.call(v) === '[object Date]') return new Date(v.getTime() - v.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
      return v === null || v === undefined ? '' : String(v);
    default: return v === null || v === undefined ? '' : String(v);
  }
}

function aCelda_(col, v) {
  if (col === '_cv') return JSON.stringify(v || {});
  return v === null || v === undefined ? '' : v;
}

// Carga (una vez por ejecución) todas las filas de un módulo en memoria.
function cargarMod_(ctx, mod, anio) {
  var bucket = mod.ambito === 'g' ? 'g' : String(Number(anio));
  var key = bucket + '|' + mod.clave;
  if (ctx.datos[key]) return ctx.datos[key];
  var ss = ssDe_(ctx, mod, anio);
  var info = asegurarHoja_(ss, mod);
  var ultima = info.hoja.getLastRow();
  var filas = [], idx = {};
  if (ultima > 1) {
    var vals = info.hoja.getRange(2, 1, ultima - 1, info.cols.length).getValues();
    for (var r = 0; r < vals.length; r++) {
      var f = {};
      for (var c = 0; c < info.cols.length; c++) f[info.cols[c]] = desdeCelda_(mod, info.cols[c], vals[r][c]);
      if (!f._id) continue;
      f._fila = r + 2;
      idx[f._id] = filas.length;
      filas.push(f);
    }
  }
  var d = { key: key, bucket: bucket, mod: mod, hoja: info.hoja, cols: info.cols, filas: filas, idx: idx, siguiente: ultima + 1, nuevas: [], sucias: {} };
  ctx.datos[key] = d;
  return d;
}

// Marca de tiempo del servidor, estrictamente creciente entre escrituras.
function ts_(ctx) {
  if (!ctx.ts) ctx.ts = Math.max(Date.now(), Number(prop_('rev:max') || 0) + 1);
  return ctx.ts;
}

function agregarFila_(d, fila) {
  fila._fila = d.siguiente++;
  d.idx[fila._id] = d.filas.length;
  d.filas.push(fila);
  d.nuevas.push(fila);
}
function marcarSucia_(d, fila) {
  d.sucias[fila._id] = true;
}
function reemplazarFila_(d, fila) {
  var i = d.idx[fila._id];
  fila._fila = d.filas[i]._fila;
  d.filas[i] = fila;
  marcarSucia_(d, fila);
}

function filaAArreglo_(d, f) {
  var a = [];
  for (var c = 0; c < d.cols.length; c++) a.push(aCelda_(d.cols[c], f[d.cols[c]]));
  return a;
}

// Escribe los cambios en memoria a la hoja y avanza los relojes de sincronización.
// Debe llamarse dentro de conBloqueo_.
function volcar_(ctx) {
  var revs = {};
  for (var key in ctx.datos) {
    var d = ctx.datos[key];
    var tocado = false;
    for (var id in d.sucias) {
      var f = d.filas[d.idx[id]];
      d.hoja.getRange(f._fila, 1, 1, d.cols.length).setValues([filaAArreglo_(d, f)]);
      tocado = true;
    }
    if (d.nuevas.length) {
      var primera = d.nuevas[0]._fila;
      var necesarias = primera + d.nuevas.length - 1;
      if (d.hoja.getMaxRows() < necesarias) d.hoja.insertRowsAfter(d.hoja.getMaxRows(), necesarias - d.hoja.getMaxRows());
      d.hoja.getRange(primera, 1, d.nuevas.length, d.cols.length).setValues(d.nuevas.map(function (f) { return filaAArreglo_(d, f); }));
      tocado = true;
    }
    d.sucias = {}; d.nuevas = [];
    if (tocado && !d.mod.soloServidor) revs['rev:' + d.bucket + ':' + d.mod.clave] = String(ts_(ctx));
  }
  var ks = Object.keys(revs);
  if (ks.length) { revs['rev:max'] = String(ts_(ctx)); setProps_(revs); }
}

function filaPublica_(f) {
  var o = {};
  for (var k in f) if (k !== '_cv' && k !== '_fila') o[k] = f[k];
  return o;
}

// ---------- configuración de la escuela (clave/valor) ----------
function leerConfig_(ctx) {
  var h = ssGlobal_(ctx).getSheetByName('CONFIG');
  var out = {};
  for (var i = 0; i < CONFIG_CLAVES.length; i++) out[CONFIG_CLAVES[i].k] = CONFIG_CLAVES[i].def;
  if (h && h.getLastRow() > 0) {
    var v = h.getRange(1, 1, h.getLastRow(), 2).getValues();
    for (var r = 0; r < v.length; r++) if (v[r][0] in out) out[v[r][0]] = String(v[r][1]);
  }
  return out;
}
