// Código compartido entre el navegador y Apps Script.
// Reglas: solo `export function|const`, sin APIs del navegador al cargar. Un archivo compartido solo puede
// importar a otro compartido con una línea `import { a, b } from './otro.js';` (el empaquetador del servidor
// quita esas líneas y la palabra `export`, y concatena los archivos, así que todo queda en un mismo ámbito).

export const ROLES = ['Director', 'Contador', 'Tesorero', 'Digitador', 'Consulta'];

// Personalización por escuela. La fijan el servidor (en cada solicitud) y la web (al cargar la configuración):
//   roles    { nombre: { b: rol base, m: { módulo: 'n' | 'l' | 'e' | 'x' } } }   roles personalizados
//   apagados { módulo: true }                                                     módulos desactivados
//   formato  moneda y números; fecha: formato de fechas en pantalla
// Sin configuración se comporta como siempre ($1,234.50 y los cinco roles de fábrica).
export const PLANTILLA = {
  roles: {},
  apagados: {},
  formato: { simbolo: '$', pos: 'antes', miles: ',', decimal: '.' },
  fecha: 'DD/MM/AAAA',
};
export function fijarPlantilla(p) {
  PLANTILLA.roles = (p && p.roles) || {};
  PLANTILLA.apagados = (p && p.apagados) || {};
  PLANTILLA.formato = Object.assign({ simbolo: '$', pos: 'antes', miles: ',', decimal: '.' }, p && p.formato);
  PLANTILLA.fecha = (p && p.fecha) || 'DD/MM/AAAA';
}
export const SISTEMA = ['_id', '_creado', '_upd_srv', '_por', '_del', '_cv'];
export const ID_RE = /^[a-z0-9]{10,32}$/;

export function uid() {
  let r = '';
  const c = typeof crypto !== 'undefined' && crypto.getRandomValues ? crypto.getRandomValues(new Uint8Array(8)) : null;
  for (let i = 0; i < 8; i++) r += (c ? c[i] % 36 : Math.floor(Math.random() * 36)).toString(36);
  return Date.now().toString(36) + r;
}

// ---------- dinero: siempre centavos enteros ----------
const RE_DINERO = /^(-)?\$?(\d{1,3}(?:,\d{3})+|\d+)(?:\.(\d{1,2}))?$/;

export function aCentavos(texto) {
  if (typeof texto !== 'string') return null;
  const m = RE_DINERO.exec(texto.replace(/\s+/g, ''));
  if (!m) return null;
  const c = Number(m[2].replace(/,/g, '')) * 100 + Number((m[3] || '').padEnd(2, '0'));
  if (!Number.isSafeInteger(c)) return null;
  return m[1] && c ? -c : c;
}

export function centavosATexto(c) {
  if (!Number.isSafeInteger(c)) return '';
  const a = Math.abs(c);
  return (c < 0 ? '-' : '') + Math.floor(a / 100) + '.' + String(a % 100).padStart(2, '0');
}

export function formatoDinero(c) {
  if (!Number.isSafeInteger(c)) return '';
  const f = PLANTILLA.formato;
  const a = Math.abs(c);
  const ent = String(Math.floor(a / 100)).replace(/\B(?=(\d{3})+(?!\d))/g, f.miles);
  const num = ent + f.decimal + String(a % 100).padStart(2, '0');
  return (c < 0 ? '-' : '') + (f.pos === 'despues' ? num + ' ' + f.simbolo : f.simbolo + num);
}

export function sumaCentavos(lista) {
  let t = 0;
  for (const v of lista) if (Number.isSafeInteger(v)) t += v;
  return t;
}

