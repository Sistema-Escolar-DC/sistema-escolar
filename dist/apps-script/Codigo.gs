// ===== compartido/comun.js =====
// Código compartido entre el navegador y Apps Script.
// Reglas: sin `import`, solo `export function|const`, sin APIs del navegador al cargar.
// El empaquetador del servidor elimina la palabra `export` y concatena los archivos.

const ROLES = ['Director', 'Contador', 'Tesorero', 'Digitador', 'Consulta'];
const SISTEMA = ['_id', '_creado', '_upd_srv', '_por', '_del', '_cv'];
const ID_RE = /^[a-z0-9]{10,32}$/;

function uid() {
  let r = '';
  const c = typeof crypto !== 'undefined' && crypto.getRandomValues ? crypto.getRandomValues(new Uint8Array(8)) : null;
  for (let i = 0; i < 8; i++) r += (c ? c[i] % 36 : Math.floor(Math.random() * 36)).toString(36);
  return Date.now().toString(36) + r;
}

// ---------- dinero: siempre centavos enteros ----------
const RE_DINERO = /^(-)?\$?(\d{1,3}(?:,\d{3})+|\d+)(?:\.(\d{1,2}))?$/;

function aCentavos(texto) {
  if (typeof texto !== 'string') return null;
  const m = RE_DINERO.exec(texto.replace(/\s+/g, ''));
  if (!m) return null;
  const c = Number(m[2].replace(/,/g, '')) * 100 + Number((m[3] || '').padEnd(2, '0'));
  if (!Number.isSafeInteger(c)) return null;
  return m[1] && c ? -c : c;
}

function centavosATexto(c) {
  if (!Number.isSafeInteger(c)) return '';
  const a = Math.abs(c);
  return (c < 0 ? '-' : '') + Math.floor(a / 100) + '.' + String(a % 100).padStart(2, '0');
}

function formatoDinero(c) {
  if (!Number.isSafeInteger(c)) return '';
  const a = Math.abs(c);
  const ent = String(Math.floor(a / 100)).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  return (c < 0 ? '-$' : '$') + ent + '.' + String(a % 100).padStart(2, '0');
}

function sumaCentavos(lista) {
  let t = 0;
  for (const v of lista) if (Number.isSafeInteger(v)) t += v;
  return t;
}

