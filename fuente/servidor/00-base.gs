// ============================================================================
// SISTEMA ESCOLAR · Servidor (Google Apps Script)
// Este archivo se genera con `npm run build` a partir de fuente/. No lo edite a mano.
// ============================================================================

var API_VERSION = 1;
var SERVIDOR_VERSION = '__VERSION__';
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