// ---------- fechas y texto ----------
export function esFecha(s) {
  if (typeof s !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
  const d = new Date(s + 'T00:00:00Z');
  return !isNaN(d) && d.toISOString().slice(0, 10) === s;
}

export function normalizar(s) {
  return String(s == null ? '' : s).normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim();
}

// ---------- permisos ----------
export function puede(modulo, rol, accion) {
  if (!modulo || !modulo.permisos) return false;
  if (PLANTILLA.apagados[modulo.clave]) return false;
  const rp = PLANTILLA.roles[rol];
  if (rp) {   // rol personalizado: lo indicado para el módulo; si no, lo del rol base
    const n = rp.m[modulo.clave];
    if (n) return modulo.soloServidor ? false : n === 'x' || (n === 'e' && accion !== 'eliminar') || (n === 'l' && accion === 'leer');
    rol = rp.b;
  } else if (ROLES.indexOf(rol) < 0) return false;   // rol que ya no existe: sin acceso
  if (rol === 'Director') return !modulo.soloServidor;
  const p = modulo.permisos[accion];
  return p === '*' || (Array.isArray(p) && p.indexOf(rol) >= 0);
}

// ---------- validación de campos ----------
export function valorVacio(c) {
  if (c.t === 'bool') return false;
  if (c.t === 'dinero' || c.t === 'numero') return null;
  return '';
}

export function validarCampo(c, v) {
  const et = c.et || c.k;
  const vacio = v === undefined || v === null || v === '';
  if (c.t === 'bool') return typeof v === 'boolean' || vacio ? { valor: v === true } : { error: et + ': valor inválido' };
  if (vacio) return c.req ? { error: et + ' es obligatorio' } : { valor: valorVacio(c) };
  switch (c.t) {
    case 'dinero':
    case 'numero':
      if (!Number.isSafeInteger(v)) return { error: et + (c.t === 'dinero' ? ': monto inválido (debe ser centavos enteros)' : ': debe ser un número entero') };
      if (c.min !== undefined && v < c.min) return { error: et + ': no puede ser menor que ' + c.min };
      if (c.max !== undefined && v > c.max) return { error: et + ': no puede ser mayor que ' + c.max };
      return { valor: v };
    case 'hora':
      return typeof v === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(v) ? { valor: v } : { error: et + ': hora inválida (use HH:MM, por ejemplo 07:30)' };
    case 'color':
      return typeof v === 'string' && /^#[0-9a-fA-F]{6}$/.test(v) ? { valor: v.toLowerCase() } : { error: et + ': color inválido' };
    case 'enlace':
      return typeof v === 'string' && v.length <= 500 && /^https:\/\/[^\s<>"']+$/i.test(v.trim()) ? { valor: v.trim() } : { error: et + ': debe ser un enlace que empiece con https://' };
    case 'horario': {
      const h = normalizarHorario(v);
      return h === null ? { error: et + ': horario inválido' } : { valor: h };
    }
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
      if (c.pat && t && !new RegExp(c.pat).test(t)) return { error: et + ': ' + (c.patMsg || 'formato inválido') };
      return { valor: t };
    }
  }
  return { error: et + ': tipo desconocido' };
}

// parcial=true valida solo las claves presentes; si no, todos los campos del módulo (con valores por defecto).
export function validarFila(modulo, datos, parcial) {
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

// ---------- etiqueta de un registro (para listas desplegables y mensajes) ----------
// modulo.etiqueta puede ser un campo ('nombre') o varios (['grado', 'letra']) que se unen con espacios.
export function etiquetaDe(modulo, fila) {
  if (!fila) return '';
  const e = modulo.etiqueta;
  if (Array.isArray(e)) return e.map((k) => (fila[k] === null || fila[k] === undefined ? '' : String(fila[k]))).filter(Boolean).join(' ');
  return fila[e] === null || fila[e] === undefined ? '' : String(fila[e]);
}

// ---------- horas, minutos y horarios semanales ----------
export function horaAMin(h) {
  if (typeof h !== 'string' || !/^\d{2}:\d{2}$/.test(h)) return null;
  return Number(h.slice(0, 2)) * 60 + Number(h.slice(3));
}
export function minAHora(m) {
  const t = Math.max(0, Math.round(m));
  return String(Math.floor(t / 60)).padStart(2, '0') + ':' + String(t % 60).padStart(2, '0');
}

// Horario semanal propio: texto JSON {"1":[["07:00","12:00"]],"3":[["13:00","14:00"],["16:00","17:00"]]}
// (clave = día 1 lunes … 6 sábado; cada día tiene de 1 a 3 bloques que no se traslapan). Vacío = usa el turno completo.
// Devuelve el texto normalizado (bloques ordenados) o null si es inválido.
export function normalizarHorario(texto) {
  if (texto === '' || texto === null || texto === undefined) return '';
  let o;
  try { o = typeof texto === 'string' ? JSON.parse(texto) : texto; } catch (e) { return null; }
  if (!o || typeof o !== 'object' || Array.isArray(o)) return null;
  const out = {};
  const dias = Object.keys(o);
  if (dias.length > 6) return null;
  for (const d of dias.sort()) {
    if (!/^[1-6]$/.test(d) || !Array.isArray(o[d]) || o[d].length < 1 || o[d].length > 3) return null;
    const bl = [];
    for (const b of o[d]) {
      if (!Array.isArray(b) || b.length !== 2) return null;
      const a = horaAMin(b[0]), z = horaAMin(b[1]);
      if (a === null || z === null || a >= 24 * 60 || z > 24 * 60 || z <= a) return null;
      bl.push([b[0], b[1]]);
    }
    bl.sort((x, y) => horaAMin(x[0]) - horaAMin(y[0]));
    for (let i = 1; i < bl.length; i++) if (horaAMin(bl[i][0]) < horaAMin(bl[i - 1][1])) return null;
    out[d] = bl;
  }
  return Object.keys(out).length ? JSON.stringify(out) : '';
}

// ---------- fechas (cálculo con enteros: sin zonas horarias ni horario de verano) ----------
export function fechaADias(iso) {
  return Math.floor(Date.UTC(Number(iso.slice(0, 4)), Number(iso.slice(5, 7)) - 1, Number(iso.slice(8, 10))) / 86400000);
}
export function diasAFecha(n) { return new Date(n * 86400000).toISOString().slice(0, 10); }
export function sumarDias(iso, n) { return diasAFecha(fechaADias(iso) + n); }
export function diaSemana(iso) { return new Date(fechaADias(iso) * 86400000).getUTCDay(); }   // 0 domingo … 6 sábado
export function diasEntre(a, b) { return fechaADias(b) - fechaADias(a); }
export function finDeMes(anio, mes) { return diasAFecha(Math.floor(Date.UTC(anio, mes, 1) / 86400000) - 1); }   // mes 1-12