// ---------- fechas y texto ----------
function esFecha(s) {
  if (typeof s !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
  const d = new Date(s + 'T00:00:00Z');
  return !isNaN(d) && d.toISOString().slice(0, 10) === s;
}

function normalizar(s) {
  return String(s == null ? '' : s).normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim();
}

// ---------- permisos ----------
function puede(modulo, rol, accion) {
  if (!modulo || !modulo.permisos) return false;
  if (rol === 'Director') return !modulo.soloServidor;
  const p = modulo.permisos[accion];
  return p === '*' || (Array.isArray(p) && p.indexOf(rol) >= 0);
}

// ---------- validación de campos ----------
function valorVacio(c) {
  if (c.t === 'bool') return false;
  if (c.t === 'dinero' || c.t === 'numero') return null;
  return '';
}

function validarCampo(c, v) {
  const et = c.et || c.k;
  const vacio = v === undefined || v === null || v === '';
  if (c.t === 'bool') return typeof v === 'boolean' || vacio ? { valor: v === true } : { error: et + ': valor inválido' };
  if (vacio) return c.req ? { error: et + ' es obligatorio' } : { valor: valorVacio(c) };
  switch (c.t) {
    case 'dinero':
    case 'numero':
      if (!Number.isSafeInteger(v)) return { error: et + (c.t === 'dinero' ? ': monto inválido (debe ser centavos enteros)' : ': debe ser un número entero') };
      if (c.min !== undefined && v < c.min) return { error: et + ': no puede ser menor que ' + c.min };
      return { valor: v };
    case 'fecha':
      return esFecha(v) ? { valor: v } : { error: et + ': fecha inválida (use AAAA-MM-DD)' };
    case 'lista':
      return c.op && c.op.indexOf(v) >= 0 ? { valor: v } : { error: et + ': opción no válida' };
    case 'ref':
      return typeof v === 'string' && ID_RE.test(v) ? { valor: v } : { error: et + ': referencia inválida' };
    case 'correo':
    case 'texto':
    case 'textoLargo': {
      if (typeof v !== 'string') return { error: et + ': debe ser texto' };
      const t = v.trim();
      const max = c.max || (c.t === 'textoLargo' ? 2000 : 200);
      if (t.length > max) return { error: et + ': máximo ' + max + ' caracteres' };
      if (c.t === 'correo' && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(t)) return { error: et + ': correo inválido' };
      return { valor: t };
    }
  }
  return { error: et + ': tipo desconocido' };
}

// parcial=true valida solo las claves presentes; si no, todos los campos del módulo (con valores por defecto).
function validarFila(modulo, datos, parcial) {
  const errores = [];
  const valores = {};
  const conocidos = {};
  for (const c of modulo.campos) {
    conocidos[c.k] = true;
    if (parcial && !(c.k in datos)) continue;
    let v = datos[c.k];
    if ((v === undefined || v === null || v === '') && c.def !== undefined && !parcial) v = c.def;
    const r = validarCampo(c, v);
    if (r.error) errores.push({ k: c.k, mensaje: r.error });
    else valores[c.k] = r.valor;
  }
  for (const k in datos) if (!conocidos[k]) errores.push({ k, mensaje: 'Campo desconocido: ' + k });
  return { errores, valores };
}

// ===== compartido/esquema.js =====
// Esquema declarativo de datos. Una sola definición alimenta el servidor (validación,
// permisos, hojas de cálculo) y el navegador (listas, formularios, menú).
// Para agregar un módulo: añadir una entrada a MODULOS. No requiere más código.
//
// ambito: 'g' = global (catálogos, un solo archivo) | 'a' = anual (un archivo por año fiscal)
// campo:  { k, et (etiqueta), t (tipo), req, max, op (opciones), ref (módulo), def, min }
// tipos:  texto textoLargo correo numero dinero(centavos) fecha(AAAA-MM-DD) lista bool ref(id)
// ui:     { seccion, icono, columnas } solo describe cómo se muestra; el servidor lo ignora.

const TODOS = '*';
const ADM = ['Director', 'Contador'];

const MODULOS = {
  proveedores: {
    clave: 'proveedores', titulo: 'Proveedores', singular: 'Proveedor', ambito: 'g', etiqueta: 'nombre',
    campos: [
      { k: 'nombre', et: 'Nombre o razón social', t: 'texto', req: true, max: 150 },
      { k: 'nit', et: 'NIT / DUI', t: 'texto', max: 30 },
      { k: 'telefono', et: 'Teléfono', t: 'texto', max: 30 },
      { k: 'correo', et: 'Correo', t: 'correo' },
      { k: 'direccion', et: 'Dirección', t: 'textoLargo', max: 300 },
      { k: 'estado', et: 'Estado', t: 'lista', op: ['Activo', 'Inactivo'], def: 'Activo', req: true },
    ],
    permisos: { leer: TODOS, escribir: ['Director', 'Contador', 'Tesorero'], eliminar: ADM },
    ui: { seccion: 'Catálogos', icono: 'camion', columnas: ['nombre', 'nit', 'telefono', 'estado'] },
  },
  rubros: {
    clave: 'rubros', titulo: 'Rubros de ingreso y egreso', singular: 'Rubro', ambito: 'g', etiqueta: 'nombre',
    campos: [
      { k: 'nombre', et: 'Nombre del rubro', t: 'texto', req: true, max: 100 },
      { k: 'tipo', et: 'Tipo', t: 'lista', op: ['Ingreso', 'Egreso'], req: true },
      { k: 'precio', et: 'Precio sugerido (USD)', t: 'dinero', min: 0 },
      { k: 'estado', et: 'Estado', t: 'lista', op: ['Activo', 'Inactivo'], def: 'Activo', req: true },
    ],
    permisos: { leer: TODOS, escribir: ADM, eliminar: ['Director'] },
    ui: { seccion: 'Catálogos', icono: 'etiqueta', columnas: ['nombre', 'tipo', 'precio', 'estado'] },
  },
  periodos: {
    clave: 'periodos', titulo: 'Períodos contables', singular: 'Período', ambito: 'a', etiqueta: 'nombre',
    campos: [
      { k: 'nombre', et: 'Nombre (ej. Enero)', t: 'texto', req: true, max: 60 },
      { k: 'desde', et: 'Desde', t: 'fecha', req: true },
      { k: 'hasta', et: 'Hasta', t: 'fecha', req: true },
      { k: 'estado', et: 'Estado', t: 'lista', op: ['Abierto', 'Cerrado'], def: 'Abierto', req: true },
    ],
    permisos: { leer: TODOS, escribir: ADM, eliminar: ['Director'] },
    ui: { seccion: 'Catálogos', icono: 'calendario', columnas: ['nombre', 'desde', 'hasta', 'estado'] },
  },

  // Módulos que solo toca el servidor: nunca viajan por la sincronización.
  usuarios: {
    clave: 'usuarios', titulo: 'Usuarios', ambito: 'g', soloServidor: true, permisos: {},
    campos: [
      { k: 'usuario', t: 'texto', req: true, max: 30 },
      { k: 'nombre', t: 'texto', req: true, max: 120 },
      { k: 'cargo', t: 'texto', max: 80 },
      { k: 'rol', t: 'lista', op: ['Director', 'Contador', 'Tesorero', 'Digitador', 'Consulta'], req: true },
      { k: 'activo', t: 'bool' },
      { k: 'sal', t: 'texto', max: 80 },
      { k: 'hash', t: 'texto', max: 120 },
      { k: 'version_sesion', t: 'numero' },
    ],
  },
  bitacora: {
    clave: 'bitacora', titulo: 'Bitácora', ambito: 'g', soloServidor: true, permisos: {},
    campos: [
      { k: 'fecha', t: 'texto', max: 30 },
      { k: 'usuario_id', t: 'texto', max: 40 },
      { k: 'usuario', t: 'texto', max: 60 },
      { k: 'rol', t: 'texto', max: 20 },
      { k: 'accion', t: 'texto', max: 40 },
      { k: 'modulo', t: 'texto', max: 40 },
      { k: 'registro', t: 'texto', max: 40 },
      { k: 'detalle', t: 'textoLargo', max: 4000 },
      { k: 'dispositivo', t: 'texto', max: 80 },
    ],
  },
};

const CONFIG_CLAVES = [
  { k: 'escuela_nombre', et: 'Nombre de la escuela', def: 'Centro Escolar' },
  { k: 'escuela_codigo', et: 'Código de infraestructura', def: '' },
  { k: 'escuela_direccion', et: 'Dirección', def: '' },
  { k: 'escuela_telefono', et: 'Teléfono', def: '' },
  { k: 'director_nombre', et: 'Nombre del director(a)', def: '' },
];

function modulosSincronizables() {
  return Object.keys(MODULOS).filter((k) => !MODULOS[k].soloServidor);
}

// ===== compartido/fusion.js =====
// Fusión de cambios con conflicto por campo y reloj del servidor.
// `actual`: fila existente (con _cv = { campo: marca_de_tiempo_del_servidor }) o null.
// `cambio`: { campos, eliminar, base } donde `base` es el _upd_srv que el cliente tenía al editar.
// Un campo está en conflicto si alguien más lo cambió en el servidor después de `base`
// y el valor es distinto: en ese caso gana el servidor y el campo se reporta.

function fusionar(actual, cambio, ahora, usuarioId) {
  const campos = cambio.campos || {};
  const base = Number(cambio.base) || 0;
  const antes = {};
  const despues = {};
  const aplicados = [];
  const conflictos = [];

  if (!actual) {
    if (cambio.eliminar) return { estado: 'sin_cambios', fila: null, aplicados, conflictos, antes, despues };
    const fila = { _creado: ahora, _upd_srv: ahora, _por: usuarioId || '', _del: 0, _cv: {} };
    for (const k in campos) { fila[k] = campos[k]; fila._cv[k] = ahora; despues[k] = campos[k]; aplicados.push(k); }
    return { estado: 'creado', fila, aplicados, conflictos, antes, despues };
  }

  const fila = Object.assign({}, actual, { _cv: Object.assign({}, actual._cv) });
  if (cambio.eliminar) {
    if (actual._del) return { estado: 'sin_cambios', fila: actual, aplicados, conflictos, antes, despues };
    fila._del = 1; fila._upd_srv = ahora; fila._cv._del = ahora; fila._por = usuarioId || fila._por;
    return { estado: 'eliminado', fila, aplicados, conflictos, antes, despues };
  }
  if (actual._del) return { estado: 'rechazado', mensaje: 'El registro fue eliminado por otra persona.', fila: actual, aplicados, conflictos, antes, despues };

  for (const k in campos) {
    const nuevo = campos[k];
    if (actual[k] === nuevo) continue;
    if ((actual._cv[k] || 0) > base) { conflictos.push(k); continue; }
    antes[k] = actual[k]; despues[k] = nuevo;
    fila[k] = nuevo; fila._cv[k] = ahora; aplicados.push(k);
  }
  if (aplicados.length) { fila._upd_srv = ahora; fila._por = usuarioId || fila._por; }
  const estado = aplicados.length ? (conflictos.length ? 'parcial' : 'editado') : (conflictos.length ? 'conflicto' : 'sin_cambios');
  return { estado, fila, aplicados, conflictos, antes, despues };
}

// ===== servidor/00-base.gs =====
// ============================================================================
// SISTEMA ESCOLAR · Servidor (Google Apps Script)
// Este archivo se genera con `npm run build` a partir de fuente/. No lo edite a mano.
// ============================================================================

var API_VERSION = 1;
var SERVIDOR_VERSION = '0.1.0+1617d6e3';
var DIAS_TOKEN = 14;               // duración de la sesión
var MAX_CAMBIOS = 200;             // cambios por sincronización
var LIMITE_FILAS = 1500;           // filas por respuesta (el cliente pide más si hace falta)
var COPIAS_RESPALDO = 30;          // respaldos que se conservan en Drive
var INTENTOS_MAX = 5;              // intentos fallidos antes de bloquear
var BLOQUEO_SEG = 900;             // 15 minutos
var ZONA_MS = -6 * 3600000;        // El Salvador: UTC-6, sin horario de verano

var PROPS_ = null;

function Err_(codigo, mensaje) {
  var e = new Error(mensaje);
  e.codigoSE = codigo;
  return e;
}

function props_() {
  if (!PROPS_) PROPS_ = PropertiesService.getScriptProperties().getProperties();
  return PROPS_;
}
function prop_(k) { return props_()[k] || ''; }
function setProps_(obj) {
  PropertiesService.getScriptProperties().setProperties(obj);
  var p = props_();
  for (var k in obj) p[k] = String(obj[k]);
}
function secreto_(k) {
  var v = prop_(k);
  if (!v) throw Err_('CONFIG', 'El sistema aún no está instalado. Ejecute la función instalar() en Apps Script.');
  return v;
}

function nuevoCtx_() {
  return { abiertos: {}, datos: {}, bit: [], ts: 0, usuario: null, rol: '', disp: '' };
}

function ahoraLocal_(ms) {
  return new Date((ms || Date.now()) + ZONA_MS).toISOString().replace('T', ' ').slice(0, 19);
}
function anioActual_() {
  return new Date(Date.now() + ZONA_MS).getUTCFullYear();
}

// ---------- criptografía ----------
function hmac_(valor, clave) {
  return Utilities.base64EncodeWebSafe(Utilities.computeHmacSha256Signature(valor, clave));
}
function aleatorio_(n) {
  var s = '';
  while (s.length < n) s += Utilities.getUuid().replace(/-/g, '');
  return s.slice(0, n);
}
function iguales_(a, b) {
  a = String(a); b = String(b);
  if (a.length !== b.length) return false;
  var r = 0;
  for (var i = 0; i < a.length; i++) r |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return r === 0;
}
// Contraseña con sal propia y una "pimienta" que vive solo en las propiedades del script.
function hashClave_(clave, sal) {
  var pimienta = secreto_('PIMIENTA');
  var h = String(clave);
  for (var i = 0; i < 50; i++) h = hmac_(h + sal, pimienta);
  return h;
}

// Token: id.vence.versión.firma (solo ASCII). Se invalida al cambiar clave, rol o estado del usuario.
function emitirToken_(u) {
  var p = u._id + '.' + (Date.now() + DIAS_TOKEN * 86400000) + '.' + (Number(u.version_sesion) || 1);
  return p + '.' + hmac_(p, secreto_('CLAVE_TOKEN'));
}
function leerToken_(t) {
  if (typeof t !== 'string') return null;
  var a = t.split('.');
  if (a.length !== 4) return null;
  var p = a[0] + '.' + a[1] + '.' + a[2];
  if (!iguales_(a[3], hmac_(p, secreto_('CLAVE_TOKEN')))) return null;
  if (Number(a[1]) < Date.now()) return null;
  return { id: a[0], ver: Number(a[2]) };
}

function conBloqueo_(fn) {
  var lock = LockService.getScriptLock();
  try { lock.waitLock(25000); } catch (e) { throw Err_('OCUPADO', 'El sistema está ocupado. Intente de nuevo en unos segundos.'); }
  try { return fn(); } finally { lock.releaseLock(); }
}

// ===== servidor/10-datos.gs =====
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

// ===== servidor/20-auth.gs =====
// ---------- Usuarios, sesiones y roles ----------

function usuariosDe_(ctx) { return cargarMod_(ctx, MODULOS.usuarios, 0); }

function buscarUsuario_(ctx, nombre) {
  var d = usuariosDe_(ctx);
  nombre = String(nombre || '').trim().toLowerCase();
  for (var i = 0; i < d.filas.length; i++) {
    if (!d.filas[i]._del && d.filas[i].usuario === nombre) return d.filas[i];
  }
  return null;
}

function usuarioDeToken_(ctx, token) {
  var t = leerToken_(token);
  var msg = 'Su sesión venció. Inicie sesión de nuevo.';
  if (!t) throw Err_('SESION', msg);
  var d = usuariosDe_(ctx);
  var i = d.idx[t.id];
  if (i === undefined) throw Err_('SESION', msg);
  var u = d.filas[i];
  if (u._del || !u.activo || Number(u.version_sesion) !== t.ver) throw Err_('SESION', msg);
  return u;
}

function listarAnios_() {
  var p = props_(), a = [];
  for (var k in p) if (k.indexOf('ID_ANIO_') === 0) a.push(Number(k.slice(8)));
  return a.sort(function (x, y) { return x - y; });
}

function permisosDe_(rol) {
  var out = {};
  var claves = modulosSincronizables();
  for (var i = 0; i < claves.length; i++) {
    var m = MODULOS[claves[i]];
    out[m.clave] = { leer: puede(m, rol, 'leer'), escribir: puede(m, rol, 'escribir'), eliminar: puede(m, rol, 'eliminar') };
  }
  return out;
}

function perfilSesion_(ctx, u) {
  var anios = listarAnios_();
  var actual = anioActual_();
  return {
    token: emitirToken_(u),
    usuario: { id: u._id, usuario: u.usuario, nombre: u.nombre, cargo: u.cargo, rol: u.rol },
    permisos: permisosDe_(u.rol),
    anios: anios,
    anio: anios.indexOf(actual) >= 0 ? actual : anios[anios.length - 1],
    config: leerConfig_(ctx),
    servidor: SERVIDOR_VERSION,
  };
}

function validarClave_(clave, usuario) {
  if (typeof clave !== 'string' || clave.length < 8) throw Err_('DATOS', 'La contraseña debe tener al menos 8 caracteres.');
  if (clave.length > 100) throw Err_('DATOS', 'La contraseña es demasiado larga.');
  if (clave.toLowerCase() === String(usuario).toLowerCase()) throw Err_('DATOS', 'La contraseña no puede ser igual al usuario.');
}

function nuevoUsuario_(ctx, datos, clave) {
  var d = usuariosDe_(ctx);
  var sal = aleatorio_(24);
  var ahora = ts_(ctx);
  var f = {
    _id: uid(), _creado: ahoraLocal_(ahora), _upd_srv: ahora, _por: ctx.usuario ? ctx.usuario._id : '', _del: 0, _cv: {},
    usuario: datos.usuario, nombre: datos.nombre, cargo: datos.cargo || '', rol: datos.rol, activo: datos.activo !== false,
    sal: sal, hash: hashClave_(clave, sal), version_sesion: 1,
  };
  agregarFila_(d, f);
  return f;
}

function anotarFallo_(usuario) {
  var cache = CacheService.getScriptCache();
  var k = 'fallos:' + usuario;
  cache.put(k, String((Number(cache.get(k)) || 0) + 1), BLOQUEO_SEG);
}
function bloqueado_(usuario) {
  return (Number(CacheService.getScriptCache().get('fallos:' + usuario)) || 0) >= INTENTOS_MAX;
}

// ---------- acciones ----------
function accionLogin_(ctx, p) {
  var nombre = String(p.usuario || '').trim().toLowerCase();
  var clave = String(p.clave || '');
  if (!nombre || !clave) throw Err_('DATOS', 'Escriba usuario y contraseña.');
  if (bloqueado_(nombre)) {
    bit_(ctx, 'login_bloqueado', '', '', { usuario: nombre }, { usuario: nombre });
    throw Err_('BLOQUEO', 'Demasiados intentos fallidos. Espere 15 minutos o pida ayuda al Director.');
  }
  var u = buscarUsuario_(ctx, nombre);
  var ok = u && u.activo && iguales_(hashClave_(clave, u.sal), u.hash);
  if (!u) hashClave_(clave, 'sal-falsa-para-igualar-tiempos');
  if (!ok) {
    anotarFallo_(nombre);
    bit_(ctx, 'login_fallido', '', '', { usuario: nombre }, { usuario: nombre });
    throw Err_('CREDENCIALES', 'Usuario o contraseña incorrectos.');
  }
  CacheService.getScriptCache().remove('fallos:' + nombre);
  ctx.usuario = u; ctx.rol = u.rol;
  bit_(ctx, 'login', '', '', null);
  return perfilSesion_(ctx, u);
}

function accionSetup_(ctx, p) {
  var codigo = secreto_('CODIGO_INSTALACION');
  if (bloqueado_('__setup')) throw Err_('BLOQUEO', 'Demasiados intentos. Espere 15 minutos.');
  if (!iguales_(String(p.codigo || '').trim().toUpperCase(), codigo)) {
    anotarFallo_('__setup');
    bit_(ctx, 'setup_fallido', '', '', null, { usuario: 'instalación' });
    throw Err_('CREDENCIALES', 'El código de instalación no es correcto.');
  }
  var u = conBloqueo_(function () {
    PROPS_ = null;
    if (!prop_('CODIGO_INSTALACION')) throw Err_('DATOS', 'El sistema ya fue configurado.');
    var d = usuariosDe_(ctx);
    if (d.filas.length) throw Err_('DATOS', 'El sistema ya tiene usuarios.');
    var nombre = String(p.usuario || '').trim().toLowerCase();
    if (!/^[a-z0-9._-]{3,30}$/.test(nombre)) throw Err_('DATOS', 'El usuario debe tener de 3 a 30 letras minúsculas, números, punto o guion.');
    var nom = String(p.nombre || '').trim();
    if (!nom) throw Err_('DATOS', 'Escriba el nombre completo.');
    validarClave_(p.clave, nombre);
    var f = nuevoUsuario_(ctx, { usuario: nombre, nombre: nom, cargo: String(p.cargo || '').trim().slice(0, 80), rol: 'Director' }, p.clave);
    volcar_(ctx);
    PropertiesService.getScriptProperties().deleteProperty('CODIGO_INSTALACION');
    delete props_()['CODIGO_INSTALACION'];
    return f;
  });
  ctx.usuario = u; ctx.rol = u.rol;
  bit_(ctx, 'setup', 'usuarios', u._id, { usuario: u.usuario, rol: 'Director' });
  return perfilSesion_(ctx, u);
}

function accionSesion_(ctx) { return perfilSesion_(ctx, ctx.usuario); }

function accionCambiarClave_(ctx, p) {
  var u = ctx.usuario;
  if (!iguales_(hashClave_(String(p.actual || ''), u.sal), u.hash)) throw Err_('CREDENCIALES', 'La contraseña actual no es correcta.');
  validarClave_(p.nueva, u.usuario);
  var nuevo = conBloqueo_(function () {
    var d = usuariosDe_(ctx);
    var f = Object.assign({}, d.filas[d.idx[u._id]]);
    f.sal = aleatorio_(24); f.hash = hashClave_(p.nueva, f.sal);
    f.version_sesion = (Number(f.version_sesion) || 1) + 1; f._upd_srv = ts_(ctx);
    reemplazarFila_(d, f);
    volcar_(ctx);
    return f;
  });
  bit_(ctx, 'clave_cambiada', 'usuarios', u._id, null);
  return perfilSesion_(ctx, nuevo);
}

function accionUsuariosListar_(ctx) {
  var d = usuariosDe_(ctx);
  return {
    usuarios: d.filas.filter(function (f) { return !f._del; }).map(function (f) {
      return { id: f._id, usuario: f.usuario, nombre: f.nombre, cargo: f.cargo, rol: f.rol, activo: f.activo };
    }),
  };
}

function accionUsuariosGuardar_(ctx, p) {
  var nombre = String(p.usuario || '').trim().toLowerCase();
  if (!/^[a-z0-9._-]{3,30}$/.test(nombre)) throw Err_('DATOS', 'El usuario debe tener de 3 a 30 letras minúsculas, números, punto o guion.');
  var nom = String(p.nombre || '').trim();
  if (!nom) throw Err_('DATOS', 'Escriba el nombre completo.');
  if (ROLES.indexOf(p.rol) < 0) throw Err_('DATOS', 'Rol no válido.');
  var activo = p.activo !== false;
  var cargo = String(p.cargo || '').trim().slice(0, 80);
  var clave = p.clave ? String(p.clave) : '';
  if (clave) validarClave_(clave, nombre);

  var res = conBloqueo_(function () {
    var d = usuariosDe_(ctx);
    var otro = buscarUsuario_(ctx, nombre);
    if (otro && otro._id !== p.id) throw Err_('DATOS', 'Ya existe un usuario con ese nombre de acceso.');
    if (!p.id) {
      if (!clave) throw Err_('DATOS', 'Escriba una contraseña inicial.');
      var f = nuevoUsuario_(ctx, { usuario: nombre, nombre: nom, cargo: cargo, rol: p.rol, activo: activo }, clave);
      volcar_(ctx);
      return { id: f._id, nuevo: true };
    }
    var i = d.idx[p.id];
    if (i === undefined || d.filas[i]._del) throw Err_('DATOS', 'El usuario no existe.');
    var actual = d.filas[i];
    if (actual._id === ctx.usuario._id && (!activo || p.rol !== 'Director')) throw Err_('DATOS', 'No puede quitarse a sí mismo el rol de Director ni desactivarse.');
    var f2 = Object.assign({}, actual);
    var cambioAcceso = actual.rol !== p.rol || actual.activo !== activo || !!clave;
    f2.usuario = nombre; f2.nombre = nom; f2.cargo = cargo; f2.rol = p.rol; f2.activo = activo;
    if (clave) { f2.sal = aleatorio_(24); f2.hash = hashClave_(clave, f2.sal); }
    if (cambioAcceso) f2.version_sesion = (Number(actual.version_sesion) || 1) + 1;   // cierra sus sesiones abiertas
    f2._upd_srv = ts_(ctx);
    reemplazarFila_(d, f2);
    volcar_(ctx);
    return { id: f2._id, nuevo: false, antes: { rol: actual.rol, activo: actual.activo } };
  });
  bit_(ctx, res.nuevo ? 'usuario_crear' : 'usuario_editar', 'usuarios', res.id,
    { usuario: nombre, rol: p.rol, activo: activo, claveNueva: !!clave, antes: res.antes || null });
  return accionUsuariosListar_(ctx);
}

// ===== servidor/30-sync.gs =====
// ---------- Sincronización ----------
// El cliente envía su cola de cambios y el último reloj que conoce de cada archivo
// (global y año). Se aplican con conflicto por campo y reloj del servidor, y se devuelven
// las filas que cambiaron desde entonces.

function verificarRefs_(ctx, mod, valores, anio) {
  for (var i = 0; i < mod.campos.length; i++) {
    var c = mod.campos[i];
    var v = valores[c.k];
    if (c.t !== 'ref' || !v) continue;
    var rm = MODULOS[c.ref];
    if (!rm) throw Err_('CONFIG', 'Esquema inválido: ' + c.ref);
    var d = cargarMod_(ctx, rm, anio);
    var j = d.idx[v];
    if (j === undefined || d.filas[j]._del) throw Err_('DATOS', (c.et || c.k) + ': el registro relacionado no existe.');
  }
}

function procesarCambio_(ctx, c) {
  var opid = c && typeof c.opid === 'string' ? c.opid : '';
  try {
    if (!c || typeof c !== 'object') throw Err_('DATOS', 'Cambio inválido.');
    var mod = MODULOS[c.mod];
    if (!mod || mod.soloServidor) throw Err_('DATOS', 'Módulo desconocido: ' + c.mod);
    if (typeof c.id !== 'string' || !ID_RE.test(c.id)) throw Err_('DATOS', 'Identificador inválido.');
    var accion = c.eliminar ? 'eliminar' : 'escribir';
    if (!puede(mod, ctx.rol, accion)) throw Err_('PERMISO', 'Su rol (' + ctx.rol + ') no puede ' + (c.eliminar ? 'eliminar' : 'modificar') + ' ' + mod.titulo.toLowerCase() + '.');
    var d = cargarMod_(ctx, mod, c.anio);
    var i = d.idx[c.id];
    var actual = i === undefined ? null : d.filas[i];
    var campos = c.campos && typeof c.campos === 'object' && !c.eliminar ? c.campos : {};

    var v;
    if (!c.eliminar) {
      v = validarFila(mod, campos, actual !== null);
      if (v.errores.length) throw Err_('DATOS', v.errores.map(function (e) { return e.mensaje; }).join('; '));
      verificarRefs_(ctx, mod, v.valores, c.anio);
    }
    var r = fusionar(actual, { campos: v ? v.valores : {}, eliminar: !!c.eliminar, base: c.base }, ts_(ctx), ctx.usuario._id);
    if (r.estado === 'rechazado') throw Err_('DATOS', r.mensaje);

    if (r.aplicados.length && actual) {   // la fila resultante debe seguir siendo válida (campos obligatorios)
      var datos = {};
      for (var k = 0; k < mod.campos.length; k++) datos[mod.campos[k].k] = r.fila[mod.campos[k].k];
      var full = validarFila(mod, datos, false);
      if (full.errores.length) throw Err_('DATOS', full.errores.map(function (e) { return e.mensaje; }).join('; '));
    }

    if (r.estado === 'creado') {
      r.fila._id = c.id; r.fila._creado = ahoraLocal_(ts_(ctx));
      agregarFila_(d, r.fila);
      bit_(ctx, 'crear', mod.clave, c.id, r.despues);
    } else if (r.estado === 'eliminado') {
      reemplazarFila_(d, r.fila);
      bit_(ctx, 'eliminar', mod.clave, c.id, null);
    } else if (r.aplicados.length) {
      reemplazarFila_(d, r.fila);
      var det = {};
      r.aplicados.forEach(function (k2) { det[k2] = [r.antes[k2], r.despues[k2]]; });
      bit_(ctx, 'editar', mod.clave, c.id, det);
    }
    if (r.conflictos.length) {
      var perdido = {};
      r.conflictos.forEach(function (k3) { perdido[k3] = { cliente: campos[k3], servidor: actual[k3] }; });
      bit_(ctx, 'conflicto', mod.clave, c.id, perdido);
      return { opid: opid, estado: 'conflicto', conflictos: r.conflictos, aplicados: r.aplicados };
    }
    return { opid: opid, estado: 'ok' };
  } catch (e) {
    if (!e.codigoSE) { console.error(e && e.stack || e); e = Err_('ERROR', 'Error interno al guardar.'); }
    if (e.codigoSE === 'PERMISO') bit_(ctx, 'permiso_denegado', c && c.mod || '', c && c.id || '', { mensaje: e.message });
    return { opid: opid, estado: 'rechazado', mensaje: e.message, codigo: e.codigoSE };
  }
}

function accionSync_(ctx, p) {
  var cambios = Array.isArray(p.cambios) ? p.cambios : [];
  if (cambios.length > MAX_CAMBIOS) throw Err_('DATOS', 'Demasiados cambios en una sincronización (máximo ' + MAX_CAMBIOS + ').');
  var anio = Number(p.anio) || 0;
  var resultados = [];
  if (cambios.length) {
    conBloqueo_(function () {
      PROPS_ = null;
      for (var i = 0; i < cambios.length; i++) resultados.push(procesarCambio_(ctx, cambios[i]));
      volcar_(ctx);
    });
  }
  var desde = p.desde && typeof p.desde === 'object' ? p.desde : {};
  var buckets = [{ id: 'g', desde: Number(desde.g) || 0 }];
  if (anio && prop_('ID_ANIO_' + anio)) buckets.push({ id: String(anio), desde: Number(desde.a) || 0 });
  var limite = Math.min(Number(p.limite) || LIMITE_FILAS, LIMITE_FILAS);
  var props = props_();
  var filas = {}, reloj = {}, hayMas = false;
  var claves = modulosSincronizables();

  buckets.forEach(function (b) {
    var candidatas = [], revBucket = 0;
    claves.forEach(function (clave) {
      var mod = MODULOS[clave];
      if ((mod.ambito === 'g') !== (b.id === 'g')) return;
      var rev = Number(props['rev:' + b.id + ':' + clave] || 0);
      if (rev > revBucket) revBucket = rev;
      if (!puede(mod, ctx.rol, 'leer')) return;
      if (b.desde > 0 && rev <= b.desde) return;
      var d = cargarMod_(ctx, mod, anio);
      d.filas.forEach(function (f) { if (f._upd_srv > b.desde) candidatas.push({ mod: clave, f: f }); });
    });
    candidatas.sort(function (x, y) { return x.f._upd_srv - y.f._upd_srv; });
    var corte = candidatas.length;
    if (corte > limite) {
      corte = limite;
      while (corte < candidatas.length && candidatas[corte].f._upd_srv === candidatas[corte - 1].f._upd_srv) corte++;
      hayMas = true;
      reloj[b.id === 'g' ? 'g' : 'a'] = candidatas[corte - 1].f._upd_srv;
    } else {
      reloj[b.id === 'g' ? 'g' : 'a'] = Math.max(revBucket, b.desde);
    }
    candidatas.slice(0, corte).forEach(function (x) {
      (filas[x.mod] = filas[x.mod] || []).push(filaPublica_(x.f));
    });
  });
  return { resultados: resultados, filas: filas, reloj: reloj, hayMas: hayMas, anio: anio, servidor: SERVIDOR_VERSION };
}

function accionAniosCrear_(ctx, p) {
  var anio = Number(p.anio);
  var hoy = anioActual_();
  if (!Number.isInteger(anio) || anio < 2020 || anio > hoy + 1) throw Err_('DATOS', 'Año no válido (entre 2020 y ' + (hoy + 1) + ').');
  conBloqueo_(function () {
    PROPS_ = null;
    if (prop_('ID_ANIO_' + anio)) throw Err_('DATOS', 'El año ' + anio + ' ya existe.');
    crearArchivoAnio_(ctx, anio);
  });
  bit_(ctx, 'anio_crear', '', String(anio), { anio: anio });
  return { anios: listarAnios_() };
}

function accionConfigGuardar_(ctx, p) {
  var datos = p.config && typeof p.config === 'object' ? p.config : {};
  var h = ssGlobal_(ctx).getSheetByName('CONFIG');
  var actual = leerConfig_(ctx);
  var filas = [];
  CONFIG_CLAVES.forEach(function (c) {
    var v = c.k in datos ? String(datos[c.k]).trim().slice(0, 200) : actual[c.k];
    filas.push([c.k, v]);
  });
  conBloqueo_(function () { h.getRange(1, 1, filas.length, 2).setValues(filas); });
  bit_(ctx, 'config_guardar', '', '', datos);
  return { config: leerConfig_(ctx) };
}

// ===== servidor/40-bitacora.gs =====
// ---------- Bitácora (solo se agrega, nunca se edita ni se borra desde la aplicación) ----------

function bit_(ctx, accion, modulo, registro, detalle, quien) {
  var u = quien || ctx.usuario || {};
  var txt = detalle === null || detalle === undefined ? '' : (typeof detalle === 'string' ? detalle : JSON.stringify(detalle));
  if (txt.length > 3900) txt = txt.slice(0, 3900) + '…';
  ctx.bit.push({
    fecha: ahoraLocal_(), usuario_id: u._id || '', usuario: u.usuario || '', rol: u.rol || '',
    accion: accion, modulo: modulo || '', registro: registro || '', detalle: txt, dispositivo: ctx.disp || '',
  });
}

function volcarBitacora_(ctx) {
  if (!ctx.bit.length) return;
  var filas = ctx.bit; ctx.bit = [];
  conBloqueo_(function () {
    var ss = ssGlobal_(ctx);
    var info = asegurarHoja_(ss, MODULOS.bitacora);
    var ahora = Date.now();
    var arr = filas.map(function (f) {
      var fila = Object.assign({ _id: uid(), _creado: f.fecha, _upd_srv: ahora, _por: f.usuario_id, _del: 0, _cv: {} }, f);
      return info.cols.map(function (c) { return aCelda_(c, fila[c]); });
    });
    var primera = info.hoja.getLastRow() + 1;
    var necesarias = primera + arr.length - 1;
    if (info.hoja.getMaxRows() < necesarias) info.hoja.insertRowsAfter(info.hoja.getMaxRows(), necesarias - info.hoja.getMaxRows());
    info.hoja.getRange(primera, 1, arr.length, info.cols.length).setValues(arr);
  });
}

// Página 0 = los eventos más recientes.
function accionBitacoraListar_(ctx, p) {
  var tam = Math.min(Number(p.tam) || 100, 500);
  var pagina = Math.max(Number(p.pagina) || 0, 0);
  var info = asegurarHoja_(ssGlobal_(ctx), MODULOS.bitacora);
  var ultima = info.hoja.getLastRow();
  var total = Math.max(ultima - 1, 0);
  var fin = ultima - pagina * tam;
  var ini = Math.max(fin - tam + 1, 2);
  var eventos = [];
  if (fin >= 2) {
    var vals = info.hoja.getRange(ini, 1, fin - ini + 1, info.cols.length).getValues();
    for (var r = vals.length - 1; r >= 0; r--) {
      var f = {};
      for (var c = 0; c < info.cols.length; c++) f[info.cols[c]] = desdeCelda_(MODULOS.bitacora, info.cols[c], vals[r][c]);
      eventos.push({ fecha: f.fecha, usuario: f.usuario, rol: f.rol, accion: f.accion, modulo: f.modulo, registro: f.registro, detalle: f.detalle, dispositivo: f.dispositivo });
    }
  }
  return { eventos: eventos, total: total, pagina: pagina, hayMas: ini > 2 };
}

// ===== servidor/50-respaldo.gs =====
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

// ===== servidor/90-api.gs =====
// ---------- Entrada web ----------
// POST con cuerpo de texto JSON (sin preflight CORS). El token viaja en el cuerpo, nunca en la URL.

var ACCIONES_ = {
  ping: { publica: true, fn: function (ctx) { return accionPing_(ctx); } },
  setup: { publica: true, fn: function (ctx, p) { return accionSetup_(ctx, p); } },
  login: { publica: true, fn: function (ctx, p) { return accionLogin_(ctx, p); } },
  sesion: { fn: function (ctx) { return accionSesion_(ctx); } },
  sync: { fn: function (ctx, p) { return accionSync_(ctx, p); } },
  'cuenta.cambiarClave': { fn: function (ctx, p) { return accionCambiarClave_(ctx, p); } },
  'usuarios.listar': { roles: ['Director'], fn: function (ctx) { return accionUsuariosListar_(ctx); } },
  'usuarios.guardar': { roles: ['Director'], fn: function (ctx, p) { return accionUsuariosGuardar_(ctx, p); } },
  'config.guardar': { roles: ['Director'], fn: function (ctx, p) { return accionConfigGuardar_(ctx, p); } },
  'anios.crear': { roles: ['Director'], fn: function (ctx, p) { return accionAniosCrear_(ctx, p); } },
  'bitacora.listar': { roles: ['Director', 'Contador'], fn: function (ctx, p) { return accionBitacoraListar_(ctx, p); } },
  'respaldo.listar': { roles: ['Director'], fn: function (ctx) { return accionRespaldoListar_(ctx); } },
  'respaldo.crear': { roles: ['Director'], fn: function (ctx) { return accionRespaldoCrear_(ctx); } },
};

function accionPing_(ctx) {
  var instalado = !!prop_('ID_GLOBAL');
  var configurado = false;
  if (instalado) configurado = !prop_('CODIGO_INSTALACION');
  return { sistema: 'sistema-escolar', api: API_VERSION, servidor: SERVIDOR_VERSION, instalado: instalado, configurado: configurado };
}

function json_(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);
}

