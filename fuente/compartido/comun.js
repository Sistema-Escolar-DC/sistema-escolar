// Código compartido entre el navegador y Apps Script.
// Reglas: sin `import`, solo `export function|const`, sin APIs del navegador al cargar.
// El empaquetador del servidor elimina la palabra `export` y concatena los archivos.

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