function ejecutar_(texto) {
  PROPS_ = null;
  var ctx = nuevoCtx_();
  var salida;
  try {
    if (texto && texto.length > 1500000) throw Err_('DATOS', 'La solicitud es demasiado grande.');
    var p = JSON.parse(texto || '{}');
    var def = ACCIONES_[p.accion];
    if (!def) throw Err_('DATOS', 'Acción desconocida.');
    ctx.disp = String(p.disp || '').slice(0, 80);
    if (!def.publica) {
      ctx.usuario = usuarioDeToken_(ctx, p.token);
      ctx.rol = ctx.usuario.rol;
      if (def.roles && def.roles.indexOf(ctx.rol) < 0) {
        bit_(ctx, 'permiso_denegado', '', '', { accion: p.accion });
        throw Err_('PERMISO', 'Su rol (' + ctx.rol + ') no tiene permiso para esta acción.');
      }
    }
    salida = def.fn(ctx, p);
    salida.ok = true;
  } catch (e) {
    if (!e.codigoSE) { console.error(e && e.stack || e); e = Err_('ERROR', 'Error interno del servidor.'); }
    salida = { ok: false, codigo: e.codigoSE, mensaje: e.message };
  }
  try { volcarBitacora_(ctx); } catch (e2) { console.error('bitácora: ' + (e2 && e2.stack || e2)); }
  return salida;
}

function doPost(e) {
  return json_(ejecutar_(e && e.postData ? e.postData.contents : ''));
}

function doGet() {
  PROPS_ = null;
  var s;
  try { s = accionPing_(nuevoCtx_()); s.ok = true; } catch (e) { s = { ok: false, mensaje: 'Error interno del servidor.' }; }
  return json_(s);
}

// ===== servidor/95-instalar.gs =====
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
  var cfg = r.ss.insertSheet('CONFIG');
  cfg.getRange(1, 1, CONFIG_CLAVES.length, 2).setNumberFormat('@');
  cfg.getRange(1, 1, CONFIG_CLAVES.length, 2).setValues(CONFIG_CLAVES.map(function (c) { return [c.k, c.def]; }));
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

function instalarRespaldoDiario() {
  ScriptApp.getProjectTriggers().forEach(function (t) {
    if (t.getHandlerFunction() === 'respaldoDiario') ScriptApp.deleteTrigger(t);
  });
  ScriptApp.newTrigger('respaldoDiario').timeBased().everyDays(1).atHour(2).create();
  Logger.log('Respaldo automático diario programado (entre 2 y 3 a. m.).');
}

// Recuperación si se olvida la contraseña del Director (solo quien edita el proyecto de Apps Script puede hacerlo).
// 1) En Configuración del proyecto > Propiedades de la secuencia de comandos, agregue:
//      RESET_USUARIO = el usuario    RESET_CLAVE = la nueva contraseña (mínimo 8 caracteres)
// 2) Ejecute esta función. Las dos propiedades se borran solas al terminar.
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
    var d = usuariosDe_(ctx);
    var n = Object.assign({}, f);
    n.sal = aleatorio_(24); n.hash = hashClave_(clave, n.sal); n.activo = true;
    n.version_sesion = (Number(f.version_sesion) || 1) + 1; n._upd_srv = ts_(ctx);
    reemplazarFila_(d, n);
    volcar_(ctx);
  });
  var P = PropertiesService.getScriptProperties();
  P.deleteProperty('RESET_USUARIO'); P.deleteProperty('RESET_CLAVE');
  bit_(ctx, 'clave_restablecida', 'usuarios', '', { usuario: nombre }, { usuario: 'editor de Apps Script' });
  volcarBitacora_(ctx);
  Logger.log('Contraseña restablecida para ' + nombre + '. Ya puede iniciar sesión.');
}
