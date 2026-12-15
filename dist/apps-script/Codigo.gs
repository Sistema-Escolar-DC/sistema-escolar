// ===== compartido/comun.js =====
// Código compartido entre el navegador y Apps Script.
// Reglas: solo `export function|const`, sin APIs del navegador al cargar. Un archivo compartido solo puede
// importar a otro compartido con una línea `import { a, b } from './otro.js';` (el empaquetador del servidor
// quita esas líneas y la palabra `export`, y concatena los archivos, así que todo queda en un mismo ámbito).

const ROLES = ['Director', 'Contador', 'Tesorero', 'Digitador', 'Consulta'];

// Personalización por escuela. La fijan el servidor (en cada solicitud) y la web (al cargar la configuración):
//   roles    { nombre: { b: rol base, m: { módulo: 'n' | 'l' | 'e' | 'x' } } }   roles personalizados
//   apagados { módulo: true }                                                     módulos desactivados
//   formato  moneda y números; fecha: formato de fechas en pantalla
// Sin configuración se comporta como siempre ($1,234.50 y los cinco roles de fábrica).
const PLANTILLA = {
  roles: {},
  apagados: {},
  formato: { simbolo: '$', pos: 'antes', miles: ',', decimal: '.' },
  fecha: 'DD/MM/AAAA',
};
function fijarPlantilla(p) {
  PLANTILLA.roles = (p && p.roles) || {};
  PLANTILLA.apagados = (p && p.apagados) || {};
  PLANTILLA.formato = Object.assign({ simbolo: '$', pos: 'antes', miles: ',', decimal: '.' }, p && p.formato);
  PLANTILLA.fecha = (p && p.fecha) || 'DD/MM/AAAA';
}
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
  const f = PLANTILLA.formato;
  const a = Math.abs(c);
  const ent = String(Math.floor(a / 100)).replace(/\B(?=(\d{3})+(?!\d))/g, f.miles);
  const num = ent + f.decimal + String(a % 100).padStart(2, '0');
  return (c < 0 ? '-' : '') + (f.pos === 'despues' ? num + ' ' + f.simbolo : f.simbolo + num);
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

// ---------- etiqueta de un registro (para listas desplegables y mensajes) ----------
// modulo.etiqueta puede ser un campo ('nombre') o varios (['grado', 'letra']) que se unen con espacios.
function etiquetaDe(modulo, fila) {
  if (!fila) return '';
  const e = modulo.etiqueta;
  if (Array.isArray(e)) return e.map((k) => (fila[k] === null || fila[k] === undefined ? '' : String(fila[k]))).filter(Boolean).join(' ');
  return fila[e] === null || fila[e] === undefined ? '' : String(fila[e]);
}

// ---------- horas, minutos y horarios semanales ----------
function horaAMin(h) {
  if (typeof h !== 'string' || !/^\d{2}:\d{2}$/.test(h)) return null;
  return Number(h.slice(0, 2)) * 60 + Number(h.slice(3));
}
function minAHora(m) {
  const t = Math.max(0, Math.round(m));
  return String(Math.floor(t / 60)).padStart(2, '0') + ':' + String(t % 60).padStart(2, '0');
}

// Horario semanal propio: texto JSON {"1":[["07:00","12:00"]],"3":[["13:00","14:00"],["16:00","17:00"]]}
// (clave = día 1 lunes … 6 sábado; cada día tiene de 1 a 3 bloques que no se traslapan). Vacío = usa el turno completo.
// Devuelve el texto normalizado (bloques ordenados) o null si es inválido.
function normalizarHorario(texto) {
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
function fechaADias(iso) {
  return Math.floor(Date.UTC(Number(iso.slice(0, 4)), Number(iso.slice(5, 7)) - 1, Number(iso.slice(8, 10))) / 86400000);
}
function diasAFecha(n) { return new Date(n * 86400000).toISOString().slice(0, 10); }
function sumarDias(iso, n) { return diasAFecha(fechaADias(iso) + n); }
function diaSemana(iso) { return new Date(fechaADias(iso) * 86400000).getUTCDay(); }   // 0 domingo … 6 sábado
function diasEntre(a, b) { return fechaADias(b) - fechaADias(a); }
function finDeMes(anio, mes) { return diasAFecha(Math.floor(Date.UTC(anio, mes, 1) / 86400000) - 1); }   // mes 1-12

// ===== compartido/config-escuela.js =====
// Plantilla de escuela: TODAS las opciones de configuración, declaradas en un solo lugar.
// Una definición alimenta el servidor (validación y valores por defecto), la pantalla de configuración y el asistente.
// Sin datos de ninguna escuela: los valores por defecto son genéricos y se cambian desde la web.
//
// Cada opción:   { k, et (etiqueta), t (tipo), def (valor por defecto), ayuda, ...límites }
// Tipos simples: texto textoLargo correo numero(entero) bool hora color fecha mesdia fechaflex lista(op) rol
//                dinero(centavos enteros) porcentaje(centésimas: 1300 = 13.00 %) imagen(data URL)
// Tipos de lista: etiquetas (textos sueltos) multi(op | de) cfTabla(cols, filas con id) modulos menu
// En una columna de tabla además: ref(de) matriz ruta. `de` = clave de otra tabla de la misma configuración.
//
// Guardado: cada opción es una fila clave/valor de la hoja CONFIG. Número y bool como texto; listas y tablas como JSON.


const MESES = ['Enero', 'Febrero', 'Marzo', 'Abril', 'Mayo', 'Junio', 'Julio', 'Agosto', 'Septiembre', 'Octubre', 'Noviembre', 'Diciembre'];
const DIAS_SEMANA = ['Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes', 'Sábado', 'Domingo'];
const ROLES_BASE_PERSONALIZADOS = ['Contador', 'Tesorero', 'Digitador', 'Consulta'];
const NIVELES_PERMISO = { n: 'Sin acceso', l: 'Solo lectura', e: 'Lectura y escritura', x: 'Todo (incluye eliminar)' };
const MAX_TEXTO_CONFIG = 45000;   // una celda de Sheets admite 50 000 caracteres
const MAX_LOGO = 40000;
const PAISES = ['El Salvador', 'Guatemala', 'Honduras', 'Nicaragua', 'Costa Rica', 'Panamá', 'México', 'Colombia', 'Ecuador', 'Perú', 'Chile', 'Argentina', 'República Dominicana', 'España', 'Estados Unidos', 'Otro'];
const ZONAS = ['UTC-12:00', 'UTC-11:00', 'UTC-10:00', 'UTC-09:00', 'UTC-08:00', 'UTC-07:00', 'UTC-06:00', 'UTC-05:00', 'UTC-04:30', 'UTC-04:00', 'UTC-03:30', 'UTC-03:00', 'UTC-02:00', 'UTC-01:00', 'UTC+00:00', 'UTC+01:00', 'UTC+02:00', 'UTC+03:00', 'UTC+03:30', 'UTC+04:00', 'UTC+05:00', 'UTC+05:30', 'UTC+06:00', 'UTC+07:00', 'UTC+08:00', 'UTC+09:00', 'UTC+10:00', 'UTC+11:00', 'UTC+12:00'];
const FORMATOS_NUMERO = ['1,234.50', '1.234,50', '1 234,50'];
const FORMATOS_FECHA = ['DD/MM/AAAA', 'MM/DD/AAAA', 'AAAA-MM-DD'];
const TIPOS_PERIODO = ['Semestres (2 períodos)', 'Trimestres (3 períodos)', 'Cuatrimestres (4 períodos)', 'Bimestres (5 períodos)', 'Personalizado'];
const WIDGETS_INICIO = ['Indicadores', 'Alertas', 'Pendientes de sincronizar', 'Accesos rápidos', 'Resumen de caja', 'Calendario y entregas'];
const EVENTOS_AVISO = ['Respaldo automático (hecho o fallido)', 'Cambios en la configuración', 'Cierre de período', 'Documentos por vencer', 'Stock bajo'];
const TIPOS_DOCUMENTO = ['Constancia de trabajo', 'Constancia de estudios', 'Carta de cobro', 'Acta de entrega', 'Acta de baja', 'Otro'];

// Variables que se pueden escribir entre llaves en los textos de documentos y el membrete.
const VARIABLES_BASE = ['escuela', 'siglas', 'codigo', 'lema', 'direccion', 'telefono', 'correo', 'director', 'cargo_director', 'lugar', 'fecha', 'anio'];
const VARIABLES_DOC = {
  'Constancia de trabajo': ['nombre', 'cargo', 'documento', 'fecha_ingreso'],
  'Constancia de estudios': ['nombre_estudiante', 'grado', 'seccion', 'anio_escolar'],
  'Carta de cobro': ['responsable', 'estudiante', 'concepto', 'monto', 'vencimiento'],
  'Acta de entrega': ['bien', 'codigo_bien', 'responsable', 'estado'],
  'Acta de baja': ['bien', 'codigo_bien', 'responsable', 'motivo'],
  'Otro': ['nombre'],
};
const VARIABLES_RECIBO = ['SERIE', 'AAAA', 'AA', 'MM', 'N'];
const VARIABLES_CODIGO_BIEN = ['PREFIJO', 'AAAA', 'N'];

// ---------- utilidades ----------
function variablesEn(texto) {
  const out = [];
  String(texto || '').replace(/\{([^{}]*)\}/g, (m, v) => { out.push(v.trim()); return m; });
  return out;
}
function rellenarPlantilla(texto, valores) {
  return String(texto || '').replace(/\{([^{}]*)\}/g, (m, v) => {
    const k = v.trim();
    return Object.prototype.hasOwnProperty.call(valores, k) && valores[k] !== undefined && valores[k] !== null ? String(valores[k]) : m;
  });
}
function offsetZona(txt) {   // 'UTC-06:00' -> -360 (minutos)
  const m = /^UTC([+-])(\d\d):(\d\d)$/.exec(String(txt || ''));
  return m ? (m[1] === '-' ? -1 : 1) * (Number(m[2]) * 60 + Number(m[3])) : -360;
}
function idCarpeta(txt) {   // acepta el id o el enlace de una carpeta de Drive; '' si no es válido
  const t = String(txt || '').trim();
  if (!t) return '';
  const m = /\/folders\/([A-Za-z0-9_-]{10,100})/.exec(t) || /^([A-Za-z0-9_-]{10,100})$/.exec(t);
  return m ? m[1] : null;
}
const CF_ULTIMO_DIA = [31, 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
const cfDd = (n) => String(n).padStart(2, '0');

// Reparte los meses lectivos en períodos de tamaño parecido. mesIni/mesFin: 1-12 (puede cruzar de año).
function generarPeriodos(tipo, mesIni, mesFin) {
  const m = /\((\d) períodos\)/.exec(tipo || '');
  if (!m) return [];
  const k = Number(m[1]);
  const palabra = String(tipo).split(' ')[0].replace(/s$/, '');
  const total = ((mesFin - mesIni + 12) % 12) + 1;
  const filas = [];
  let mes = mesIni;
  for (let i = 0; i < k; i++) {
    const n = Math.floor(total / k) + (i < total % k ? 1 : 0);
    if (!n) continue;
    const ini = mes, fin = ((mes + n - 2) % 12) + 1;
    filas.push({ id: 'pe' + (i + 1), nombre: palabra + ' ' + (i + 1), desde: cfDd(ini) + '-01', hasta: cfDd(fin) + '-' + CF_ULTIMO_DIA[fin - 1] });
    mes = (fin % 12) + 1;
  }
  return filas;
}
function horaAMinutos(h) { return Number(h.slice(0, 2)) * 60 + Number(h.slice(3, 5)); }
function minutosAHora(m) { return cfDd(Math.floor(m / 60)) + ':' + cfDd(m % 60); }

// Bloques de clase, con recreo cada `cada` clases, dentro del turno.
function generarBloques(turno, claseMin, recreoMin, cada) {
  const filas = [];
  let t = horaAMinutos(turno.entrada), fin = horaAMinutos(turno.salida), n = 0, seguidas = 0;
  while (t + claseMin <= fin && filas.length < 40) {
    n++; seguidas++;
    filas.push({ id: uid(), turno: turno.id, nombre: n + '.ª clase', tipo: 'Clase', inicio: minutosAHora(t), fin: minutosAHora(t + claseMin) });
    t += claseMin;
    if (recreoMin > 0 && cada > 0 && seguidas === cada && t + recreoMin + claseMin <= fin) {
      filas.push({ id: uid(), turno: turno.id, nombre: 'Recreo', tipo: 'Recreo', inicio: minutosAHora(t), fin: minutosAHora(t + recreoMin) });
      t += recreoMin; seguidas = 0;
    }
  }
  return filas;
}

// ---------- definición ----------
const cfCampo = (k, et, t, def, o) => Object.assign({ k, et, t, def }, o || {});
const cfCol = cfCampo;
const cfTabla = (k, et, cols, def, o) => cfCampo(k, et, 'tabla', def, Object.assign({ cols }, o || {}));
const cfFilas = (pre, arr) => arr.map((f, i) => Object.assign({ id: pre + (i + 1) }, f));
const cfSiNo = (k, et, def, ayuda) => cfCampo(k, et, 'bool', def, ayuda ? { ayuda } : {});

const CF_PERIODOS_DEF = generarPeriodos('Trimestres (3 períodos)', 1, 12);

const CONFIG_GRUPOS = [
  {
    id: 'identidad', titulo: 'Identidad y apariencia', icono: 'escuela',
    ayuda: 'Cómo se llama la escuela, cómo se ve el sistema y en qué país y formato trabaja.',
    secciones: [
      { id: 'datos', titulo: 'Datos de la escuela', ayuda: 'Salen en el membrete de reportes, recibos y documentos.', campos: [
        cfCampo('escuela_nombre', 'Nombre de la escuela', 'texto', 'Centro Escolar', { req: true, max: 150 }),
        cfCampo('escuela_siglas', 'Siglas', 'texto', '', { max: 20 }),
        cfCampo('escuela_codigo', 'Código del centro (identificación oficial)', 'texto', '', { max: 40 }),
        cfCampo('escuela_lema', 'Lema', 'texto', '', { max: 150 }),
        cfCampo('escuela_direccion', 'Dirección', 'texto', '', { max: 200 }),
        cfCampo('escuela_telefono', 'Teléfono', 'texto', '', { max: 40 }),
        cfCampo('escuela_correo', 'Correo de la escuela', 'correo', ''),
        cfCampo('escuela_distrito', 'Distrito o región educativa', 'texto', '', { max: 100 }),
        cfCampo('escuela_zona', 'Zona (urbana o rural)', 'texto', '', { max: 40 }),
        cfCampo('escuela_municipio', 'Municipio o ciudad', 'texto', '', { max: 100 }),
        cfCampo('escuela_lugar', 'Lugar para firmar los reportes (ciudad)', 'texto', '', { max: 100 }),
        cfCampo('director_nombre', 'Nombre del director(a)', 'texto', '', { max: 120 }),
        cfCampo('director_cargo', 'Cargo del director(a)', 'texto', 'Director(a)', { max: 80 }),
      ] },
      { id: 'marca', titulo: 'Logos, colores y tema', ayuda: 'Los logos se reducen solos para que pesen poco (formato PNG o JPG).', campos: [
        cfCampo('logo_izq', 'Logo izquierdo', 'imagen', ''),
        cfCampo('logo_der', 'Logo derecho', 'imagen', ''),
        cfCampo('membrete_lineas', 'Membrete (texto bajo los logos)', 'textoLargo', '{escuela}\n{lema}\n{direccion} · Tel. {telefono}', { max: 500, vars: VARIABLES_BASE, ayuda: 'Puede usar {escuela}, {siglas}, {codigo}, {lema}, {direccion}, {telefono}, {correo}, {director}, {cargo_director}, {lugar}.' }),
        cfCampo('color_primario', 'Color principal', 'color', '#1c3d8c'),
        cfCampo('color_secundario', 'Color de acento', 'color', '#e5b10f'),
        cfCampo('tema', 'Tema', 'lista', 'Claro', { op: ['Claro', 'Oscuro', 'Automático (según el equipo)'] }),
      ] },
      { id: 'regional', titulo: 'País, moneda y formatos', campos: [
        cfCampo('pais', 'País', 'lista', 'El Salvador', { op: PAISES }),
        cfCampo('idioma', 'Idioma', 'lista', 'Español', { op: ['Español'], ayuda: 'Por ahora el sistema está disponible solo en español.' }),
        cfCampo('moneda_codigo', 'Moneda (código de 3 letras)', 'texto', 'USD', { max: 3, pat: '^[A-Z]{3}$', patMsg: 'use 3 letras mayúsculas, por ejemplo USD' }),
        cfCampo('moneda_simbolo', 'Símbolo de la moneda', 'texto', '$', { req: true, max: 4 }),
        cfCampo('moneda_posicion', 'Símbolo del dinero', 'lista', 'Antes del monto', { op: ['Antes del monto', 'Después del monto'] }),
        cfCampo('formato_numero', 'Formato de números y dinero', 'lista', '1,234.50', { op: FORMATOS_NUMERO }),
        cfCampo('formato_fecha', 'Formato de fechas', 'lista', 'DD/MM/AAAA', { op: FORMATOS_FECHA }),
        cfCampo('zona_horaria', 'Zona horaria', 'lista', 'UTC-06:00', { op: ZONAS, ayuda: 'El sistema no usa horario de verano. Defina la hora que rige todo el año.' }),
        cfCampo('primer_dia_semana', 'Primer día de la semana', 'lista', 'Lunes', { op: ['Lunes', 'Domingo'] }),
      ] },
    ],
  },
  {
    id: 'academico', titulo: 'Estructura académica', icono: 'calendario',
    ayuda: 'Niveles, grados, turnos, año escolar, calendario y plan de estudios.',
    secciones: [
      { id: 'niveles', titulo: 'Niveles, grados y secciones', campos: [
        cfTabla('niveles', 'Niveles educativos', [cfCol('nombre', 'Nombre', 'texto', '', { req: true, max: 60 }), cfCol('abrev', 'Abreviatura', 'texto', '', { max: 10 })],
          cfFilas('nv', [{ nombre: 'Educación Inicial', abrev: 'INI' }, { nombre: 'Primaria', abrev: 'PRI' }, { nombre: 'Secundaria', abrev: 'SEC' }]), { unico: ['nombre'], max: 12, min: 1, resumen: ['nombre', 'abrev'] }),
        cfTabla('grados', 'Grados', [cfCol('nombre', 'Nombre', 'texto', '', { req: true, max: 60 }), cfCol('nivel', 'Nivel', 'ref', '', { de: 'niveles', req: true })],
          cfFilas('gr', [].concat(
            ['Inicial 1', 'Inicial 2', 'Inicial 3'].map((n) => ({ nombre: n, nivel: 'nv1' })),
            ['1.º', '2.º', '3.º', '4.º', '5.º', '6.º'].map((n) => ({ nombre: n + ' grado', nivel: 'nv2' })),
            ['1.º', '2.º', '3.º'].map((n) => ({ nombre: n + ' año', nivel: 'nv3' })))),
          { unico: ['nivel', 'nombre'], max: 60, min: 1, resumen: ['nombre', 'nivel'] }),
        cfCampo('secciones_nombres', 'Nombres de las secciones', 'etiquetas', ['A', 'B', 'C'], { max: 20, maxLen: 20, ayuda: 'Por ejemplo A, B, C. Cada grado puede usar las que necesite.' }),
        cfCampo('secciones_max_alumnos', 'Máximo de estudiantes por sección (0 = sin límite)', 'numero', 40, { min: 0, max: 200 }),
      ] },
      { id: 'turnos', titulo: 'Turnos, hora clase y recreos', campos: [
        cfTabla('turnos', 'Turnos', [cfCol('nombre', 'Nombre', 'texto', '', { req: true, max: 40 }), cfCol('entrada', 'Entrada', 'hora', '07:00'), cfCol('salida', 'Salida', 'hora', '12:00'),
          cfCol('responsable', 'Responsable del turno', 'texto', '', { max: 100 }), cfCol('cargo', 'Cargo con el que firma', 'texto', '', { max: 80 })],
          cfFilas('tu', [{ nombre: 'Matutino', entrada: '07:00', salida: '12:00', responsable: '', cargo: 'Subdirector(a)' }, { nombre: 'Vespertino', entrada: '13:00', salida: '18:00', responsable: '', cargo: 'Subdirector(a)' }]),
          { unico: ['nombre'], max: 6, min: 1, resumen: ['nombre', 'entrada', 'salida'] }),
        cfCampo('hora_clase_min', 'Duración de la hora clase (minutos)', 'numero', 45, { min: 15, max: 180 }),
        cfTabla('bloques', 'Bloques del horario (clases, recreos, almuerzo)', [cfCol('turno', 'Turno', 'ref', '', { de: 'turnos', req: true }), cfCol('nombre', 'Nombre', 'texto', '', { req: true, max: 40 }),
          cfCol('tipo', 'Tipo', 'lista', 'Clase', { op: ['Clase', 'Recreo', 'Almuerzo', 'Otro'] }), cfCol('inicio', 'Inicio', 'hora', '07:00'), cfCol('fin', 'Fin', 'hora', '07:45')],
          [], { max: 120, resumen: ['turno', 'nombre', 'inicio', 'fin'], generador: 'bloques' }),
      ] },
      { id: 'anio', titulo: 'Año escolar y calendario', campos: [
        cfCampo('anio_mes_inicio', 'Mes en que inicia el año escolar', 'lista', 'Enero', { op: MESES }),
        cfCampo('anio_mes_fin', 'Mes en que termina', 'lista', 'Diciembre', { op: MESES }),
        cfCampo('periodo_tipo', 'Tipo de períodos', 'lista', 'Trimestres (3 períodos)', { op: TIPOS_PERIODO, ayuda: 'Al elegirlo se arman los períodos; luego puede ajustar las fechas.' }),
        cfTabla('periodos', 'Períodos del año escolar', [cfCol('nombre', 'Nombre', 'texto', '', { req: true, max: 40 }), cfCol('desde', 'Desde (mes-día)', 'mesdia', '01-01'), cfCol('hasta', 'Hasta (mes-día)', 'mesdia', '03-31')],
          CF_PERIODOS_DEF, { unico: ['nombre'], max: 12, min: 1, resumen: ['nombre', 'desde', 'hasta'] }),
        cfTabla('feriados', 'Feriados, asuetos y vacaciones', [cfCol('nombre', 'Nombre', 'texto', '', { req: true, max: 80 }), cfCol('tipo', 'Tipo', 'lista', 'Feriado', { op: ['Feriado', 'Asueto', 'Vacaciones', 'Día no lectivo'] }),
          cfCol('fecha', 'Fecha (MM-DD se repite cada año; AAAA-MM-DD es solo ese año)', 'fechaflex', '01-01'), cfCol('hasta', 'Hasta (opcional, para vacaciones)', 'fechaflex', '', { opc: true })],
          cfFilas('fe', [{ nombre: 'Año Nuevo', tipo: 'Feriado', fecha: '01-01', hasta: '' }, { nombre: 'Día del Trabajo', tipo: 'Feriado', fecha: '05-01', hasta: '' }, { nombre: 'Navidad', tipo: 'Feriado', fecha: '12-25', hasta: '' }]),
          { max: 120, resumen: ['nombre', 'tipo', 'fecha'] }),
      ] },
      { id: 'materias', titulo: 'Materias y plan de estudios', campos: [
        cfTabla('materias', 'Materias', [cfCol('nombre', 'Nombre', 'texto', '', { req: true, max: 80 }), cfCol('abrev', 'Abreviatura', 'texto', '', { max: 12 })],
          cfFilas('ma', ['Lenguaje y Literatura', 'Matemática', 'Ciencias', 'Estudios Sociales', 'Inglés', 'Educación Física', 'Educación Artística', 'Informática'].map((n) => ({ nombre: n, abrev: '' }))),
          { unico: ['nombre'], max: 80, resumen: ['nombre'] }),
        cfTabla('plan_estudios', 'Plan de estudios (qué materias se dan en cada grado)', [cfCol('grado', 'Grado', 'ref', '', { de: 'grados', req: true }), cfCol('materia', 'Materia', 'ref', '', { de: 'materias', req: true }),
          cfCol('horas', 'Horas por semana', 'numero', 4, { min: 0, max: 40 })], [], { unico: ['grado', 'materia'], max: 600, resumen: ['grado', 'materia', 'horas'], generador: 'plan' }),
      ] },
    ],
  },
  {
    id: 'personal', titulo: 'Personal y permisos', icono: 'usuarios',
    ayuda: 'Reglas de jornada, permisos, alertas, cargos, expediente y documentos del personal.',
    secciones: [
      { id: 'jornada', titulo: 'Jornada y reglas', campos: [
        cfCampo('personal_jornada_horas', 'Horas de la jornada (equivalen a 1 día de permiso)', 'numero', 5, { min: 1, max: 12 }),
        cfCampo('personal_tolerancia_min', 'Minutos de tolerancia antes de contar llegada tardía', 'numero', 0, { min: 0, max: 120 }),
        cfCampo('personal_alerta_saldo_dias', 'Avisar cuando el saldo de permisos baje a (días)', 'numero', 1, { min: 0, max: 60 }),
        cfCampo('personal_alerta_tardias', 'Avisar con tantas llegadas tardías en el mes', 'numero', 3, { min: 0, max: 31 }),
        cfCampo('personal_saldo_ambos', 'Docentes en ambos turnos: saldo de permisos', 'lista', 'compartido', { op: ['compartido', 'separado'] }),
      ] },
      { id: 'turnos_personal', titulo: 'Horario oficial y firmas del personal', campos: [
        cfCampo('turno_mat_entrada', 'Matutino: hora de entrada', 'hora', '07:00'),
        cfCampo('turno_mat_salida', 'Matutino: hora de salida', 'hora', '12:00'),
        cfCampo('turno_mat_subdirector', 'Matutino: subdirector(a) que firma', 'texto', '', { max: 120 }),
        cfCampo('turno_mat_cargo', 'Matutino: cargo que firma', 'texto', 'Subdirector(a)', { max: 80 }),
        cfCampo('turno_vesp_entrada', 'Vespertino: hora de entrada', 'hora', '13:00'),
        cfCampo('turno_vesp_salida', 'Vespertino: hora de salida', 'hora', '18:00'),
        cfCampo('turno_vesp_subdirector', 'Vespertino: subdirector(a) que firma', 'texto', '', { max: 120 }),
        cfCampo('turno_vesp_cargo', 'Vespertino: cargo que firma', 'texto', 'Subdirector(a)', { max: 80 }),
      ] },
      { id: 'permisos', titulo: 'Tipos de permiso', campos: [
        cfTabla('permisos_tipos', 'Tipos de permiso', [cfCol('nombre', 'Nombre', 'texto', '', { req: true, max: 60 }), cfCol('limite', 'Límite en días (0 = sin límite)', 'numero', 0, { min: 0, max: 365 }),
          cfCol('periodo', 'El límite se cuenta', 'lista', 'Por año', { op: ['Por año', 'Por mes', 'Por evento'] }), cfCol('color', 'Color', 'color', '#1c3d8c'),
          cfCol('descuenta', 'Descuenta del saldo', 'bool', true), cfCol('documento', 'Exige documento de respaldo', 'bool', false)],
          cfFilas('pt', [
            { nombre: 'Permiso personal', limite: 5, periodo: 'Por año', color: '#1c3d8c', descuenta: true, documento: false },
            { nombre: 'Incapacidad por enfermedad', limite: 0, periodo: 'Por evento', color: '#b42323', descuenta: false, documento: true },
            { nombre: 'Misión oficial o capacitación', limite: 0, periodo: 'Por evento', color: '#1d7f4a', descuenta: false, documento: false },
            { nombre: 'Duelo', limite: 3, periodo: 'Por evento', color: '#5b3fb5', descuenta: false, documento: true }]),
          { unico: ['nombre'], max: 30, min: 1, resumen: ['nombre', 'limite', 'descuenta'] }),
      ] },
      { id: 'cargos', titulo: 'Cargos y escalafón', campos: [
        cfTabla('cargos', 'Cargos', [cfCol('nombre', 'Nombre', 'texto', '', { req: true, max: 60 }), cfCol('tipo', 'Tipo', 'lista', 'Docente', { op: ['Dirección', 'Docente', 'Administrativo', 'Servicios'] })],
          cfFilas('ca', [{ nombre: 'Director(a)', tipo: 'Dirección' }, { nombre: 'Subdirector(a)', tipo: 'Dirección' }, { nombre: 'Docente', tipo: 'Docente' }, { nombre: 'Secretario(a)', tipo: 'Administrativo' },
            { nombre: 'Contador(a)', tipo: 'Administrativo' }, { nombre: 'Tesorero(a)', tipo: 'Administrativo' }, { nombre: 'Ordenanza', tipo: 'Servicios' }, { nombre: 'Vigilante', tipo: 'Servicios' }]),
          { unico: ['nombre'], max: 60, min: 1, resumen: ['nombre', 'tipo'] }),
        cfTabla('escalafon', 'Categorías de escalafón', [cfCol('nombre', 'Nombre', 'texto', '', { req: true, max: 60 }), cfCol('orden', 'Orden (1 = más alta)', 'numero', 1, { min: 1, max: 99 })],
          cfFilas('es', [1, 2, 3, 4, 5].map((n) => ({ nombre: 'Categoría ' + n, orden: n }))), { unico: ['nombre'], max: 30, resumen: ['nombre', 'orden'] }),
      ] },
      { id: 'expediente', titulo: 'Expediente y documentos del personal', ayuda: 'Los campos base se pueden ocultar pero no borrar; agregue los suyos con “Agregar”.', campos: [
        cfTabla('expediente_campos', 'Campos del expediente', [cfCol('nombre', 'Nombre del campo', 'texto', '', { req: true, max: 60 }),
          cfCol('tipo', 'Tipo', 'lista', 'Texto', { op: ['Texto', 'Número', 'Fecha', 'Sí / No', 'Lista'] }), cfCol('visible', 'Visible', 'bool', true), cfCol('obligatorio', 'Obligatorio', 'bool', false),
          cfCol('opciones', 'Opciones (separadas por coma, si es Lista)', 'texto', '', { max: 300, opc: true }), cfCol('base', 'Campo base', 'bool', false, { fijo: true })],
          cfFilas('ex', [['Nombre completo', 'Texto', true], ['Documento de identidad', 'Texto', true], ['Identificación tributaria', 'Texto', false], ['Seguridad social', 'Texto', false], ['Fondo de pensiones', 'Texto', false],
            ['Fecha de nacimiento', 'Fecha', false], ['Dirección', 'Texto', false], ['Teléfono', 'Texto', false], ['Correo', 'Texto', false], ['Fecha de ingreso', 'Fecha', false],
            ['Título o especialidad', 'Texto', false], ['Contacto de emergencia', 'Texto', false]].map((x) => ({ nombre: x[0], tipo: x[1], visible: true, obligatorio: x[2], opciones: '', base: true }))),
          { unico: ['nombre'], max: 60, min: 1, resumen: ['nombre', 'tipo', 'visible'], protegidos: 'base' }),
        cfTabla('documentos_requeridos', 'Documentos requeridos', [cfCol('nombre', 'Documento', 'texto', '', { req: true, max: 80 }),
          cfCol('aplica', 'Se exige a', 'lista', 'Todo el personal', { op: ['Todo el personal', 'Docentes', 'Administrativos'] }), cfCol('vence', 'Tiene vencimiento', 'bool', false),
          cfCol('vigencia', 'Vigencia (meses)', 'numero', 12, { min: 0, max: 240 }), cfCol('aviso', 'Avisar con (días de anticipación)', 'numero', 30, { min: 0, max: 365 })],
          cfFilas('dr', [{ nombre: 'Hoja de vida', aplica: 'Todo el personal', vence: false, vigencia: 0, aviso: 0 }, { nombre: 'Copia del documento de identidad', aplica: 'Todo el personal', vence: true, vigencia: 60, aviso: 60 },
            { nombre: 'Título o certificación', aplica: 'Docentes', vence: false, vigencia: 0, aviso: 0 }, { nombre: 'Constancia de antecedentes', aplica: 'Todo el personal', vence: true, vigencia: 6, aviso: 30 }]),
          { unico: ['nombre'], max: 40, resumen: ['nombre', 'aplica', 'vence'] }),
      ] },
      { id: 'organizacion', titulo: 'Comisiones, vigilancia y suplencias', campos: [
        cfTabla('comisiones', 'Comisiones', [cfCol('nombre', 'Nombre', 'texto', '', { req: true, max: 80 }), cfCol('descripcion', 'Descripción', 'texto', '', { max: 200, opc: true })],
          cfFilas('co', [{ nombre: 'Disciplina', descripcion: '' }, { nombre: 'Actividades cívicas y culturales', descripcion: '' }, { nombre: 'Gestión de riesgos', descripcion: '' }]), { unico: ['nombre'], max: 40, resumen: ['nombre'] }),
        cfTabla('vigilancia', 'Turnos de vigilancia', [cfCol('nombre', 'Nombre', 'texto', '', { req: true, max: 60 }), cfCol('dias', 'Días', 'multi', ['Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes'], { op: DIAS_SEMANA }),
          cfCol('inicio', 'Inicio', 'hora', '09:30'), cfCol('fin', 'Fin', 'hora', '10:00'), cfCol('personas', 'Personas', 'numero', 2, { min: 1, max: 20 })],
          cfFilas('vi', [{ nombre: 'Vigilancia de recreo', dias: ['Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes'], inicio: '09:30', fin: '10:00', personas: 2 }]), { unico: ['nombre'], max: 30, resumen: ['nombre', 'inicio', 'fin'] }),
        cfCampo('suplencias_max_horas_dia', 'Suplencias: máximo de horas por día por docente (0 = sin límite)', 'numero', 3, { min: 0, max: 12 }),
        cfCampo('suplencias_prioridad', 'Suplencias: a quién se prefiere', 'lista', 'Misma materia', { op: ['Misma materia', 'Mismo nivel', 'Cualquier docente libre'] }),
        cfCampo('suplencias_compensacion', 'Suplencias: compensación', 'lista', 'Sin compensación', { op: ['Sin compensación', 'Pago por hora', 'Horas compensatorias'] }),
        cfCampo('suplencias_aviso_horas', 'Suplencias: aviso mínimo (horas antes)', 'numero', 0, { min: 0, max: 72 }),
        cfCampo('suplencias_autoriza', 'Suplencias: quién las autoriza', 'rol', 'Director', {}),
      ] },
      { id: 'alertas', titulo: 'Reglas de alertas', ayuda: 'Cuándo y cómo avisa el sistema. Las avisos por correo requieren activarlos en “Datos y respaldos”.', campos: [
        cfTabla('alertas_reglas', 'Alertas', [cfCol('tipo', 'Alerta', 'lista', 'Documento por vencer', { op: ['Documento por vencer', 'Entrega próxima', 'Stock bajo', 'Respaldo atrasado', 'Período por cerrar'] }),
          cfCol('umbral', 'Umbral (días o unidades)', 'numero', 30, { min: 0, max: 365 }), cfCol('canal', 'Cómo avisar', 'lista', 'En pantalla', { op: ['En pantalla', 'Correo', 'Pantalla y correo'] }), cfCol('activa', 'Activa', 'bool', true)],
          cfFilas('al', [{ tipo: 'Documento por vencer', umbral: 30, canal: 'En pantalla', activa: true }, { tipo: 'Entrega próxima', umbral: 3, canal: 'En pantalla', activa: true },
            { tipo: 'Stock bajo', umbral: 5, canal: 'En pantalla', activa: true }, { tipo: 'Respaldo atrasado', umbral: 3, canal: 'Pantalla y correo', activa: true }]),
          { max: 30, resumen: ['tipo', 'umbral', 'canal'] }),
      ] },
    ],
  },
  {
    id: 'dinero', titulo: 'Dinero y caja', icono: 'etiqueta',
    ayuda: 'Cuotas, descuentos, recibos, impuestos, métodos de pago, cierres, aprobaciones y plan de cuentas. Los rubros y proveedores son registros (menú Catálogos).',
    secciones: [
      { id: 'cuotas', titulo: 'Cuotas, aranceles y descuentos', campos: [
        { k: 'nota_rubros', et: 'Rubros de ingreso y egreso', t: 'nota', texto: 'El catálogo de rubros se administra en Catálogos › Rubros de ingreso y egreso (se pueden sembrar con el asistente).', enlace: '#/m/rubros' },
        cfTabla('cuotas', 'Cuotas', [cfCol('nombre', 'Nombre', 'texto', '', { req: true, max: 80 }), cfCol('monto', 'Monto', 'dinero', 0, { min: 1 }),
          cfCol('periodicidad', 'Periodicidad', 'lista', 'Mensual', { op: ['Única', 'Mensual', 'Trimestral', 'Semestral', 'Anual'] }), cfCol('nivel', 'Nivel (vacío = todos)', 'ref', '', { de: 'niveles', opc: true }),
          cfCol('dia_vence', 'Día del mes en que vence (0 = sin fecha)', 'numero', 0, { min: 0, max: 31 }), cfCol('mora', 'Recargo por mora', 'porcentaje', 0, { max: 10000 })],
          [], { unico: ['nombre'], max: 60, resumen: ['nombre', 'monto', 'periodicidad'] }),
        cfTabla('aranceles', 'Aranceles (servicios con tarifa)', [cfCol('nombre', 'Servicio', 'texto', '', { req: true, max: 80 }), cfCol('monto', 'Tarifa', 'dinero', 0, { min: 0 }), cfCol('detalle', 'Detalle', 'texto', '', { max: 200, opc: true })],
          [], { unico: ['nombre'], max: 60, resumen: ['nombre', 'monto'] }),
        cfTabla('descuentos', 'Descuentos y becas', [cfCol('nombre', 'Nombre', 'texto', '', { req: true, max: 80 }), cfCol('pct', 'Porcentaje', 'porcentaje', 0, { max: 10000 }), cfCol('monto', 'o monto fijo', 'dinero', 0, { min: 0 }),
          cfCol('aplica', 'Se aplica a', 'lista', 'Cuotas', { op: ['Matrícula', 'Cuotas', 'Todo'] }), cfCol('aprobacion', 'Requiere aprobación', 'bool', true)],
          [], { unico: ['nombre'], max: 40, resumen: ['nombre', 'pct', 'monto'] }),
      ] },
      { id: 'recibos', titulo: 'Recibos y numeración', campos: [
        cfCampo('recibo_serie', 'Serie', 'texto', 'A', { max: 10, pat: '^[A-Za-z0-9-]*$', patMsg: 'solo letras, números y guion' }),
        cfCampo('recibo_formato', 'Formato del número', 'texto', '{SERIE}-{AAAA}-{N}', { max: 40, req: true, ayuda: 'Use {SERIE}, {AAAA}, {AA}, {MM} y {N} (obligatorio).' }),
        cfCampo('recibo_digitos', 'Dígitos del correlativo', 'numero', 6, { min: 1, max: 10 }),
        cfCampo('recibo_reinicio', 'El correlativo vuelve a 1', 'lista', 'Cada año fiscal', { op: ['Nunca', 'Cada año fiscal', 'Cada mes'] }),
        cfCampo('recibo_copias', 'Copias que se imprimen', 'numero', 2, { min: 1, max: 5 }),
        cfCampo('recibo_pie', 'Texto al pie del recibo', 'textoLargo', 'Gracias por su pago.', { max: 300 }),
        cfCampo('recibo_anula', 'Quién puede anular un recibo', 'rol', 'Director', {}),
      ] },
      { id: 'impuestos', titulo: 'Impuestos y métodos de pago', campos: [
        cfTabla('impuestos', 'Impuestos', [cfCol('nombre', 'Nombre', 'texto', '', { req: true, max: 60 }), cfCol('tasa', 'Tasa', 'porcentaje', 0, { max: 10000 }),
          cfCol('aplica', 'Se aplica a', 'lista', 'Ingresos', { op: ['Ingresos', 'Egresos', 'Ambos'] }), cfCol('activo', 'Activo', 'bool', true)],
          [], { unico: ['nombre'], max: 12, resumen: ['nombre', 'tasa', 'aplica'] }),
        cfSiNo('impuestos_incluidos', 'Los precios ya incluyen el impuesto', true),
        cfTabla('metodos_pago', 'Métodos de pago', [cfCol('nombre', 'Nombre', 'texto', '', { req: true, max: 40 }), cfCol('destino', 'Entra a', 'lista', 'Caja', { op: ['Caja', 'Banco'] }),
          cfCol('referencia', 'Pide número de referencia', 'bool', false), cfCol('activo', 'Activo', 'bool', true)],
          cfFilas('mp', [{ nombre: 'Efectivo', destino: 'Caja', referencia: false, activo: true }, { nombre: 'Transferencia', destino: 'Banco', referencia: true, activo: true },
            { nombre: 'Cheque', destino: 'Banco', referencia: true, activo: true }, { nombre: 'Tarjeta', destino: 'Banco', referencia: true, activo: false }]),
          { unico: ['nombre'], max: 20, min: 1, resumen: ['nombre', 'destino', 'activo'] }),
      ] },
      { id: 'caja', titulo: 'Caja y cierre de períodos', campos: [
        cfCampo('caja_fondo_chica', 'Fondo de caja chica', 'dinero', 0, { min: 0 }),
        cfCampo('caja_tolerancia', 'Diferencia tolerada en el arqueo', 'dinero', 0, { min: 0 }),
        cfTabla('caja_denominaciones', 'Denominaciones para el arqueo', [cfCol('valor', 'Valor', 'dinero', 100, { min: 1 }), cfCol('tipo', 'Tipo', 'lista', 'Billete', { op: ['Billete', 'Moneda'] })],
          cfFilas('de', [[10000, 'Billete'], [5000, 'Billete'], [2000, 'Billete'], [1000, 'Billete'], [500, 'Billete'], [100, 'Billete'], [100, 'Moneda'], [50, 'Moneda'], [25, 'Moneda'], [10, 'Moneda'], [5, 'Moneda'], [1, 'Moneda']].map((x) => ({ valor: x[0], tipo: x[1] }))),
          { unico: ['valor', 'tipo'], max: 30, min: 1, resumen: ['valor', 'tipo'] }),
        cfCampo('cierre_modo', 'Cierre de caja', 'lista', 'Diario y mensual', { op: ['Diario', 'Mensual', 'Diario y mensual'] }),
        cfCampo('cierre_dia', 'Último día del mes siguiente para registrar movimientos del mes', 'numero', 5, { min: 0, max: 28 }),
        cfCampo('cierre_hora', 'Hora del cierre diario', 'hora', '17:00'),
        cfCampo('cierre_reabre', 'Quién puede reabrir un período cerrado', 'lista', 'Solo el Director', { op: ['Solo el Director', 'Nadie'] }),
        cfSiNo('cierre_bloquea', 'Un período cerrado no admite cambios', true),
      ] },
      { id: 'egresos', titulo: 'Egresos: límites y aprobaciones', campos: [
        cfSiNo('egreso_comprobante', 'Todo egreso exige comprobante', true),
        cfCampo('egreso_sin_aprobacion', 'Egresos hasta este monto no necesitan aprobación', 'dinero', 0, { min: 0 }),
        cfTabla('aprobaciones_egreso', 'Quién aprueba según el monto', [cfCol('desde', 'Desde', 'dinero', 0, { min: 0 }), cfCol('hasta', 'Hasta (0 = sin tope)', 'dinero', 0, { min: 0 }),
          cfCol('aprobador', 'Aprueba', 'rol', 'Contador', {}), cfCol('segundo', 'Segunda firma (opcional)', 'rol', '', { opc: true })],
          cfFilas('ap', [{ desde: 0, hasta: 50000, aprobador: 'Contador', segundo: '' }, { desde: 50000, hasta: 0, aprobador: 'Director', segundo: '' }]),
          { max: 10, resumen: ['desde', 'hasta', 'aprobador'] }),
      ] },
      { id: 'cuentas', titulo: 'Plan de cuentas', ayuda: 'Catálogo contable base; el módulo de contabilidad lo usará para los asientos.', campos: [
        cfTabla('plan_cuentas', 'Cuentas', [cfCol('codigo', 'Código', 'texto', '', { req: true, max: 20, pat: '^[0-9A-Za-z.-]+$', patMsg: 'use letras, números, punto o guion' }), cfCol('nombre', 'Nombre', 'texto', '', { req: true, max: 100 }),
          cfCol('tipo', 'Tipo', 'lista', 'Activo', { op: ['Activo', 'Pasivo', 'Patrimonio', 'Ingreso', 'Gasto'] }), cfCol('movimientos', 'Acepta movimientos', 'bool', true)],
          cfFilas('pc', [['1', 'Activo', 'Activo', false], ['11', 'Caja general', 'Activo', true], ['12', 'Caja chica', 'Activo', true], ['13', 'Bancos', 'Activo', true], ['14', 'Cuentas por cobrar', 'Activo', true], ['15', 'Mobiliario y equipo', 'Activo', true],
            ['2', 'Pasivo', 'Pasivo', false], ['21', 'Cuentas por pagar', 'Pasivo', true], ['22', 'Retenciones por pagar', 'Pasivo', true],
            ['3', 'Patrimonio', 'Patrimonio', false], ['31', 'Fondos y reservas', 'Patrimonio', true], ['32', 'Resultados del ejercicio', 'Patrimonio', true],
            ['4', 'Ingresos', 'Ingreso', false], ['41', 'Cuotas y matrículas', 'Ingreso', true], ['42', 'Aranceles y servicios', 'Ingreso', true], ['43', 'Donaciones y otros ingresos', 'Ingreso', true],
            ['5', 'Gastos', 'Gasto', false], ['51', 'Remuneraciones', 'Gasto', true], ['52', 'Servicios básicos', 'Gasto', true], ['53', 'Materiales y suministros', 'Gasto', true], ['54', 'Mantenimiento', 'Gasto', true], ['55', 'Otros gastos', 'Gasto', true]]
            .map((x) => ({ codigo: x[0], nombre: x[1], tipo: x[2], movimientos: x[3] }))),
          { unico: ['codigo'], max: 300, resumen: ['codigo', 'nombre', 'tipo'] }),
      ] },
    ],
  },
  {
    id: 'inventario', titulo: 'Inventario y bodega', icono: 'camion',
    ayuda: 'Categorías, ubicaciones, estados, bajas, stock, uniformes y proveedores.',
    secciones: [
      { id: 'bienes', titulo: 'Bienes: categorías, ubicaciones y estados', campos: [
        cfTabla('inv_categorias', 'Categorías de bienes', [cfCol('nombre', 'Nombre', 'texto', '', { req: true, max: 60 }), cfCol('prefijo', 'Prefijo del código', 'texto', '', { req: true, max: 6, pat: '^[A-Z0-9]+$', patMsg: 'use letras mayúsculas o números' }),
          cfCol('vida', 'Vida útil (años, 0 = no deprecia)', 'numero', 0, { min: 0, max: 100 })],
          cfFilas('ic', [['Mobiliario', 'MOB', 10], ['Equipo de cómputo', 'EQC', 4], ['Material didáctico', 'DID', 5], ['Equipo deportivo', 'DEP', 5], ['Maquinaria y herramientas', 'MAQ', 8], ['Libros', 'LIB', 0], ['Otros', 'OTR', 5]].map((x) => ({ nombre: x[0], prefijo: x[1], vida: x[2] }))),
          { unico: ['nombre'], max: 60, min: 1, resumen: ['nombre', 'prefijo', 'vida'] }),
        cfCampo('inv_codigo_formato', 'Formato del código de cada bien', 'texto', '{PREFIJO}-{N}', { req: true, max: 40, ayuda: 'Use {PREFIJO}, {AAAA} y {N} (obligatorio).' }),
        cfCampo('inv_codigo_digitos', 'Dígitos del correlativo', 'numero', 4, { min: 1, max: 8 }),
        cfTabla('inv_ubicaciones', 'Ubicaciones', [cfCol('nombre', 'Nombre', 'texto', '', { req: true, max: 80 }),
          cfCol('tipo', 'Tipo', 'lista', 'Aula', { op: ['Aula', 'Oficina', 'Bodega', 'Laboratorio', 'Biblioteca', 'Exterior', 'Otro'] }), cfCol('responsable', 'Responsable', 'texto', '', { max: 100, opc: true })],
          cfFilas('iu', [{ nombre: 'Dirección', tipo: 'Oficina', responsable: '' }, { nombre: 'Secretaría', tipo: 'Oficina', responsable: '' }, { nombre: 'Biblioteca', tipo: 'Biblioteca', responsable: '' },
            { nombre: 'Laboratorio de informática', tipo: 'Laboratorio', responsable: '' }, { nombre: 'Bodega', tipo: 'Bodega', responsable: '' }]),
          { unico: ['nombre'], max: 200, resumen: ['nombre', 'tipo'] }),
        cfTabla('inv_estados', 'Estados de un bien', [cfCol('nombre', 'Nombre', 'texto', '', { req: true, max: 40 }), cfCol('color', 'Color', 'color', '#1d7f4a'), cfCol('en_uso', 'Está disponible para uso', 'bool', true)],
          cfFilas('is', [['Nuevo', '#1d7f4a', true], ['Bueno', '#1d7f4a', true], ['Regular', '#a86200', true], ['Malo', '#b42323', false], ['En reparación', '#5b3fb5', false]].map((x) => ({ nombre: x[0], color: x[1], en_uso: x[2] }))),
          { unico: ['nombre'], max: 20, min: 1, resumen: ['nombre', 'en_uso'] }),
      ] },
      { id: 'bajas', titulo: 'Bajas de bienes', campos: [
        cfCampo('inv_baja_motivos', 'Motivos de baja', 'etiquetas', ['Deterioro', 'Obsolescencia', 'Pérdida o robo', 'Donación', 'Venta'], { max: 20, maxLen: 60 }),
        cfSiNo('inv_baja_acta', 'Toda baja genera un acta', true),
        cfCampo('inv_baja_aprueba', 'Quién aprueba una baja', 'rol', 'Director', {}),
      ] },
      { id: 'stock', titulo: 'Stock mínimo y alertas', campos: [
        cfCampo('inv_stock_minimo', 'Stock mínimo por defecto (unidades)', 'numero', 5, { min: 0, max: 100000 }),
        cfSiNo('inv_alerta_stock', 'Avisar cuando un artículo llegue al mínimo', true),
        cfCampo('inv_mantenimiento_dias', 'Avisar mantenimiento con (días de anticipación)', 'numero', 30, { min: 0, max: 365 }),
      ] },
      { id: 'uniformes', titulo: 'Uniformes y proveedores', campos: [
        cfCampo('uniformes_tallas', 'Tallas', 'etiquetas', ['4', '6', '8', '10', '12', '14', '16', 'S', 'M', 'L', 'XL'], { max: 30, maxLen: 10 }),
        cfTabla('uniformes_prendas', 'Prendas', [cfCol('nombre', 'Prenda', 'texto', '', { req: true, max: 60 }), cfCol('genero', 'Para', 'lista', 'Todos', { op: ['Todos', 'Niñas', 'Niños'] }), cfCol('precio', 'Precio', 'dinero', 0, { min: 0 })],
          cfFilas('up', ['Camisa', 'Pantalón o falda', 'Suéter', 'Uniforme de Educación Física'].map((n) => ({ nombre: n, genero: 'Todos', precio: 0 }))), { unico: ['nombre', 'genero'], max: 40, resumen: ['nombre', 'genero', 'precio'] }),
        cfCampo('proveedor_categorias', 'Categorías de proveedores', 'etiquetas', ['Papelería', 'Mantenimiento', 'Alimentos', 'Tecnología', 'Servicios', 'Otros'], { max: 30, maxLen: 40 }),
        cfSiNo('proveedor_nit_obligatorio', 'El proveedor debe tener identificación tributaria', false, 'Los proveedores se registran en Catálogos › Proveedores.'),
      ] },
    ],
  },
  {
    id: 'seguridad', titulo: 'Usuarios y seguridad', icono: 'bitacora',
    ayuda: 'Contraseñas, bloqueos, cierre por inactividad y roles propios de la escuela.',
    secciones: [
      { id: 'acceso', titulo: 'Acceso y sesiones', campos: [
        cfCampo('seg_clave_min', 'Longitud mínima de la contraseña', 'numero', 8, { min: 8, max: 32 }),
        cfCampo('seg_pin_longitud', 'Longitud del PIN de aprobación (egresos y cierres)', 'numero', 4, { min: 4, max: 8 }),
        cfCampo('seg_intentos_max', 'Intentos fallidos antes de bloquear', 'numero', 5, { min: 3, max: 10 }),
        cfCampo('seg_bloqueo_min', 'Minutos de bloqueo', 'numero', 15, { min: 5, max: 240 }),
        cfCampo('seg_inactividad_min', 'Cerrar la sesión tras (minutos sin usar el sistema; 0 = nunca)', 'numero', 30, { min: 0, max: 480 }),
        cfCampo('seg_sesion_dias', 'Duración máxima de una sesión (días)', 'numero', 14, { min: 1, max: 30 }),
      ] },
      { id: 'roles', titulo: 'Roles propios', ayuda: 'Cree roles (por ejemplo “Secretaría”) partiendo de uno de fábrica y ajuste el acceso por módulo. Asigne el rol en Usuarios y roles. El acceso por turno y nivel se guarda ya; los módulos de personal y estudiantes lo aplicarán cuando existan.', campos: [
        cfTabla('roles_personalizados', 'Roles propios', [cfCol('nombre', 'Nombre del rol', 'texto', '', { req: true, max: 30, pat: '^[A-Za-zÁÉÍÓÚÜÑáéíóúüñ0-9 ]+$', patMsg: 'solo letras, números y espacios' }),
          cfCol('base', 'Parte de este rol', 'lista', 'Consulta', { op: ROLES_BASE_PERSONALIZADOS }), cfCol('descripcion', 'Descripción', 'texto', '', { max: 150, opc: true }),
          cfCol('permisos', 'Acceso por módulo (lo no indicado lo hereda del rol base)', 'matriz', {}), cfCol('turnos', 'Turnos que puede ver (vacío = todos)', 'multi', [], { de: 'turnos' }),
          cfCol('niveles', 'Niveles que puede ver (vacío = todos)', 'multi', [], { de: 'niveles' })],
          [], { unico: ['nombre'], max: 8, resumen: ['nombre', 'base', 'descripcion'] }),
      ] },
    ],
  },
  {
    id: 'modulos', titulo: 'Módulos y menú', icono: 'ajustes',
    ayuda: 'Qué módulos usa su escuela, en qué orden se muestran y qué ve cada rol al entrar.',
    secciones: [
      { id: 'activos', titulo: 'Módulos activos', ayuda: 'Un módulo desactivado se oculta y nadie puede usarlo; sus datos no se borran.', campos: [cfCampo('modulos_off', 'Módulos', 'modulos', [])] },
      { id: 'orden', titulo: 'Orden del menú', ayuda: 'Dentro de cada sección. Lo que no aparezca aquí se muestra al final.', campos: [cfCampo('menu_orden', 'Orden', 'menu', [])] },
      { id: 'inicio', titulo: 'Pantalla de inicio por rol', campos: [
        cfTabla('inicio_roles', 'Qué ve cada rol al entrar', [cfCol('rol', 'Rol', 'rol', 'Consulta', {}), cfCol('ruta', 'Entra a', 'ruta', 'inicio', {}), cfCol('widgets', 'Muestra en el inicio', 'multi', ['Indicadores', 'Alertas', 'Pendientes de sincronizar'], { op: WIDGETS_INICIO })],
          cfFilas('ir', ROLES.map((r) => ({ rol: r, ruta: 'inicio', widgets: ['Indicadores', 'Alertas', 'Pendientes de sincronizar'] }))), { unico: ['rol'], max: 20, resumen: ['rol', 'ruta'] }),
      ] },
    ],
  },
  {
    id: 'documentos', titulo: 'Reportes y documentos', icono: 'bitacora',
    ayuda: 'Formato de los PDF y Excel, firmas, sellos, textos de constancias, cartas y actas, y agenda de entregas.',
    secciones: [
      { id: 'formato', titulo: 'Formato de reportes', campos: [
        cfCampo('reporte_papel', 'Tamaño de papel', 'lista', 'Carta', { op: ['Carta', 'Oficio', 'A4'] }),
        cfCampo('reporte_orientacion', 'Orientación', 'lista', 'Vertical', { op: ['Vertical', 'Horizontal'] }),
        cfCampo('reporte_margen_mm', 'Margen (mm)', 'numero', 20, { min: 5, max: 40 }),
        cfSiNo('reporte_logos', 'Mostrar los logos en el encabezado', true),
        cfCampo('reporte_marca_agua', 'Marca de agua (texto, opcional)', 'texto', '', { max: 40 }),
        cfCampo('reporte_pie', 'Pie de página', 'textoLargo', '', { max: 300, vars: VARIABLES_BASE }),
        cfCampo('reporte_sello', 'Sello de la escuela', 'imagen', ''),
      ] },
      { id: 'firmas', titulo: 'Firmas', campos: [
        cfTabla('firmas', 'Firmas que llevan los reportes', [cfCol('cargo', 'Cargo', 'texto', '', { req: true, max: 80 }), cfCol('nombre', 'Nombre', 'texto', '', { max: 100, opc: true }),
          cfCol('aplica', 'Aparece en', 'lista', 'Todos los reportes', { op: ['Todos los reportes', 'Finanzas', 'Personal', 'Inventario'] }), cfCol('linea', 'Con línea para firmar', 'bool', true)],
          cfFilas('fi', [{ cargo: '{cargo_director}', nombre: '{director}', aplica: 'Todos los reportes', linea: true }]), { max: 8, resumen: ['cargo', 'nombre', 'aplica'] }),
      ] },
      { id: 'textos', titulo: 'Textos de constancias, cartas y actas', ayuda: 'Escriba {nombre}, {fecha} y las demás variables entre llaves; el sistema las reemplaza al generar el documento.', campos: [
        cfTabla('plantillas_textos', 'Plantillas', [cfCol('tipo', 'Tipo', 'lista', 'Constancia de trabajo', { op: TIPOS_DOCUMENTO }), cfCol('nombre', 'Nombre de la plantilla', 'texto', '', { req: true, max: 80 }),
          cfCol('texto', 'Texto', 'textoLargo', '', { req: true, max: 3000 })],
          cfFilas('pl', [
            { tipo: 'Constancia de trabajo', nombre: 'Constancia de trabajo', texto: '{escuela} hace constar que {nombre}, con documento de identidad {documento}, labora en esta institución como {cargo} desde el {fecha_ingreso}.\n\nY para los usos que el interesado estime convenientes, se extiende la presente en {lugar}, a {fecha}.\n\n{director}\n{cargo_director}' },
            { tipo: 'Constancia de estudios', nombre: 'Constancia de estudios', texto: '{escuela} hace constar que {nombre_estudiante} cursa el {grado}, sección {seccion}, durante el año escolar {anio_escolar}.\n\nSe extiende en {lugar}, a {fecha}.\n\n{director}\n{cargo_director}' },
            { tipo: 'Carta de cobro', nombre: 'Carta de cobro', texto: 'Estimado(a) {responsable}:\n\nLe recordamos que el estudiante {estudiante} tiene pendiente el pago de {concepto} por {monto}, con vencimiento el {vencimiento}. Si ya realizó el pago, haga caso omiso de esta carta.\n\n{lugar}, {fecha}\n{director}\n{cargo_director}' },
            { tipo: 'Acta de entrega', nombre: 'Acta de entrega de bienes', texto: 'En {lugar}, a {fecha}, se hace entrega a {responsable} del bien {bien} (código {codigo_bien}), en estado {estado}, para su uso y custodia en {escuela}.\n\nEntrega: {director}\nRecibe: {responsable}' },
            { tipo: 'Acta de baja', nombre: 'Acta de baja de bienes', texto: 'En {lugar}, a {fecha}, se da de baja el bien {bien} (código {codigo_bien}), a cargo de {responsable}, por el siguiente motivo: {motivo}.\n\n{director}\n{cargo_director}' }]),
          { max: 30, min: 0, resumen: ['nombre', 'tipo'], vistaPrevia: true }),
      ] },
      { id: 'entregas', titulo: 'Agenda de entregas mensuales', campos: [
        cfTabla('entregas_agenda', 'Informes y trámites que se entregan cada mes', [cfCol('nombre', 'Entrega', 'texto', '', { req: true, max: 100 }), cfCol('dia', 'Día del mes (0 = último día)', 'numero', 5, { min: 0, max: 31 }),
          cfCol('responsable', 'Responsable', 'rol', 'Director', {}), cfCol('aviso', 'Avisar con (días de anticipación)', 'numero', 3, { min: 0, max: 30 }), cfCol('activa', 'Activa', 'bool', true)],
          cfFilas('en', [{ nombre: 'Informe mensual de asistencia', dia: 5, responsable: 'Director', aviso: 3, activa: true }, { nombre: 'Informe de ingresos y egresos', dia: 10, responsable: 'Contador', aviso: 3, activa: true },
            { nombre: 'Inventario mensual de bodega', dia: 0, responsable: 'Tesorero', aviso: 3, activa: true }]), { unico: ['nombre'], max: 40, resumen: ['nombre', 'dia', 'responsable'] }),
      ] },
    ],
  },
  {
    id: 'datos', titulo: 'Datos y respaldos', icono: 'respaldo',
    ayuda: 'Cada cuánto se respalda, dónde, año fiscal, avisos por correo y la configuración como archivo.',
    secciones: [
      { id: 'respaldo', titulo: 'Respaldos en Google Drive', campos: [
        cfCampo('resp_frecuencia', 'Frecuencia', 'lista', 'Diaria', { op: ['Diaria', 'Semanal (lunes)', 'Mensual (día 1)'] }),
        cfCampo('resp_hora', 'Hora aproximada (0-23)', 'numero', 2, { min: 0, max: 23 }),
        cfCampo('resp_copias', 'Copias que se conservan', 'numero', 30, { min: 3, max: 365 }),
        cfCampo('resp_carpeta', 'Carpeta de Drive para las copias (enlace o id; vacío = la carpeta propia del sistema)', 'texto', '', { max: 200 }),
      ] },
      { id: 'fiscal', titulo: 'Año fiscal', campos: [
        cfCampo('fiscal_mes_inicio', 'Mes en que inicia el año fiscal', 'lista', 'Enero', { op: MESES, ayuda: 'Cambiarlo con años ya creados puede confundir el “año de trabajo”: hágalo antes de empezar a usar el sistema.' }),
      ] },
      { id: 'calendar', titulo: 'Google Calendar', ayuda: 'Publica en un calendario de Google los eventos y las fechas límite de entregas. Se usa desde Agenda → Calendario → Google Calendar.', campos: [
        cfSiNo('cal_activo', 'Publicar eventos y entregas en Google Calendar', false, 'El calendario se crea en la cuenta de Google que publicó el sistema.'),
        cfCampo('cal_nombre', 'Nombre del calendario en Google', 'texto', 'Calendario escolar', { max: 100 }),
        cfCampo('cal_recordatorio_min', 'Recordatorio antes del evento, en minutos (0 = sin recordatorio)', 'numero', 30, { min: 0, max: 10080 }),
      ] },
      { id: 'avisos', titulo: 'Avisos por correo', campos: [
        cfSiNo('avisos_activo', 'Enviar avisos por correo', false, 'Los correos salen desde la cuenta de Google que publicó el sistema.'),
        cfCampo('avisos_destinatarios', 'Destinatarios', 'etiquetas', [], { max: 10, maxLen: 120, correo: true }),
        cfCampo('avisos_eventos', 'Avisar cuando ocurra', 'multi', ['Respaldo automático (hecho o fallido)'], { op: EVENTOS_AVISO }),
      ] },
    ],
  },
];

// Opciones internas (no aparecen en las pantallas de ajustes).
const CF_INTERNOS = [
  cfCampo('config_asistente', 'Estado del asistente de configuración', 'lista', 'pendiente', { op: ['pendiente', 'completo'], interno: true }),
  cfCampo('config_rev', 'Revisión de la configuración', 'numero', 0, { min: 0, max: 1000000000, interno: true, servidor: true }),
];

const CONFIG_CAMPOS = {};
const CONFIG_ORDEN = [];
for (const g of CONFIG_GRUPOS) for (const s of g.secciones) for (const c of s.campos) { if (c.t === 'nota') continue; c.grupo = g.id; c.seccion = s.id; CONFIG_CAMPOS[c.k] = c; CONFIG_ORDEN.push(c.k); }
for (const c of CF_INTERNOS) { CONFIG_CAMPOS[c.k] = c; CONFIG_ORDEN.push(c.k); }

const cfCopia = (v) => (v !== null && typeof v === 'object' ? JSON.parse(JSON.stringify(v)) : v);
function configDefecto() {
  const o = {};
  for (const k of CONFIG_ORDEN) o[k] = cfCopia(CONFIG_CAMPOS[k].def);
  return o;
}
function filaNueva(campoTabla) {
  const f = { id: uid() };
  for (const c of campoTabla.cols) f[c.k] = cfCopia(c.def);
  return f;
}

// ---------- texto <-> valores ----------
function configATextos(tipada) {
  const out = {};
  for (const k of CONFIG_ORDEN) {
    const v = tipada[k];
    out[k] = typeof v === 'string' ? v : typeof v === 'number' || typeof v === 'boolean' ? String(v) : JSON.stringify(v === undefined ? CONFIG_CAMPOS[k].def : v);
  }
  return out;
}
function configDeTextos(textos) {
  const o = configDefecto();
  const t = textos || {};
  for (const k of CONFIG_ORDEN) {
    const raw = t[k];
    if (raw === undefined || raw === null) continue;
    const c = CONFIG_CAMPOS[k];
    try {
      switch (c.t) {
        case 'numero': case 'dinero': case 'porcentaje': { const n = Number(raw); if (raw !== '' && Number.isFinite(n)) o[k] = n; break; }
        case 'bool': o[k] = raw === true || raw === 'true'; break;
        case 'multi': case 'etiquetas': case 'tabla': case 'modulos': case 'menu': { const j = typeof raw === 'string' ? JSON.parse(raw) : raw; if (Array.isArray(j)) o[k] = j; break; }
        default: o[k] = String(raw);
      }
    } catch (e) { /* valor dañado: queda el de fábrica */ }
  }
  return o;
}

// ---------- validación (la usan igual la web y el servidor) ----------
const CF_RE_ID = /^[a-z0-9]{2,32}$/;
const CF_RE_HORA = /^([01]\d|2[0-3]):[0-5]\d$/;
const CF_RE_IMAGEN = /^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/;
const CF_RE_CORREO = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const cfEsMesDia = (v) => typeof v === 'string' && /^\d\d-\d\d$/.test(v) && esFecha('2024-' + v);
const cfEntero = (n) => typeof n === 'number' && Number.isSafeInteger(n);

// ctx: { modulos: [claves], rutas: [rutas] | null, roles: [nombres de roles propios] }
function opcionesDe(c, ctx) {
  if (c.t === 'rol') return ROLES.concat((ctx && ctx.roles) || []);
  return c.op || [];
}

function validarValor(c, v, ctx, et) {
  const E = (m) => ({ error: et + ': ' + m });
  const vacio = v === undefined || v === null || v === '';
  switch (c.t) {
    case 'texto': case 'textoLargo': case 'correo': {
      if (typeof v !== 'string') return vacio && !c.req ? { valor: '' } : E('debe ser texto');
      const t = v.trim();
      const max = c.max || (c.t === 'textoLargo' ? 2000 : 200);
      if (!t) return c.req ? E('es obligatorio') : { valor: '' };
      if (t.length > max) return E('máximo ' + max + ' caracteres');
      if (c.t === 'correo' && !CF_RE_CORREO.test(t)) return E('correo inválido');
      if (c.pat && !new RegExp(c.pat).test(t)) return E(c.patMsg || 'formato inválido');
      if (c.vars) {
        const malas = variablesEn(t).filter((x) => c.vars.indexOf(x) < 0);
        if (malas.length) return E('variable desconocida {' + malas[0] + '}');
      }
      return { valor: c.t === 'textoLargo' ? v.replace(/\r\n/g, '\n').trim() : t };
    }
    case 'numero': case 'dinero': case 'porcentaje': {
      if (!cfEntero(v)) return E(c.t === 'dinero' ? 'monto inválido (centavos enteros)' : 'debe ser un número entero');
      const mn = c.min !== undefined ? c.min : 0, mx = c.max !== undefined ? c.max : (c.t === 'porcentaje' ? 10000 : 1e12);
      if (v < mn) return E('no puede ser menor que ' + mn);
      if (v > mx) return E('no puede ser mayor que ' + mx);
      return { valor: v };
    }
    case 'bool': return typeof v === 'boolean' ? { valor: v } : E('debe ser sí o no');
    case 'hora': return typeof v === 'string' && CF_RE_HORA.test(v) ? { valor: v } : E('hora inválida (HH:MM)');
    case 'color': return typeof v === 'string' && /^#[0-9a-fA-F]{6}$/.test(v) ? { valor: v.toLowerCase() } : E('color inválido');
    case 'fecha': return esFecha(v) ? { valor: v } : E('fecha inválida (AAAA-MM-DD)');
    case 'mesdia': return cfEsMesDia(v) ? { valor: v } : E('use MM-DD (por ejemplo 03-15)');
    case 'fechaflex':
      if (vacio && c.opc) return { valor: '' };
      return cfEsMesDia(v) || esFecha(v) ? { valor: v } : E('use MM-DD (cada año) o AAAA-MM-DD');
    case 'lista': {
      if (vacio && c.opc) return { valor: '' };
      return opcionesDe(c, ctx).indexOf(v) >= 0 ? { valor: v } : E('opción no válida');
    }
    case 'rol': {
      if (vacio && c.opc) return { valor: '' };
      return opcionesDe(c, ctx).indexOf(v) >= 0 ? { valor: v } : E('rol no válido');
    }
    case 'ruta': {
      if (typeof v !== 'string' || !/^[a-z0-9/_-]{1,60}$/.test(v)) return E('pantalla no válida');
      if (ctx && ctx.rutas && ctx.rutas.indexOf(v) < 0) return E('la pantalla “' + v + '” no existe');
      return { valor: v };
    }
    case 'ref':
      if (vacio) return c.opc || !c.req ? { valor: '' } : E('es obligatorio');
      return typeof v === 'string' && CF_RE_ID.test(v) ? { valor: v } : E('referencia inválida');
    case 'imagen':
      if (vacio) return { valor: '' };
      if (typeof v !== 'string' || !CF_RE_IMAGEN.test(v)) return E('debe ser una imagen PNG, JPG o WEBP');
      return v.length > MAX_LOGO ? E('la imagen es demasiado grande') : { valor: v };
    case 'etiquetas': {
      if (!Array.isArray(v)) return E('debe ser una lista');
      if (v.length > (c.max || 50)) return E('máximo ' + (c.max || 50) + ' elementos');
      const vistos = {}, out = [];
      for (const x of v) {
        if (typeof x !== 'string') return E('elemento inválido');
        const t = x.trim();
        if (!t) continue;
        if (t.length > (c.maxLen || 60)) return E('“' + t.slice(0, 20) + '…” es demasiado largo');
        if (c.correo && !CF_RE_CORREO.test(t)) return E('“' + t + '” no es un correo válido');
        const kk = t.toLowerCase();
        if (vistos[kk]) return E('“' + t + '” está repetido');
        vistos[kk] = true; out.push(t);
      }
      return { valor: out };
    }
    case 'multi': {
      if (!Array.isArray(v)) return E('debe ser una lista');
      const op = c.de ? null : opcionesDe(c, ctx), out = [];
      for (const x of v) {
        if (typeof x !== 'string' || (op ? op.indexOf(x) < 0 : !CF_RE_ID.test(x))) return E('opción no válida');
        if (out.indexOf(x) < 0) out.push(x);
      }
      return { valor: out };
    }
    case 'modulos': {
      if (!Array.isArray(v)) return E('debe ser una lista');
      for (const x of v) if (typeof x !== 'string' || (ctx && ctx.modulos && ctx.modulos.indexOf(x) < 0)) return E('módulo desconocido: ' + x);
      return { valor: v.filter((x, i) => v.indexOf(x) === i) };
    }
    case 'menu': {
      if (!Array.isArray(v) || v.length > 200) return E('lista inválida');
      for (const x of v) if (typeof x !== 'string' || !/^[a-z0-9/_-]{1,60}$/.test(x)) return E('pantalla no válida');
      return { valor: v.filter((x, i) => v.indexOf(x) === i) };
    }
    case 'matriz': {
      if (!v || typeof v !== 'object' || Array.isArray(v)) return E('debe ser un conjunto de permisos');
      const out = {};
      for (const k of Object.keys(v)) {
        if (ctx && ctx.modulos && ctx.modulos.indexOf(k) < 0) return E('módulo desconocido: ' + k);
        if (!NIVELES_PERMISO[v[k]]) return E('nivel de acceso no válido');
        out[k] = v[k];
      }
      return { valor: out };
    }
    case 'tabla': return validarTabla(c, v, ctx, et);
  }
  return E('tipo desconocido');
}

function validarTabla(c, v, ctx, et) {
  if (!Array.isArray(v)) return { error: et + ': debe ser una lista' };
  if (v.length > (c.max || 200)) return { error: et + ': máximo ' + (c.max || 200) + ' filas' };
  if (c.min && v.length < c.min) return { error: et + ': debe tener al menos ' + c.min + (c.min === 1 ? ' fila' : ' filas') };
  const out = [], ids = {}, claves = {};
  for (let i = 0; i < v.length; i++) {
    const f = v[i];
    const pre = et + ' (fila ' + (i + 1) + ')';
    if (!f || typeof f !== 'object' || Array.isArray(f)) return { error: pre + ': fila inválida' };
    const fila = { id: typeof f.id === 'string' && f.id ? f.id : uid() };
    if (!CF_RE_ID.test(fila.id)) return { error: pre + ': identificador inválido' };
    if (ids[fila.id]) return { error: pre + ': identificador repetido' };
    ids[fila.id] = true;
    for (const k of Object.keys(f)) if (k !== 'id' && !c.cols.some((x) => x.k === k)) return { error: pre + ': campo desconocido “' + k + '”' };
    for (const col of c.cols) {
      const r = validarValor(col, f[col.k] === undefined ? cfCopia(col.def) : f[col.k], ctx, pre + ' › ' + col.et);
      if (r.error) return r;
      fila[col.k] = r.valor;
    }
    if (c.unico) {
      const llave = c.unico.map((k) => String(fila[k]).trim().toLowerCase()).join('|');
      if (c.unico.every((k) => fila[k] !== '' && fila[k] !== null) && claves[llave]) return { error: pre + ': ya existe otra fila con ' + c.unico.map((k) => c.cols.find((x) => x.k === k).et.toLowerCase()).join(' + ') + ' igual' };
      claves[llave] = true;
    }
    out.push(fila);
  }
  return { valor: out };
}

// Etiqueta legible de una fila (para listas desplegables y mensajes).
function etiquetaFila(campoTabla, fila) {
  const k = (campoTabla.resumen && campoTabla.resumen[0]) || 'nombre';
  return fila && fila[k] !== undefined ? String(fila[k]) : '';
}

// ¿Qué filas de otras tablas usan esta fila? [{ tabla: 'grados', etiqueta: 'grado', n }]
function usosDeFila(tipada, tablaClave, id) {
  const usos = [];
  for (const k of CONFIG_ORDEN) {
    const c = CONFIG_CAMPOS[k];
    if (c.t !== 'tabla') continue;
    for (const col of c.cols) {
      if (col.de !== tablaClave) continue;
      const n = (tipada[k] || []).filter((f) => (col.t === 'multi' ? (f[col.k] || []).indexOf(id) >= 0 : f[col.k] === id)).length;
      if (n) usos.push({ tabla: k, etiqueta: c.et, n });
    }
  }
  return usos;
}

// Reglas que cruzan varias opciones. `t` = configuración completa ya validada por campo.
function validarCruzado(t, ctx) {
  const errores = [];
  const err = (k, m) => errores.push({ k, mensaje: m });
  const ids = (k) => (t[k] || []).map((f) => f.id);
  // referencias
  for (const k of CONFIG_ORDEN) {
    const c = CONFIG_CAMPOS[k];
    if (c.t !== 'tabla') continue;
    (t[k] || []).forEach((f, i) => {
      for (const col of c.cols) {
        if (!col.de) continue;
        const validos = ids(col.de);
        const vals = col.t === 'multi' ? f[col.k] : (f[col.k] ? [f[col.k]] : []);
        for (const x of vals) if (validos.indexOf(x) < 0) err(k, c.et + ' (fila ' + (i + 1) + ') › ' + col.et + ': ya no existe en “' + CONFIG_CAMPOS[col.de].et + '”');
        if (col.req && !f[col.k] && col.t === 'ref') err(k, c.et + ' (fila ' + (i + 1) + ') › ' + col.et + ': es obligatorio');
      }
    });
  }
  (t.turnos || []).forEach((f) => { if (CF_RE_HORA.test(f.entrada) && CF_RE_HORA.test(f.salida) && f.entrada >= f.salida) err('turnos', 'Turno “' + f.nombre + '”: la entrada debe ser antes de la salida'); });
  (t.bloques || []).forEach((f) => { if (f.inicio >= f.fin) err('bloques', 'Bloque “' + f.nombre + '”: el inicio debe ser antes del fin'); });
  (t.vigilancia || []).forEach((f) => { if (f.inicio >= f.fin) err('vigilancia', 'Vigilancia “' + f.nombre + '”: el inicio debe ser antes del fin'); });
  (t.feriados || []).forEach((f) => { if (f.hasta && esFecha(f.fecha) && esFecha(f.hasta) && f.hasta < f.fecha) err('feriados', '“' + f.nombre + '”: la fecha final es anterior a la inicial'); });
  (t.cuotas || []).forEach((f) => { if (!f.monto) err('cuotas', 'Cuota “' + f.nombre + '”: el monto debe ser mayor que cero'); });
  (t.descuentos || []).forEach((f) => {
    if ((f.pct > 0) === (f.monto > 0)) err('descuentos', 'Descuento “' + f.nombre + '”: indique el porcentaje o el monto fijo, no ambos ni ninguno');
  });
  const ap = (t.aprobaciones_egreso || []).slice().sort((a, b) => a.desde - b.desde);
  for (let i = 0; i < ap.length; i++) {
    if (ap[i].hasta && ap[i].hasta <= ap[i].desde) err('aprobaciones_egreso', 'Aprobaciones: “hasta” debe ser mayor que “desde”');
    if (i && (!ap[i - 1].hasta || ap[i - 1].hasta > ap[i].desde)) err('aprobaciones_egreso', 'Aprobaciones: los rangos de monto se traslapan');
  }
  for (const [k, vars, et] of [['recibo_formato', VARIABLES_RECIBO, 'Formato del recibo'], ['inv_codigo_formato', VARIABLES_CODIGO_BIEN, 'Formato del código de bienes']]) {
    const usadas = variablesEn(t[k]);
    if (usadas.indexOf('N') < 0) err(k, et + ' debe incluir {N} (el correlativo)');
    const mala = usadas.find((x) => vars.indexOf(x) < 0);
    if (mala) err(k, et + ': variable desconocida {' + mala + '}');
  }
  (t.plantillas_textos || []).forEach((f) => {
    const permitidas = VARIABLES_BASE.concat(VARIABLES_DOC[f.tipo] || []);
    const mala = variablesEn(f.texto).find((x) => permitidas.indexOf(x) < 0);
    if (mala) err('plantillas_textos', 'Plantilla “' + f.nombre + '”: la variable {' + mala + '} no existe para “' + f.tipo + '”. Disponibles: ' + permitidas.map((x) => '{' + x + '}').join(' '));
  });
  (t.firmas || []).forEach((f) => {
    const mala = variablesEn(f.cargo + ' ' + f.nombre).find((x) => VARIABLES_BASE.indexOf(x) < 0);
    if (mala) err('firmas', 'Firma “' + f.cargo + '”: variable desconocida {' + mala + '}');
  });
  const base = CONFIG_CAMPOS.expediente_campos.def.map((f) => f.id);
  const hay = ids('expediente_campos');
  if (base.some((x) => hay.indexOf(x) < 0)) err('expediente_campos', 'Los campos base del expediente no se pueden eliminar (puede ocultarlos).');
  (t.expediente_campos || []).forEach((f) => { if (f.tipo === 'Lista' && !String(f.opciones).trim()) err('expediente_campos', 'Campo “' + f.nombre + '”: escriba las opciones de la lista'); });
  (t.roles_personalizados || []).forEach((f) => {
    if (ROLES.some((r) => r.toLowerCase() === f.nombre.toLowerCase())) err('roles_personalizados', 'El rol “' + f.nombre + '” ya existe de fábrica: use otro nombre');
  });
  if (t.periodos && (t.periodos.length > 0) && t.periodo_tipo !== 'Personalizado') {
    const m = /\((\d) períodos\)/.exec(t.periodo_tipo);
    if (m && Number(m[1]) !== t.periodos.length) err('periodos', 'Con “' + t.periodo_tipo + '” se esperan ' + m[1] + ' períodos; elija “Personalizado” para otra cantidad');
  }
  return errores;
}

// Valida cambios sobre la configuración actual (`actual`, completa y tipada).
// `cambios`: { clave: valor tipado }. Devuelve { errores: [{k, mensaje}], config } con la configuración resultante normalizada.
function validarConfig(actual, cambios, ctx) {
  const errores = [];
  const nueva = Object.assign({}, actual);
  const roles = [];
  const mezcla = Object.assign({}, actual, cambios);
  const rp = validarValor(CONFIG_CAMPOS.roles_personalizados, mezcla.roles_personalizados, { modulos: ctx && ctx.modulos, roles: [] }, 'Roles propios');
  if (!rp.error) for (const f of rp.valor) roles.push(f.nombre);
  const cx = { modulos: ctx && ctx.modulos, rutas: ctx && ctx.rutas, roles };
  for (const k of Object.keys(cambios)) {
    const c = CONFIG_CAMPOS[k];
    if (!c) { errores.push({ k, mensaje: 'Opción desconocida: ' + k }); continue; }
    if (c.servidor) continue;   // la maneja el servidor
    const r = validarValor(c, cambios[k], cx, c.et);
    if (r.error) errores.push({ k, mensaje: r.error }); else nueva[k] = r.valor;
  }
  if (errores.length) return { errores, config: nueva };
  // opciones que dependen de roles propios o de otras opciones se vuelven a validar con la configuración final
  for (const k of CONFIG_ORDEN) {
    const c = CONFIG_CAMPOS[k];
    if (c.servidor || cambios[k] !== undefined) continue;
    if (c.t === 'rol' || c.t === 'tabla') { const r = validarValor(c, nueva[k], cx, c.et); if (r.error) errores.push({ k, mensaje: r.error }); }
  }
  errores.push(...validarCruzado(nueva, cx));
  const textos = configATextos(nueva);
  for (const k of Object.keys(textos)) if (textos[k].length > MAX_TEXTO_CONFIG) errores.push({ k, mensaje: CONFIG_CAMPOS[k].et + ': tiene demasiados datos (reduzca filas o texto)' });
  return { errores, config: nueva };
}

// Qué cambió entre dos configuraciones: [{ k, et, antes, despues }] con resúmenes cortos para la bitácora.
function resumenValor(c, v) {
  if (c.t === 'tabla') {
    const n = (v || []).length, k = (c.resumen && c.resumen[0]) || 'nombre';
    const nombres = (v || []).slice(0, 3).map((f) => String(f[k] === undefined ? '' : f[k]).slice(0, 25)).filter(Boolean);
    return n + (n === 1 ? ' fila' : ' filas') + (nombres.length && c.cols.some((x) => x.k === k && x.t !== 'ref') ? ' (' + nombres.join(', ') + (n > 3 ? '…' : '') + ')' : '');
  }
  if (c.t === 'imagen') return v ? 'imagen cargada' : 'sin imagen';
  if (c.t === 'modulos') return (v || []).length ? (v || []).length + ' desactivados' : 'todos activos';
  if (Array.isArray(v)) return v.join(', ').slice(0, 80);
  if (typeof v === 'string') return v.length > 80 ? v.slice(0, 80) + '…' : v;
  return String(v);
}
function diffConfig(antes, despues) {
  const out = [];
  for (const k of CONFIG_ORDEN) {
    const c = CONFIG_CAMPOS[k];
    if (c.servidor) continue;
    if (JSON.stringify(antes[k]) !== JSON.stringify(despues[k])) out.push({ k, et: c.et, grupo: c.grupo || 'interno', antes: resumenValor(c, antes[k]), despues: resumenValor(c, despues[k]) });
  }
  return out;
}

// Parte de la configuración que cambia el comportamiento compartido (permisos, módulos, formato).
function plantillaDe(t) {
  const roles = {};
  for (const f of t.roles_personalizados || []) roles[f.nombre] = { b: f.base, m: Object.assign({}, f.permisos) };
  const apagados = {};
  for (const k of t.modulos_off || []) apagados[k] = true;
  const sep = { '1,234.50': [',', '.'], '1.234,50': ['.', ','], '1 234,50': [' ', ','] }[t.formato_numero] || [',', '.'];
  return {
    roles, apagados,
    formato: { simbolo: t.moneda_simbolo, pos: t.moneda_posicion === 'Después del monto' ? 'despues' : 'antes', miles: sep[0], decimal: sep[1] },
    fecha: t.formato_fecha,
  };
}

// ===== compartido/reglas-personal.js =====
// Reglas del personal docente: permisos, saldos, llegadas tardías, alertas y estadísticas.
// Son funciones puras (reciben listas de filas y devuelven resultados). El servidor las usa para decidir qué se
// acepta y la web para avisar al instante; así los dos siempre aplican la misma regla.


const TURNOS = ['Matutino', 'Vespertino'];
const PARTIDAS = ['SB', 'SS', 'HC', 'INT'];
const PARTIDA_NOMBRE = { SB: 'Sueldo base', SS: 'Sobresueldo', HC: 'Hora clase', INT: 'Interino' };
const DIAS_NOMBRE = ['Domingo', 'Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes', 'Sábado'];
const MESES_NOMBRE = ['Enero', 'Febrero', 'Marzo', 'Abril', 'Mayo', 'Junio', 'Julio', 'Agosto', 'Septiembre', 'Octubre', 'Noviembre', 'Diciembre'];
const TIPOS_ASISTENCIA = ['Llegada tardía', 'Salida temprana', 'Inasistencia'];
const NOMBRAMIENTOS = ['Propietario (planta)', 'Interino', 'Hora clase', 'Contrato', 'Otro'];

// Tipos de permiso que el sistema crea la primera vez (después se editan en Configuración de personal).
const TIPOS_PERMISO_BASE = [
  { codigo: 'PER', nombre: 'Motivos personales', limite_dias: 5, color: '#2a78d6' },
  { codigo: 'MIS', nombre: 'Misión oficial (RH7)', limite_dias: 0, color: '#eb6834' },
  { codigo: 'ENF', nombre: 'Enfermedad', limite_dias: 15, color: '#1baf7a' },
  { codigo: 'DUE', nombre: 'Enfermedad de pariente o duelo', limite_dias: 20, color: '#eda100' },
  { codigo: 'INC', nombre: 'Incapacidad (certificado ISSS)', limite_dias: 90, color: '#e87ba4' },
];

// ---------------------------------------------------------------- configuración
// La configuración de la escuela se guarda como texto; aquí se convierte a valores usables.
function configPersonal(c) {
  c = c || {};
  const num = (v, d) => { const t = String(v === undefined || v === null ? '' : v).trim().replace(',', '.'); const x = Number(t); return t !== '' && Number.isFinite(x) && x >= 0 ? x : d; };
  const hora = (v, d) => (/^\d{2}:\d{2}$/.test(String(v || '')) ? String(v) : d);
  const turno = (p, e, s, cargo) => ({ entrada: hora(c[p + '_entrada'], e), salida: hora(c[p + '_salida'], s), subdirector: String(c[p + '_subdirector'] || ''), cargo: String(c[p + '_cargo'] || cargo) });
  return {
    jornadaMin: Math.max(30, Math.round(num(c.personal_jornada_horas, 5) * 60)),
    toleranciaMin: Math.round(num(c.personal_tolerancia_min, 0)),
    alertaSaldoDias: num(c.personal_alerta_saldo_dias, 1),
    alertaTardias: Math.max(1, Math.round(num(c.personal_alerta_tardias, 3))),
    saldoCompartido: String(c.personal_saldo_ambos || 'compartido') !== 'separado',
    turnos: { Matutino: turno('turno_mat', '07:00', '12:00', 'Subdirector(a)'), Vespertino: turno('turno_vesp', '13:00', '18:00', 'Subdirector(a)') },
    escuela: {
      nombre: String(c.escuela_nombre || ''), codigo: String(c.escuela_codigo || ''), direccion: String(c.escuela_direccion || ''), telefono: String(c.escuela_telefono || ''),
      distrito: String(c.escuela_distrito || ''), zona: String(c.escuela_zona || ''), municipio: String(c.escuela_municipio || ''), lugar: String(c.escuela_lugar || ''),
      director: String(c.director_nombre || ''), cargoDirector: String(c.director_cargo || 'Director(a)'),
    },
  };
}

// ---------------------------------------------------------------- tiempo de permisos (días, horas, minutos)
// Un "día" de permiso equivale a la jornada del docente (por defecto 5 horas = 300 minutos).
function tiempoAMin(d, h, m, jornadaMin) { return (Number(d) || 0) * jornadaMin + (Number(h) || 0) * 60 + (Number(m) || 0); }

function minATiempo(min, jornadaMin) {
  const neg = min < 0;
  let a = Math.abs(Math.round(min));
  const d = Math.floor(a / jornadaMin); a -= d * jornadaMin;
  const h = Math.floor(a / 60);
  return { d, h, m: a - h * 60, neg };
}

function formatoTiempo(min, jornadaMin, corto) {
  const x = minATiempo(min, jornadaMin);
  const s = [];
  if (x.d) s.push(x.d + (corto ? 'd' : x.d === 1 ? ' día' : ' días'));
  if (x.h) s.push(x.h + (corto ? 'h' : ' h'));
  if (x.m || !s.length) s.push(x.m + (corto ? 'm' : ' min'));
  return (x.neg ? '-' : '') + s.join(' ');
}

function formatoHM(min) { const t = Math.round(min); return Math.floor(t / 60) + ':' + String(t % 60).padStart(2, '0'); }

function fmtFecha(iso) { return /^\d{4}-\d\d-\d\d$/.test(iso || '') ? iso.slice(8) + '/' + iso.slice(5, 7) + '/' + iso.slice(0, 4) : String(iso || ''); }
function fechaLarga(iso) { return Number(iso.slice(8)) + ' de ' + MESES_NOMBRE[Number(iso.slice(5, 7)) - 1].toLowerCase() + ' de ' + iso.slice(0, 4); }
function anioDe(iso) { return Number(String(iso).slice(0, 4)); }

// ---------------------------------------------------------------- feriados y días hábiles
// Domingo de Pascua (algoritmo gregoriano anónimo).
function pascua(anio) {
  const a = anio % 19, b = Math.floor(anio / 100), c = anio % 100, d = Math.floor(b / 4), e = b % 4, f = Math.floor((b + 8) / 25), g = Math.floor((b - f + 1) / 3);
  const h = (19 * a + b - d - g + 15) % 30, i = Math.floor(c / 4), k = c % 4, l = (32 + 2 * e + 2 * i - h - k) % 7, m = Math.floor((a + 11 * h + 22 * l) / 451);
  const mes = Math.floor((h + l - 7 * m + 114) / 31), dia = ((h + l - 7 * m + 114) % 31) + 1;
  return anio + '-' + String(mes).padStart(2, '0') + '-' + String(dia).padStart(2, '0');
}

// Asuetos nacionales y escolares que el sistema propone para un año (el Director los ajusta en Configuración).
function feriadosPredeterminados(anio) {
  const p = pascua(anio);
  const f = (md, descripcion) => ({ fecha: anio + '-' + md, descripcion });
  return [
    f('01-01', 'Año Nuevo'),
    { fecha: sumarDias(p, -3), descripcion: 'Jueves Santo' }, { fecha: sumarDias(p, -2), descripcion: 'Viernes Santo' },
    f('05-01', 'Día del Trabajo'), f('06-17', 'Día del Padre'), f('06-22', 'Día del Maestro'),
    f('08-03', 'Fiestas agostinas'), f('08-04', 'Fiestas agostinas'), f('08-05', 'Fiestas agostinas'), f('08-06', 'Fiestas agostinas'),
    f('09-15', 'Día de la Independencia'), f('11-02', 'Día de los Difuntos'), f('12-25', 'Navidad'),
  ].sort((x, y) => (x.fecha < y.fecha ? -1 : 1));
}

function conjuntoFeriados(filas) {
  const s = new Set();
  for (const f of filas || []) if (!f._del && f.fecha) s.add(f.fecha);
  return s;
}

function esHabil(iso, feriados) { const w = diaSemana(iso); return w !== 0 && w !== 6 && !(feriados && feriados.has(iso)); }

function habilesEntre(ini, fin, feriados) {
  if (!ini || !fin || fin < ini) return 0;
  let n = 0;
  for (let d = ini; d <= fin; d = sumarDias(d, 1)) if (esHabil(d, feriados)) n++;
  return n;
}

// Cuenta la fecha inicial como el día 1 (si es hábil). Devuelve la fecha del día hábil número n.
function sumarHabiles(ini, n, feriados) {
  if (!(n >= 1) || n > 3650) return null;
  let d = ini, c = 0;
  for (let guarda = 0; guarda < 8000; guarda++) {
    if (esHabil(d, feriados)) { c++; if (c === n) return d; }
    d = sumarDias(d, 1);
  }
  return null;
}

// ---------------------------------------------------------------- horario del docente
function horarioDe(plaza) {
  if (!plaza || !plaza.horario) return null;
  try { const o = JSON.parse(plaza.horario); return o && typeof o === 'object' ? o : null; } catch (e) { return null; }
}
function tieneHorarioPropio(plaza) { return !!horarioDe(plaza); }

// Bloques [[entrada, salida], …] que el docente trabaja ese día. Sin horario propio: el horario oficial del turno de lunes a viernes.
function bloquesDelDia(plaza, cfg, iso, feriados) {
  if (feriados && feriados.has(iso)) return [];
  const w = diaSemana(iso);
  const h = horarioDe(plaza);
  if (h) return (h[w] || []).map((b) => [b[0], b[1]]);
  const t = cfg.turnos[plaza && plaza.turno] || cfg.turnos.Matutino;
  return w >= 1 && w <= 5 ? [[t.entrada, t.salida]] : [];
}

function minutosBloques(bl) { let m = 0; for (const b of bl) m += Math.max(0, horaAMin(b[1]) - horaAMin(b[0])); return m; }

function minutosSemana(plaza) {
  const h = horarioDe(plaza);
  if (!h) return null;
  let m = 0;
  for (let w = 1; w <= 6; w++) m += minutosBloques(h[w] || []);
  return m;
}

function textoHorario(plaza, cfg) {
  const t = cfg.turnos[plaza.turno] || cfg.turnos.Matutino;
  const h = horarioDe(plaza);
  if (!h) return 'Turno completo · L–V ' + t.entrada + '–' + t.salida;
  const n = ['', 'L', 'M', 'Mi', 'J', 'V', 'S'];
  const dias = [];
  for (let w = 1; w <= 6; w++) if (h[w] && h[w].length) dias.push(n[w] + ' ' + h[w].map((b) => b[0] + '–' + b[1]).join(', '));
  return dias.join(' · ') + ' · ' + formatoHM(minutosSemana(plaza)) + ' h/sem';
}

// Minutos que el docente tenía programados entre dos fechas (sin contar feriados).
function minutosProgramados(plaza, cfg, ini, fin, feriados) {
  if (!ini || !fin || fin < ini) return 0;
  let m = 0;
  for (let d = ini; d <= fin; d = sumarDias(d, 1)) m += minutosBloques(bloquesDelDia(plaza, cfg, d, feriados));
  return m;
}

function laboraEseDia(plaza, cfg, iso, feriados) { return bloquesDelDia(plaza, cfg, iso, feriados).length > 0; }

// Hora de entrada que le toca ese día (para comparar la llegada). null si no labora.
function entradaDelDia(plaza, cfg, iso, feriados) {
  const b = bloquesDelDia(plaza, cfg, iso, feriados);
  return b.length ? b[0][0] : null;
}

// Minutos de retraso (0 si llegó dentro de la tolerancia).
function minutosTarde(hora, entrada, toleranciaMin) {
  const h = horaAMin(hora), e = horaAMin(entrada);
  if (h === null || e === null) return 0;
  const diff = h - e;
  return diff > (toleranciaMin || 0) ? diff : 0;
}

// Minutos que faltaron para terminar su jornada ese día.
function minutosSalidaTemprana(hora, plaza, cfg, iso, feriados) {
  const b = bloquesDelDia(plaza, cfg, iso, feriados);
  if (!b.length) return 0;
  const fin = horaAMin(b[b.length - 1][1]), h = horaAMin(hora);
  if (fin === null || h === null) return 0;
  return fin > h ? fin - h : 0;
}

// ---------------------------------------------------------------- plazas, saldos
function plazasDe(plazas, docenteId, soloActivas) {
  return (plazas || []).filter((p) => !p._del && p.docente === docenteId && (!soloActivas || p.estado !== 'Inactiva'));
}
function turnosDe(plazas, docenteId) { return plazasDe(plazas, docenteId, true).map((p) => p.turno); }
function jornadaDePlaza(plaza, cfg) { return plaza && plaza.jornada_min > 0 ? plaza.jornada_min : cfg.jornadaMin; }

// Jornada con que se expresa el saldo: si el docente labora en ambos turnos y el saldo es compartido, suma las dos jornadas.
function jornadaSaldo(docenteId, plazas, cfg, turno) {
  const act = plazasDe(plazas, docenteId, true);
  if (cfg.saldoCompartido && act.length > 1) return act.reduce((a, p) => a + jornadaDePlaza(p, cfg), 0);
  const p = act.find((x) => x.turno === turno) || act[0];
  return jornadaDePlaza(p, cfg);
}

// Minutos de un permiso. Usa la jornada que tenía el docente al registrarlo (jornada_min); si falta, la actual.
function minutosPermiso(p, jornadaFallback) {
  return tiempoAMin(p.dias, p.horas, p.minutos, p.jornada_min > 0 ? p.jornada_min : jornadaFallback);
}

function tipoDe(tipos, id) { return (tipos || []).find((t) => t._id === id) || null; }

// Saldo por tipo de permiso de un docente en un año. `hasta` (inclusive) calcula el saldo a una fecha;
// `excluirId` ignora un permiso (al editarlo); `extra` suma permisos aún no guardados.
function saldosDocente({ docenteId, anio, permisos, tipos, plazas, cfg, turno, hasta, excluirId, extra }) {
  const J = jornadaSaldo(docenteId, plazas, cfg, turno);
  const y0 = anio + '-01-01', y1 = hasta || anio + '-12-31';
  const res = {};
  for (const t of tipos || []) res[t._id] = { tipo: t, lim: t.limite_dias > 0 ? t.limite_dias * J : 0, usado: 0, cuenta: 0 };
  const sumar = (p) => {
    const r = res[p.tipo];
    if (!r) return;
    const pl = plazasDe(plazas, docenteId).find((x) => x.turno === p.turno);
    r.usado += minutosPermiso(p, jornadaDePlaza(pl, cfg));
    r.cuenta++;
  };
  for (const p of permisos || []) {
    if (p._del || p.docente !== docenteId || p._id === excluirId || p.inicio < y0 || p.inicio > y1) continue;
    if (!cfg.saldoCompartido && turno && p.turno !== turno) continue;
    sumar(p);
  }
  for (const p of extra || []) sumar(p);
  for (const k in res) { const r = res[k]; r.saldo = r.lim ? r.lim - r.usado : null; r.pct = r.lim ? Math.min(100, Math.max(0, (r.usado / r.lim) * 100)) : 0; }
  return { jornada: J, tipos: res };
}

// ---------------------------------------------------------------- validación de un permiso
// Devuelve { errores, avisos, derivados }. Los errores impiden guardar; los avisos solo informan.
function reglasPermiso({ fila, nuevo, permisos, docentes, plazas, tipos, feriados, cfg, anio }) {
  const errores = [], avisos = [];
  const doc = (docentes || []).find((d) => d._id === fila.docente && !d._del);
  const tipo = tipoDe(tipos, fila.tipo);
  if (!doc) errores.push('El docente no existe.');
  else if (nuevo && doc.estado === 'Inactivo') errores.push(doc.nombre + ' está deshabilitado: no se pueden registrar permisos nuevos.');
  if (!tipo) errores.push('El tipo de permiso no existe.');
  else if (nuevo && tipo.estado === 'Inactivo') errores.push('El tipo de permiso “' + tipo.nombre + '” está inactivo.');
  const plaza = doc ? plazasDe(plazas, doc._id, true).find((p) => p.turno === fila.turno) : null;
  if (doc && !plaza) errores.push(doc.nombre + ' no tiene plaza activa en el turno ' + fila.turno + '.');
  if (!fila.inicio || !fila.fin) errores.push('Indique la fecha de inicio y la de fin.');
  else {
    if (fila.fin < fila.inicio) errores.push('La fecha de fin es anterior a la de inicio.');
    if (anioDe(fila.inicio) !== anio) errores.push('La fecha de inicio es de ' + anioDe(fila.inicio) + ' y se está trabajando el año ' + anio + '. Cambie el año de trabajo.');
  }
  const jornada = jornadaDePlaza(plaza, cfg);
  const dur = tiempoAMin(fila.dias, fila.horas, fila.minutos, fila.jornada_min > 0 ? fila.jornada_min : jornada);
  if (!(dur > 0)) errores.push('Indique la duración del permiso (días, horas o minutos).');
  if (fila.inicio && fila.fin && fila.fin >= fila.inicio && fila.dias > diasEntre(fila.inicio, fila.fin) + 1) errores.push('Los días del permiso (' + fila.dias + ') superan el rango de fechas.');

  const otros = (permisos || []).filter((p) => !p._del && p.docente === fila.docente && p._id !== fila._id);
  if (fila.inicio && fila.fin && fila.fin >= fila.inicio) {
    for (const o of otros) {
      if (o.fin < fila.inicio || o.inicio > fila.fin) continue;
      const nom = (tipoDe(tipos, o.tipo) || {}).nombre || 'permiso';
      if (fila.inicio !== fila.fin || o.inicio !== o.fin) errores.push('Ya tiene un permiso en esas fechas (' + nom + ' del ' + fmtFecha(o.inicio) + (o.fin !== o.inicio ? ' al ' + fmtFecha(o.fin) : '') + ').');
      else avisos.push('Ese día ya tiene otro permiso (' + nom + '); verifique que no se repita.');
    }
  }
  if (fila.id_permiso) {
    const dup = otros.find((o) => o.id_permiso === fila.id_permiso);
    if (dup) errores.push('El ID de permiso ' + fila.id_permiso + ' ya está registrado para este docente.');
  }
  if (tipo && tipo.limite_dias > 0 && dur > 0 && doc) {
    const s = saldosDocente({ docenteId: doc._id, anio, permisos, tipos, plazas, cfg, turno: fila.turno, excluirId: fila._id }).tipos[tipo._id];
    if (s && s.usado + dur > s.lim) {
      const J = jornadaSaldo(doc._id, plazas, cfg, fila.turno);
      errores.push('Excede el límite anual de «' + tipo.nombre + '» (' + tipo.limite_dias + ' días). Disponible: ' + formatoTiempo(Math.max(0, s.lim - s.usado), J) + '; este permiso: ' + formatoTiempo(dur, J) + '. El excedente corresponde a descuento y no se registra aquí.');
    }
  }
  if (fila.inicio) {
    const w = diaSemana(fila.inicio);
    if (plaza && tieneHorarioPropio(plaza) && !laboraEseDia(plaza, cfg, fila.inicio, feriados)) avisos.push('Según su horario, no labora el ' + DIAS_NOMBRE[w].toLowerCase() + ' ' + fmtFecha(fila.inicio) + '.');
    else if (w === 0 || w === 6) avisos.push('La fecha de inicio cae en fin de semana.');
    if (feriados && feriados.has(fila.inicio)) avisos.push('La fecha de inicio es feriado.');
  }
  if (fila.inicio === fila.fin && !(fila.dias > 0) && dur > jornada) avisos.push('La duración supera una jornada completa (' + formatoTiempo(jornada, jornada) + '); exprésela en días.');
  return { errores, avisos, derivados: { jornada_min: fila.jornada_min > 0 ? fila.jornada_min : jornada } };
}

// ---------------------------------------------------------------- validación de llegadas tardías / salidas / inasistencias
function reglasAsistencia({ fila, nuevo, docentes, plazas, permisos, cfg, feriados, anio, hoy }) {
  const errores = [], avisos = [];
  const derivados = { minutos: fila.minutos || 0, hora: fila.hora || '' };
  const doc = (docentes || []).find((d) => d._id === fila.docente && !d._del);
  if (!doc) errores.push('El docente no existe.');
  else if (nuevo && doc.estado === 'Inactivo') errores.push(doc.nombre + ' está deshabilitado.');
  const plaza = doc ? plazasDe(plazas, doc._id, true).find((p) => p.turno === fila.turno) : null;
  if (doc && !plaza) errores.push(doc.nombre + ' no tiene plaza activa en el turno ' + fila.turno + '.');
  if (fila.fecha) {
    if (anioDe(fila.fecha) !== anio) errores.push('La fecha es de ' + anioDe(fila.fecha) + ' y se está trabajando el año ' + anio + '.');
    if (hoy && fila.fecha > hoy) errores.push('No se puede registrar una fecha futura.');
  }
  if (fila.tipo === 'Inasistencia') { derivados.minutos = 0; derivados.hora = ''; }
  else if (fila.tipo === 'Llegada tardía') {
    if (fila.hora && plaza && fila.fecha) {
      const entrada = entradaDelDia(plaza, cfg, fila.fecha, feriados) || cfg.turnos[fila.turno].entrada;
      derivados.minutos = minutosTarde(fila.hora, entrada, cfg.toleranciaMin);
      if (derivados.minutos <= 0) errores.push('Llegó a las ' + fila.hora + ' y su entrada es ' + entrada + (cfg.toleranciaMin ? ' (tolerancia de ' + cfg.toleranciaMin + ' min)' : '') + ': no es llegada tardía.');
    } else if (!(fila.minutos > 0)) errores.push('Indique la hora de llegada o los minutos de retraso.');
  } else if (fila.tipo === 'Salida temprana') {
    if (fila.hora && plaza && fila.fecha) {
      derivados.minutos = minutosSalidaTemprana(fila.hora, plaza, cfg, fila.fecha, feriados);
      if (derivados.minutos <= 0) errores.push('Salió a las ' + fila.hora + ', no antes de terminar su jornada.');
    } else if (!(fila.minutos > 0)) errores.push('Indique la hora de salida o los minutos que faltaron.');
  }
  if (derivados.minutos > 720) errores.push('Los minutos no pueden pasar de 720.');
  if (plaza && fila.fecha && !laboraEseDia(plaza, cfg, fila.fecha, feriados)) avisos.push('Según su horario, ese día no labora o es feriado.');
  if (doc && fila.fecha) {
    const p = (permisos || []).find((x) => !x._del && x.docente === doc._id && x.inicio <= fila.fecha && x.fin >= fila.fecha);
    if (p && fila.tipo === 'Inasistencia') avisos.push('Ese día tiene un permiso registrado.');
  }
  return { errores, avisos, derivados };
}

// ---------------------------------------------------------------- expediente
const EXP_CLASES_DOC = ['DUI', 'Título', 'Nombramiento / acuerdo', 'Constancia', 'Escalafón', 'Contrato', 'Certificado de salud', 'Solvencias', 'Evaluación', 'Otro'];
const EXP_CLASES_HIST = ['Ingreso al magisterio', 'Ingreso al centro', 'Traslado', 'Cambio de nombramiento', 'Ascenso / cambio de categoría', 'Interinato cubierto', 'Licencia', 'Permuta', 'Reconocimiento', 'Sanción / amonestación', 'Otro'];
const EXP_NIVELES = ['Bachillerato', 'Técnico', 'Profesorado', 'Licenciatura', 'Ingeniería', 'Especialidad', 'Maestría', 'Doctorado', 'Otro'];

function diasHasta(fecha, hoy) { return diasEntre(hoy, fecha); }

// Próximo cumpleaños: { dias, fecha, edad } (dias = 0 si es hoy).
function proximoCumple(nacimiento, hoy) {
  if (!nacimiento) return null;
  const y = anioDe(hoy);
  const en = (anio) => {
    let md = nacimiento.slice(5);
    if (md === '02-29' && !((anio % 4 === 0 && anio % 100 !== 0) || anio % 400 === 0)) md = '02-28';
    return anio + '-' + md;
  };
  let f = en(y);
  if (f < hoy) f = en(y + 1);
  return { dias: diasEntre(hoy, f), fecha: f, edad: anioDe(f) - anioDe(nacimiento) };
}

// Lista de verificación de qué le falta al expediente de un docente.
function revisionExpediente(docente, exp, items) {
  exp = exp || {};
  const mios = (items || []).filter((i) => !i._del);
  const tiene = (tipo, clase) => mios.some((i) => i.tipo === tipo && (!clase || i.clase === clase) && (i.enlace || i.sin_archivo));
  const checks = [
    ['DUI registrado', !!exp.dui], ['Teléfono', !!docente.telefono], ['Correo', !!docente.correo], ['Fecha de nacimiento', !!exp.nacimiento], ['Dirección', !!exp.direccion],
    ['Contacto de emergencia', !!exp.emergencia_telefono], ['Escalafón', !!(exp.esc_nivel || exp.esc_categoria || exp.esc_numero)], ['NUP (AFP o INPEP)', !!exp.nup],
    ['Afiliación al ISSS', !!exp.isss], ['Título registrado', mios.some((i) => i.tipo === 'Título')],
    ['Copia del DUI', tiene('Documento', 'DUI')], ['Copia del título', tiene('Documento', 'Título') || tiene('Título')], ['Nombramiento o contrato', tiene('Documento', 'Nombramiento / acuerdo') || tiene('Documento', 'Contrato')],
  ];
  const ok = checks.filter((c) => c[1]).length;
  return { checks, ok, total: checks.length, pct: Math.round((ok / checks.length) * 100) };
}

// ---------------------------------------------------------------- alertas del personal
// nivel: 'bad' (urgente), 'warn' (atención), 'ok' (informativo, p. ej. cumpleaños).
function alertasPersonal({ hoy, docentes, plazas, permisos, asistencias, tipos, expedientes, items, cfg, anio, horizonte }) {
  const out = [];
  const H = horizonte || 30;
  const mes = hoy.slice(0, 7);
  const add = (nivel, d, texto, clase, dias) => out.push({ nivel, docente: d._id, nombre: d.nombre, texto, clase, dias: dias === undefined ? 0 : dias });
  const activos = (docentes || []).filter((d) => !d._del && d.estado !== 'Inactivo');
  for (const d of activos) {
    if (permisos) {
      const s = saldosDocente({ docenteId: d._id, anio, permisos, tipos, plazas, cfg, turno: turnosDe(plazas, d._id)[0] });
      for (const k in s.tipos) {
        const r = s.tipos[k];
        if (!r.lim || r.tipo.estado === 'Inactivo') continue;
        if (r.saldo <= 0) add('bad', d, 'Sin saldo de «' + r.tipo.nombre + '»', 'saldo');
        else if (r.saldo <= cfg.alertaSaldoDias * s.jornada && r.usado > 0) add('warn', d, 'Saldo bajo de «' + r.tipo.nombre + '»: ' + formatoTiempo(r.saldo, s.jornada, true), 'saldo');
      }
    }
    if (asistencias) {
      const mias = asistencias.filter((a) => !a._del && a.docente === d._id && a.fecha.slice(0, 7) === mes);
      const nt = mias.filter((a) => a.tipo === 'Llegada tardía').length;
      if (nt >= cfg.alertaTardias) add('warn', d, nt + ' llegadas tardías en ' + MESES_NOMBRE[Number(mes.slice(5)) - 1].toLowerCase(), 'tardias');
      const ni = mias.filter((a) => a.tipo === 'Inasistencia' && !a.justificada).length;
      if (ni) add('bad', d, ni + ' inasistencia(s) sin justificar en el mes', 'inasistencia');
    }
    if (d.vigencia) {
      const n = diasHasta(d.vigencia, hoy);
      if (n <= H) add(n < 0 ? 'bad' : 'warn', d, 'Nombramiento ' + (n < 0 ? 'venció el ' : 'vence el ') + fmtFecha(d.vigencia), 'nombramiento', n);
    }
    const exp = (expedientes || []).find((e) => !e._del && e.docente === d._id);
    if (exp && exp.nacimiento) {
      const c = proximoCumple(exp.nacimiento, hoy);
      if (c && c.dias <= 7) add('ok', d, c.dias === 0 ? '¡Cumple ' + c.edad + ' años hoy!' : 'Cumple ' + c.edad + ' años el ' + fmtFecha(c.fecha), 'cumple', c.dias);
    }
    for (const it of items || []) {
      if (it._del || it.docente !== d._id || !it.vence) continue;
      const n = diasHasta(it.vence, hoy);
      const lim = it.clase === 'Interinato cubierto' ? [-3, H] : [-3650, H];
      if (n < lim[0] || n > lim[1]) continue;
      const que = it.clase === 'Interinato cubierto' ? 'Interinato ' + (n < 0 ? 'terminó' : 'termina') : (it.tipo === 'Capacitación' ? 'Capacitación «' + it.nombre + '»' : (it.clase || it.tipo) + (it.nombre ? ' (' + it.nombre + ')' : '')) + (n < 0 ? ' venció' : ' vence');
      add(n < 0 ? 'bad' : 'warn', d, que + ' el ' + fmtFecha(it.vence), 'vencimiento', n);
    }
  }
  const peso = { bad: 0, warn: 1, ok: 2 };
  return out.sort((a, b) => peso[a.nivel] - peso[b.nivel] || a.dias - b.dias || a.nombre.localeCompare(b.nombre, 'es'));
}

// ---------------------------------------------------------------- estadísticas del año
function resumenAnual({ anio, permisos, asistencias, plazas, tipos, cfg, docentes }) {
  const porTipoMes = {};   // tipo -> 12 meses de minutos
  for (const t of tipos || []) porTipoMes[t._id] = new Array(12).fill(0);
  let permisosN = 0, permisosMin = 0;
  const conPermiso = new Set();
  for (const p of permisos || []) {
    if (p._del || anioDe(p.inicio) !== anio) continue;
    const pl = plazasDe(plazas, p.docente).find((x) => x.turno === p.turno);
    const m = minutosPermiso(p, jornadaDePlaza(pl, cfg));
    permisosN++; permisosMin += m; conPermiso.add(p.docente);
    if (porTipoMes[p.tipo]) porTipoMes[p.tipo][Number(p.inicio.slice(5, 7)) - 1] += m;
  }
  const tardiasMes = new Array(12).fill(0), minTardeDoc = {};
  let tardias = 0, minTarde = 0, inasist = 0, inasistSin = 0, salidas = 0;
  for (const a of asistencias || []) {
    if (a._del || anioDe(a.fecha) !== anio) continue;
    if (a.tipo === 'Inasistencia') { inasist++; if (!a.justificada) inasistSin++; }
    else if (a.tipo === 'Salida temprana') salidas++;
    else { tardias++; minTarde += a.minutos || 0; tardiasMes[Number(a.fecha.slice(5, 7)) - 1]++; minTardeDoc[a.docente] = (minTardeDoc[a.docente] || 0) + (a.minutos || 0); }
  }
  const nombre = (id) => ((docentes || []).find((d) => d._id === id) || {}).nombre || '—';
  const top = Object.keys(minTardeDoc).map((id) => ({ docente: id, nombre: nombre(id), minutos: minTardeDoc[id] })).sort((a, b) => b.minutos - a.minutos).slice(0, 10);
  const porTipo = (tipos || []).map((t) => ({ tipo: t, minutos: porTipoMes[t._id].reduce((a, b) => a + b, 0) })).filter((x) => x.minutos > 0);
  return { permisosN, permisosMin, docentesConPermiso: conPermiso.size, porTipoMes, porTipo, tardias, minTarde, tardiasMes, inasist, inasistSin, salidas, top };
}

function mesesDeAnio(anio) { return MESES_NOMBRE.map((n, i) => ({ n, desde: anio + '-' + String(i + 1).padStart(2, '0') + '-01', hasta: finDeMes(anio, i + 1) })); }
function hhmm(min) { return minAHora(min); }

// ===== compartido/reglas-academico.js =====
// Reglas de la carga académica, el horario, las aulas y las suplencias.
// Son funciones puras: el servidor las exige al guardar y la web las usa para avisar al instante y para generar horarios.



const GRADOS = ['Parvularia 4', 'Parvularia 5', 'Parvularia 6', '1.º', '2.º', '3.º', '4.º', '5.º', '6.º', '7.º', '8.º', '9.º', '1.º Bachillerato', '2.º Bachillerato', '3.º Bachillerato'];
const TIPOS_AULA = ['Aula', 'Laboratorio', 'Sala de cómputo', 'Cancha', 'Salón de usos múltiples', 'Biblioteca', 'Otro'];
const TIPOS_BLOQUE = ['Clase', 'Recreo'];
const TIPOS_COMITE = ['Comité', 'Comisión', 'Cargo'];
const CARGOS_COMITE = ['Coordinador(a)', 'Secretario(a)', 'Tesorero(a)', 'Vocal', 'Miembro'];
const MOTIVOS_SUPLENCIA = ['Permiso', 'Incapacidad', 'Misión oficial', 'Inasistencia', 'Otro'];
const DIAS_CLASE = [1, 2, 3, 4, 5];

// Franjas de clase y recreo que se siembran la primera vez; el Director las ajusta a su centro.
const BLOQUES_BASE = (() => {
  const salida = [];
  const base = { Matutino: 7 * 60, Vespertino: 13 * 60 };
  const plan = [['Clase', 45], ['Clase', 45], ['Clase', 45], ['Recreo', 15], ['Clase', 45], ['Clase', 45], ['Clase', 45]];
  for (const turno of TURNOS) {
    let t = base[turno];
    plan.forEach(([tipo, dur], i) => { salida.push({ turno, numero: i + 1, tipo, inicio: minAHora(t), fin: minAHora(t + dur) }); t += dur; });
  }
  return salida;
})();

const vivas = (l) => (l || []).filter((x) => !x._del);
const porId = (l, id) => vivas(l).find((x) => x._id === id) || null;
const MIN = (h) => horaAMin(h);
const solapan = (a, b) => !!a && !!b && MIN(a.inicio) < MIN(b.fin) && MIN(b.inicio) < MIN(a.fin);
const nombreDoc = (docentes, id) => (porId(docentes, id) || {}).nombre || 'el docente';
const secNombre = (s) => (s ? s.grado + ' ' + s.seccion : 'la sección');
const nombreSec = (secciones, id) => secNombre(porId(secciones, id));
const LUNES_REF = '2026-03-02';   // un lunes cualquiera: sirve para consultar el horario propio por día de semana
const fechaDeDia = (dia) => sumarDias(LUNES_REF, dia - 1);

function bloquesDelTurno(bloques, turno, soloClases) {
  return vivas(bloques).filter((b) => b.turno === turno && (!soloClases || b.tipo === 'Clase')).sort((a, b) => a.numero - b.numero);
}
const nombreBloque = (b) => (b ? `${b.tipo === 'Recreo' ? 'Recreo' : 'Hora ' + b.numero} (${b.inicio}–${b.fin})` : '—');

// ¿El docente trabaja en ese momento según su horario propio? Sin horario propio, el turno completo cuenta.
function dentroDeHorario(plaza, cfg, dia, bloque) {
  if (!plaza) return false;
  const bl = bloquesDelDia(plaza, cfg, fechaDeDia(dia), null);
  return bl.some((x) => MIN(x[0]) <= MIN(bloque.inicio) && MIN(x[1]) >= MIN(bloque.fin));
}

// ---------------------------------------------------------------- carga académica
const horasAsignadas = (carga, docenteId) => vivas(carga).filter((c) => c.docente === docenteId).reduce((s, c) => s + (c.horas || 0), 0);
const clasesDeCarga = (clases, cargaId) => vivas(clases).filter((c) => c.carga === cargaId);

function reglasCarga({ fila, nuevo, carga, secciones, materias, docentes, plazas, plan, bloques }) {
  const errores = [], avisos = [];
  const doc = porId(docentes, fila.docente), sec = porId(secciones, fila.seccion), mat = porId(materias, fila.materia);
  if (!doc) errores.push('El docente no existe.');
  else if (nuevo && doc.estado === 'Inactivo') errores.push(doc.nombre + ' está deshabilitado.');
  if (!sec) errores.push('La sección no existe.');
  if (!mat) errores.push('La materia no existe.');
  if (!(fila.horas > 0)) errores.push('Indique las horas por semana (mayor que 0).');
  if (doc && sec && !plazasDe(plazas, doc._id, true).some((p) => p.turno === sec.turno)) errores.push(doc.nombre + ' no tiene plaza activa en el turno ' + sec.turno + ', que es el de ' + secNombre(sec) + '.');
  if (sec && mat) {
    const p = vivas(plan).find((x) => x.grado === sec.grado && x.materia === mat._id);
    if (!p) avisos.push(mat.nombre + ' no está en el plan de estudios de ' + sec.grado + '.');
    else if (fila.horas > 0 && p.horas_semana !== fila.horas) avisos.push('El plan de estudios pide ' + p.horas_semana + ' h por semana y esta carga tiene ' + fila.horas + '.');
  }
  if (doc && sec && fila.horas > 0) {
    const otras = horasAsignadas(carga.filter((c) => c._id !== fila._id), doc._id) + fila.horas;
    const cap = DIAS_CLASE.length * Math.max(1, ...TURNOS.map((t) => bloquesDelTurno(bloques, t, true).length));
    if (bloques && vivas(bloques).length && otras > cap * plazasDe(plazas, doc._id, true).length) avisos.push(doc.nombre + ' pasaría a ' + otras + ' horas por semana, más de lo que caben en el horario.');
  }
  return { errores, avisos, derivados: {} };
}

// ---------------------------------------------------------------- horario (clases)
// `ctx`: { clases, carga, secciones, bloques, noDisp, aulas, plazas, docentes, cfg }
function reglasClase({ fila, nuevo, clases, carga, secciones, bloques, noDisp, aulas, plazas, docentes, cfg }) {
  const errores = [], avisos = [];
  const derivados = { docente: '', materia: '', aula: fila.aula || '' };
  const ca = porId(carga, fila.carga), sec = porId(secciones, fila.seccion), bl = porId(bloques, fila.bloque);
  if (!ca) errores.push('La carga académica no existe.');
  if (!sec) errores.push('La sección no existe.');
  if (!bl) errores.push('La franja horaria no existe.');
  if (!DIAS_CLASE.includes(fila.dia)) errores.push('El día debe ser de lunes a viernes.');
  if (ca) {
    derivados.docente = ca.docente; derivados.materia = ca.materia;
    if (sec && ca.seccion !== sec._id) errores.push('Esa carga académica es de ' + nombreSec(secciones, ca.seccion) + ', no de ' + secNombre(sec) + '.');
  }
  if (sec && !derivados.aula && sec.aula) derivados.aula = sec.aula;
  if (bl) {
    if (bl.tipo !== 'Clase') errores.push('No se puede asignar una clase en el recreo.');
    if (sec && bl.turno !== sec.turno) errores.push('La franja es del turno ' + bl.turno + ' y ' + secNombre(sec) + ' es del turno ' + sec.turno + '.');
  }
  if (derivados.aula) {
    const au = porId(aulas, derivados.aula);
    if (!au) errores.push('El aula no existe.'); else if (au.estado === 'Inactiva' && nuevo) errores.push('El aula ' + au.nombre + ' está inactiva.');
  }
  if (ca && sec && bl && DIAS_CLASE.includes(fila.dia)) {
    const otras = vivas(clases).filter((c) => c._id !== fila._id && c.dia === fila.dia);
    for (const o of otras) {
      const ob = porId(bloques, o.bloque); if (!ob || !solapan(bl, ob)) continue;
      const oc = porId(carga, o.carga);
      if (o.seccion === fila.seccion) errores.push(secNombre(sec) + ' ya tiene clase el ' + DIAS_NOMBRE[fila.dia].toLowerCase() + ' en ' + nombreBloque(ob) + '.');
      if (oc && oc.docente === ca.docente) errores.push(nombreDoc(docentes, ca.docente) + ' ya da clase a ' + nombreSec(secciones, o.seccion) + ' el ' + DIAS_NOMBRE[fila.dia].toLowerCase() + ' a esa hora.');
      if (derivados.aula && o.aula === derivados.aula) errores.push('El aula ' + (porId(aulas, derivados.aula) || {}).nombre + ' ya está ocupada por ' + nombreSec(secciones, o.seccion) + ' a esa hora.');
    }
    const usadas = vivas(clases).filter((c) => c.carga === ca._id && c._id !== fila._id).length;
    if (usadas >= ca.horas) errores.push('Ya se asignaron las ' + ca.horas + ' hora(s) de esta carga.');
    const nd = vivas(noDisp).find((x) => x.docente === ca.docente && x.dia === fila.dia && solapan(porId(bloques, x.bloque), bl));
    if (nd) avisos.push(nombreDoc(docentes, ca.docente) + ' marcó que no está disponible a esa hora' + (nd.motivo ? ' (' + nd.motivo + ')' : '') + '.');
    const pl = plazasDe(plazas, ca.docente, true).find((p) => p.turno === bl.turno);
    if (pl && !dentroDeHorario(pl, cfg, fila.dia, bl)) avisos.push('Esa hora queda fuera del horario de trabajo de ' + nombreDoc(docentes, ca.docente) + '.');
    else if (!pl) errores.push(nombreDoc(docentes, ca.docente) + ' no tiene plaza activa en el turno ' + bl.turno + '.');
  }
  return { errores, avisos, derivados };
}

// Todos los choques del horario vigente; sirve para el tablero de conflictos y para los reportes.
function conflictosHorario({ clases, carga, secciones, bloques, noDisp, aulas, plazas, docentes, cfg }) {
  const out = [];
  const L = vivas(clases);
  const add = (tipo, ids, texto) => out.push({ tipo, ids, texto });
  const porDia = {};
  for (const c of L) (porDia[c.dia] = porDia[c.dia] || []).push(c);
  for (const dia of Object.keys(porDia)) {
    const lista = porDia[dia];
    for (let i = 0; i < lista.length; i++) for (let j = i + 1; j < lista.length; j++) {
      const a = lista[i], b = lista[j], ba = porId(bloques, a.bloque), bb = porId(bloques, b.bloque);
      if (!solapan(ba, bb)) continue;
      const ca = porId(carga, a.carga), cb = porId(carga, b.carga), cuando = DIAS_NOMBRE[dia] + ', ' + ba.inicio + '–' + ba.fin;
      if (ca && cb && ca.docente === cb.docente) add('docente', [a._id, b._id], nombreDoc(docentes, ca.docente) + ' está en ' + nombreSec(secciones, a.seccion) + ' y en ' + nombreSec(secciones, b.seccion) + ' · ' + cuando);
      if (a.aula && a.aula === b.aula) add('aula', [a._id, b._id], 'El aula ' + (porId(aulas, a.aula) || {}).nombre + ' la usan ' + nombreSec(secciones, a.seccion) + ' y ' + nombreSec(secciones, b.seccion) + ' · ' + cuando);
      if (a.seccion === b.seccion) add('seccion', [a._id, b._id], nombreSec(secciones, a.seccion) + ' tiene dos clases a la vez · ' + cuando);
    }
  }
  for (const c of L) {
    const ca = porId(carga, c.carga), bl = porId(bloques, c.bloque);
    if (!ca || !bl) { add('huerfana', [c._id], 'Una clase apunta a una carga o franja que ya no existe.'); continue; }
    const nd = vivas(noDisp).find((x) => x.docente === ca.docente && x.dia === c.dia && solapan(porId(bloques, x.bloque), bl));
    if (nd) add('disponibilidad', [c._id], nombreDoc(docentes, ca.docente) + ' no está disponible ' + DIAS_NOMBRE[c.dia].toLowerCase() + ' ' + bl.inicio + '–' + bl.fin + ' pero tiene clase con ' + nombreSec(secciones, c.seccion) + '.');
    const pl = plazasDe(plazas, ca.docente, true).find((p) => p.turno === bl.turno);
    if (!pl) add('plaza', [c._id], nombreDoc(docentes, ca.docente) + ' no tiene plaza activa en el turno ' + bl.turno + '.');
    else if (!dentroDeHorario(pl, cfg, c.dia, bl)) add('horario', [c._id], nombreDoc(docentes, ca.docente) + ' tiene clase fuera de su horario de trabajo (' + DIAS_NOMBRE[c.dia].toLowerCase() + ' ' + bl.inicio + ').');
  }
  return out;
}

// Horas de cada carga que todavía no tienen franja en el horario.
function horasPendientes({ carga, clases }) {
  const usadas = {};
  for (const c of vivas(clases)) usadas[c.carga] = (usadas[c.carga] || 0) + 1;
  return vivas(carga).map((ca) => ({ carga: ca, faltan: Math.max(0, (ca.horas || 0) - (usadas[ca._id] || 0)), sobran: Math.max(0, (usadas[ca._id] || 0) - (ca.horas || 0)) })).filter((x) => x.faltan || x.sobran);
}

// Horas de clase que da un docente por día de la semana (0 = lunes en la posición 0).
function horasPorDia({ clases, carga, docenteId }) {
  const r = [0, 0, 0, 0, 0];
  for (const c of vivas(clases)) { const ca = porId(carga, c.carga); if (ca && ca.docente === docenteId && c.dia >= 1 && c.dia <= 5) r[c.dia - 1]++; }
  return r;
}

// ---------------------------------------------------------------- reservas de aulas
function reglasReserva({ fila, nuevo, reservas, clases, bloques, aulas, docentes, feriados, anio }) {
  const errores = [], avisos = [];
  const au = porId(aulas, fila.aula);
  if (!au) errores.push('El aula no existe.'); else if (nuevo && au.estado === 'Inactiva') errores.push('El aula ' + au.nombre + ' está inactiva.');
  if (fila.responsable && !porId(docentes, fila.responsable)) errores.push('El responsable no existe.');
  if (fila.fecha) {
    if (anio && Number(fila.fecha.slice(0, 4)) !== anio) errores.push('La fecha es de otro año; cambie el año de trabajo.');
    if (feriados && feriados.has(fila.fecha)) avisos.push('Esa fecha es feriado.');
  }
  const a = MIN(fila.inicio), z = MIN(fila.fin);
  if (a === null || z === null) errores.push('Indique hora de inicio y de fin.');
  else if (z <= a) errores.push('La hora de fin debe ser posterior a la de inicio.');
  else if (au && fila.fecha) {
    const franja = { inicio: fila.inicio, fin: fila.fin };
    for (const r of vivas(reservas)) {
      if (r._id === fila._id || r.aula !== fila.aula || r.fecha !== fila.fecha || !solapan(franja, r)) continue;
      errores.push('El aula ' + au.nombre + ' ya está reservada ese día de ' + r.inicio + ' a ' + r.fin + (r.motivo ? ' (' + r.motivo + ')' : '') + '.');
    }
    const dia = diaSemana(fila.fecha);
    if (!(feriados && feriados.has(fila.fecha)) && DIAS_CLASE.includes(dia)) {
      for (const c of vivas(clases)) {
        if (c.dia !== dia || c.aula !== fila.aula) continue;
        const b = porId(bloques, c.bloque);
        if (b && solapan(franja, b)) errores.push('El aula ' + au.nombre + ' tiene clase ese día de ' + b.inicio + ' a ' + b.fin + ' en el horario.');
      }
    }
  }
  return { errores, avisos, derivados: {} };
}

// Ocupación de un aula en una fecha: clases del horario y reservas, ordenadas por hora.
function ocupacionAula({ aulaId, fecha, clases, bloques, reservas, secciones, feriados }) {
  const dia = diaSemana(fecha), out = [];
  if (DIAS_CLASE.includes(dia) && !(feriados && feriados.has(fecha))) {
    for (const c of vivas(clases)) {
      if (c.dia !== dia || c.aula !== aulaId) continue;
      const b = porId(bloques, c.bloque); if (!b) continue;
      out.push({ tipo: 'clase', inicio: b.inicio, fin: b.fin, texto: nombreSec(secciones, c.seccion), id: c._id });
    }
  }
  for (const r of vivas(reservas)) if (r.aula === aulaId && r.fecha === fecha) out.push({ tipo: 'reserva', inicio: r.inicio, fin: r.fin, texto: r.motivo || 'Reserva', id: r._id });
  return out.sort((a, b) => MIN(a.inicio) - MIN(b.inicio));
}

// Aulas libres en una franja y fecha (para proponer alternativas).
function aulasLibres({ fecha, inicio, fin, aulas, clases, bloques, reservas, secciones, feriados }) {
  return vivas(aulas).filter((a) => a.estado !== 'Inactiva' && !ocupacionAula({ aulaId: a._id, fecha, clases, bloques, reservas, secciones, feriados }).some((o) => solapan({ inicio, fin }, o)));
}

// ---------------------------------------------------------------- suplencias
function reglasSuplencia({ fila, nuevo, suplencias, clases, carga, bloques, docentes, permisos, asistencia, secciones }) {
  const errores = [], avisos = [];
  const cl = porId(clases, fila.clase), ca = cl ? porId(carga, cl.carga) : null, bl = cl ? porId(bloques, cl.bloque) : null;
  const derivados = { ausente: ca ? ca.docente : fila.ausente };
  if (!cl) errores.push('La clase no existe.');
  if (cl && !ca) errores.push('La clase ya no tiene carga académica.');
  const sup = porId(docentes, fila.suplente);
  if (!sup) errores.push('El docente suplente no existe.');
  else if (nuevo && sup.estado === 'Inactivo') errores.push(sup.nombre + ' está deshabilitado.');
  if (ca && fila.suplente === ca.docente) errores.push('El suplente no puede ser el mismo docente que falta.');
  if (cl && fila.fecha) {
    const dia = diaSemana(fila.fecha);
    if (dia !== cl.dia) errores.push('Esa clase es de ' + DIAS_NOMBRE[cl.dia].toLowerCase() + ' y la fecha cae en ' + DIAS_NOMBRE[dia].toLowerCase() + '.');
  }
  if (cl && bl && sup && fila.fecha) {
    const dia = cl.dia;
    for (const c of vivas(clases)) {
      if (c.dia !== dia || c._id === cl._id) continue;
      const cc = porId(carga, c.carga), b = porId(bloques, c.bloque);
      if (cc && cc.docente === sup._id && solapan(bl, b)) errores.push(sup.nombre + ' tiene clase con ' + nombreSec(secciones, c.seccion) + ' a esa hora.');
    }
    for (const s of vivas(suplencias)) {
      if (s._id === fila._id || s.fecha !== fila.fecha || s.suplente !== sup._id) continue;
      const sc = porId(clases, s.clase), sb = sc ? porId(bloques, sc.bloque) : null;
      if (sb && solapan(bl, sb)) errores.push(sup.nombre + ' ya cubre otra clase ese día a esa hora.');
    }
    const per = vivas(permisos).find((p) => p.docente === sup._id && p.inicio <= fila.fecha && p.fin >= fila.fecha);
    if (per) avisos.push(sup.nombre + ' tiene un permiso registrado ese día.');
    const ina = vivas(asistencia).find((a) => a.docente === sup._id && a.fecha === fila.fecha && a.tipo === 'Inasistencia');
    if (ina) avisos.push(sup.nombre + ' tiene una inasistencia registrada ese día.');
  }
  if (ca && fila.fecha) {
    const justif = vivas(permisos).some((p) => p.docente === ca.docente && p.inicio <= fila.fecha && p.fin >= fila.fecha) || vivas(asistencia).some((a) => a.docente === ca.docente && a.fecha === fila.fecha && a.tipo === 'Inasistencia');
    if (!justif) avisos.push('No hay un permiso ni una inasistencia registrada de ' + nombreDoc(docentes, ca.docente) + ' el ' + fmtFecha(fila.fecha) + '.');
  }
  return { errores, avisos, derivados };
}

// Clases de los docentes ausentes en una fecha, con su estado de cobertura.
function clasesSinCubrir({ fecha, docentes, plazas, clases, carga, bloques, permisos, asistencia, suplencias, secciones, feriados }) {
  const dia = diaSemana(fecha);
  if (!DIAS_CLASE.includes(dia) || (feriados && feriados.has(fecha))) return [];
  const ausentes = new Map();
  for (const p of vivas(permisos)) if (p.inicio <= fecha && p.fin >= fecha) ausentes.set(p.docente, 'Permiso');
  for (const a of vivas(asistencia)) if (a.fecha === fecha && a.tipo === 'Inasistencia') ausentes.set(a.docente, 'Inasistencia');
  const out = [];
  for (const c of vivas(clases)) {
    if (c.dia !== dia) continue;
    const ca = porId(carga, c.carga); if (!ca || !ausentes.has(ca.docente)) continue;
    const b = porId(bloques, c.bloque), sup = vivas(suplencias).find((s) => s.fecha === fecha && s.clase === c._id);
    out.push({ clase: c, carga: ca, bloque: b, ausente: ca.docente, motivo: ausentes.get(ca.docente), seccion: porId(secciones, c.seccion), suplencia: sup || null });
  }
  return out.sort((a, b) => MIN(a.bloque.inicio) - MIN(b.bloque.inicio));
}

// Quién puede cubrir una clase: libres primero, del mismo turno, y con menos suplencias hechas (reparto parejo).
function candidatosSuplente({ fecha, clase, docentes, plazas, clases, carga, bloques, suplencias, permisos, asistencia, noDisp }) {
  const cl = porId(clases, clase), bl = cl ? porId(bloques, cl.bloque) : null, ca = cl ? porId(carga, cl.carga) : null;
  if (!cl || !bl || !ca) return [];
  const mes = fecha.slice(0, 7);
  return vivas(docentes).filter((d) => d.estado !== 'Inactivo' && d._id !== ca.docente).map((d) => {
    let razon = '';
    const choque = vivas(clases).find((c) => { if (c.dia !== cl.dia || c._id === cl._id) return false; const cc = porId(carga, c.carga); return cc && cc.docente === d._id && solapan(bl, porId(bloques, c.bloque)); });
    if (choque) razon = 'Tiene clase a esa hora';
    else if (vivas(suplencias).some((s) => s.fecha === fecha && s.suplente === d._id && solapan(bl, porId(bloques, (porId(clases, s.clase) || {}).bloque)))) razon = 'Ya cubre otra clase a esa hora';
    else if (vivas(permisos).some((p) => p.docente === d._id && p.inicio <= fecha && p.fin >= fecha)) razon = 'Tiene permiso ese día';
    else if (vivas(asistencia).some((a) => a.docente === d._id && a.fecha === fecha && a.tipo === 'Inasistencia')) razon = 'No asistió ese día';
    else if (vivas(noDisp).some((x) => x.docente === d._id && x.dia === cl.dia && solapan(porId(bloques, x.bloque), bl))) razon = 'Marcó que no está disponible';
    const turnos = plazasDe(plazas, d._id, true).map((p) => p.turno);
    return {
      docente: d, libre: !razon, razon, mismoTurno: turnos.includes(bl.turno), enTurno: turnos.length > 0,
      hechasMes: vivas(suplencias).filter((s) => s.suplente === d._id && s.fecha.slice(0, 7) === mes).length,
    };
  }).filter((x) => x.enTurno || x.libre).sort((a, b) => (b.libre - a.libre) || (b.mismoTurno - a.mismoTurno) || (a.hechasMes - b.hechasMes) || a.docente.nombre.localeCompare(b.docente.nombre, 'es'));
}

// ===== compartido/reglas-agenda.js =====
// Calendario, entregas y avisos. Funciones puras: el servidor las exige y la web las usa para pintar.



const TIPOS_EVENTO = ['Reunión', 'Actividad', 'Evaluación', 'Capacitación', 'Acto cívico', 'Entrega de notas', 'Otro'];
const DESTINOS = ['Todos', ...TURNOS];
const ESTADOS_ENTREGA = ['Pendiente', 'Entregado', 'Tarde', 'No aplica'];
const IMPORTANCIA = ['Normal', 'Urgente'];

const vivasAg = (l) => (l || []).filter((x) => !x._del);
const porIdAg = (l, id) => vivasAg(l).find((x) => x._id === id) || null;

// ---------------------------------------------------------------- eventos
function reglasEvento({ fila, anio }) {
  const errores = [];
  if (fila.fecha && anio && Number(fila.fecha.slice(0, 4)) !== anio) errores.push('La fecha es de otro año; cambie el año de trabajo.');
  if (fila.hasta) {
    if (fila.hasta < fila.fecha) errores.push('La fecha final es anterior a la inicial.');
    else if (diasEntre(fila.fecha, fila.hasta) > 60) errores.push('Un evento no puede durar más de 60 días.');
    if (anio && Number(fila.hasta.slice(0, 4)) !== anio) errores.push('La fecha final es de otro año.');
  }
  const a = horaAMin(fila.inicio), z = horaAMin(fila.fin);
  if (fila.fin && !fila.inicio) errores.push('Indique la hora de inicio.');
  if (a !== null && z !== null && z <= a) errores.push('La hora final debe ser posterior a la inicial.');
  return { errores, avisos: [] };
}

// ---------------------------------------------------------------- entregas
// El estado «Entregado» pasa solo a «Tarde» si la fecha de entrega supera el límite.
function reglasEntregaEstado({ fila, entrega, docentes }) {
  const errores = [], derivados = { estado: fila.estado };
  if (!entrega) errores.push('La entrega no existe.');
  const d = porIdAg(docentes, fila.docente);
  if (!d) errores.push('El docente no existe.');
  if (fila.estado === 'Entregado' || fila.estado === 'Tarde') {
    if (!fila.fecha_entrega) errores.push('Indique la fecha en que entregó.');
    else if (entrega) derivados.estado = fila.fecha_entrega > entrega.fecha_limite ? 'Tarde' : 'Entregado';
  } else if (fila.fecha_entrega) derivados.fecha_entrega = '';
  return { errores, avisos: [], derivados };
}

function reglasAviso({ fila, anio }) {
  const errores = [];
  if (fila.fecha_fin && fila.fecha_fin < fila.fecha_inicio) errores.push('La fecha final es anterior a la inicial.');
  if (fila.fecha_inicio && anio && Number(fila.fecha_inicio.slice(0, 4)) !== anio) errores.push('La fecha de inicio es de otro año.');
  return { errores, avisos: [] };
}

// Docentes a quienes les toca una entrega (según el turno destinatario).
function destinatarios({ destino, docentes, plazas }) {
  return vivasAg(docentes).filter((d) => d.estado !== 'Inactivo' && (destino === 'Todos' || !destino || vivasAg(plazas).some((p) => p.docente === d._id && p.estado !== 'Inactiva' && p.turno === destino)));
}

// Avance de una entrega: { total, entregadas, tarde, pendientes, noAplica, vencida, dias }
function avanceEntrega({ entrega, estados, docentes, plazas, hoy }) {
  const dest = destinatarios({ destino: entrega.destino, docentes, plazas });
  const mios = vivasAg(estados).filter((e) => e.entrega === entrega._id);
  let ent = 0, tarde = 0, na = 0;
  const pend = [];
  for (const d of dest) {
    const e = mios.find((x) => x.docente === d._id);
    if (!e || e.estado === 'Pendiente') pend.push(d);
    else if (e.estado === 'Entregado') ent++;
    else if (e.estado === 'Tarde') tarde++;
    else na++;
  }
  const dias = diasEntre(hoy, entrega.fecha_limite);
  return { total: dest.length - na, entregadas: ent, tarde, pendientes: pend, noAplica: na, vencida: dias < 0 && entrega.estado !== 'Cerrada' && pend.length > 0, dias };
}

// ---------------------------------------------------------------- avisos
const avisoVigente = (a, hoy) => a.fecha_inicio <= hoy && (!a.fecha_fin || a.fecha_fin >= hoy);

// ---------------------------------------------------------------- campana de avisos
// Lo que la campana y la franja superior muestran: entregas por vencer, avisos urgentes, eventos de hoy y alertas críticas del personal.
// Cada elemento: { nivel: 'bad'|'warn'|'ok', tipo, texto, detalle, ruta }. Ordenados de lo más urgente a lo menos.
function notificaciones({ hoy, turno, entregas, estados, docentes, plazas, avisos, eventos, alertas }) {
  const out = [];
  const delTurno = (d) => !turno || d === 'Todos' || !d || d === turno;
  for (const e of vivasAg(entregas)) {
    if (e.estado === 'Cerrada' || !delTurno(e.destino)) continue;
    const av = avanceEntrega({ entrega: e, estados, docentes, plazas, hoy });
    if (!av.pendientes.length || av.dias > 3) continue;
    const pend = av.pendientes.length + ' sin entregar';
    if (av.dias < 0) out.push({ nivel: 'bad', tipo: 'entrega', texto: 'Entrega vencida: ' + e.nombre, detalle: 'Venció hace ' + (-av.dias) + (av.dias === -1 ? ' día · ' : ' días · ') + pend, ruta: 'entregas', orden: 0 + av.dias / 1000 });
    else if (av.dias === 0) out.push({ nivel: 'bad', tipo: 'entrega', texto: 'Vence hoy: ' + e.nombre, detalle: pend, ruta: 'entregas', orden: 1 });
    else out.push({ nivel: 'warn', tipo: 'entrega', texto: 'Vence en ' + av.dias + (av.dias === 1 ? ' día: ' : ' días: ') + e.nombre, detalle: pend, ruta: 'entregas', orden: 2 + av.dias / 10 });
  }
  for (const a of vivasAg(avisos)) {
    if (!avisoVigente(a, hoy) || !delTurno(a.destino)) continue;
    if (a.importancia === 'Urgente') out.push({ nivel: 'bad', tipo: 'aviso', texto: 'Aviso urgente: ' + a.titulo, detalle: '', ruta: 'avisos', orden: 4 });
    else if (a.fecha_inicio === hoy) out.push({ nivel: 'ok', tipo: 'aviso', texto: 'Aviso nuevo: ' + a.titulo, detalle: '', ruta: 'avisos', orden: 8 });
  }
  for (const e of vivasAg(eventos)) {
    if (!delTurno(e.turno) || e.fecha > hoy || (e.hasta || e.fecha) < hoy) continue;
    out.push({ nivel: 'ok', tipo: 'evento', texto: 'Hoy: ' + e.titulo, detalle: [e.inicio && e.inicio + (e.fin ? '–' + e.fin : ''), e.lugar].filter(Boolean).join(' · '), ruta: 'calendario', orden: 9 });
  }
  for (const a of alertas || []) {
    if (a.nivel !== 'bad') continue;
    out.push({ nivel: 'bad', tipo: 'personal', texto: a.nombre, detalle: a.texto, ruta: a.clase === 'saldo' ? 'saldos' : 'expediente/' + a.docente, orden: 5 });
  }
  return out.sort((x, y) => x.orden - y.orden);
}

// ---------------------------------------------------------------- calendario
// Devuelve { 'AAAA-MM-DD': [{ tipo, texto, nivel, id }] } con todo lo que pasa en el mes.
// tipo: feriado | evento | entrega | permiso | cumple | aviso. Los permisos y cumpleaños solo se incluyen si se pasan los datos.
function itemsDelMes({ anio, mes, feriados, eventos, entregas, permisos, docentes, expedientes, avisos, estados, plazas, hoy }) {
  const d0 = anio + '-' + String(mes).padStart(2, '0') + '-01', d1 = finDeMes(anio, mes);
  const out = {};
  const add = (f, o) => { (out[f] = out[f] || []).push(o); };
  for (const f of vivasAg(feriados)) if (f.fecha >= d0 && f.fecha <= d1) add(f.fecha, { tipo: 'feriado', texto: f.descripcion, nivel: 'warn', id: f._id });
  for (const e of vivasAg(eventos)) {
    const fin = e.hasta || e.fecha;
    if (fin < d0 || e.fecha > d1) continue;
    for (let f = e.fecha < d0 ? d0 : e.fecha; f <= fin && f <= d1; f = sumarDias(f, 1)) add(f, { tipo: 'evento', texto: (e.inicio ? e.inicio + ' ' : '') + e.titulo, nivel: e.tipo === 'Evaluación' ? 'bad' : 'info', id: e._id, turno: e.turno });
  }
  for (const en of vivasAg(entregas)) {
    if (en.fecha_limite < d0 || en.fecha_limite > d1) continue;
    const av = estados && docentes ? avanceEntrega({ entrega: en, estados, docentes, plazas, hoy: hoy || d0 }) : null;
    add(en.fecha_limite, { tipo: 'entrega', texto: 'Entrega: ' + en.nombre + (av ? ' (' + av.pendientes.length + ' pendientes)' : ''), nivel: av && av.pendientes.length && en.estado !== 'Cerrada' ? 'warn' : 'ok', id: en._id });
  }
  for (const p of vivasAg(permisos)) {
    if (p.fin < d0 || p.inicio > d1) continue;
    const nom = (porIdAg(docentes, p.docente) || {}).nombre || '?';
    for (let f = p.inicio < d0 ? d0 : p.inicio; f <= p.fin && f <= d1; f = sumarDias(f, 1)) { const w = diaSemana(f); if (w >= 1 && w <= 5) add(f, { tipo: 'permiso', texto: nom, nivel: 'muted', id: p._id }); }
  }
  for (const e of vivasAg(expedientes)) {
    if (!e.nacimiento) continue;
    const md = e.nacimiento.slice(5, 7);
    if (Number(md) !== mes) continue;
    const dia = e.nacimiento.slice(8, 10);
    const f = anio + '-' + md + '-' + (md === '02' && dia === '29' && !((anio % 4 === 0 && anio % 100 !== 0) || anio % 400 === 0) ? '28' : dia);
    add(f, { tipo: 'cumple', texto: 'Cumpleaños: ' + ((porIdAg(docentes, e.docente) || {}).nombre || '?'), nivel: 'ok', id: e._id });
  }
  for (const a of vivasAg(avisos)) {
    if (a.fecha_inicio >= d0 && a.fecha_inicio <= d1) add(a.fecha_inicio, { tipo: 'aviso', texto: 'Aviso: ' + a.titulo, nivel: a.importancia === 'Urgente' ? 'bad' : 'info', id: a._id });
  }
  return out;
}

// Lo que viene en los próximos `dias` días, ordenado (para el inicio).
function proximos({ hoy, dias, feriados, eventos, entregas, estados, docentes, plazas, expedientes }) {
  const out = [];
  const fin = sumarDias(hoy, dias);
  for (const f of vivasAg(feriados)) if (f.fecha >= hoy && f.fecha <= fin) out.push({ fecha: f.fecha, tipo: 'feriado', texto: f.descripcion });
  for (const e of vivasAg(eventos)) { const f = e.hasta && e.fecha < hoy && e.hasta >= hoy ? hoy : e.fecha; if (f >= hoy && f <= fin) out.push({ fecha: f, tipo: 'evento', texto: (e.inicio ? e.inicio + ' ' : '') + e.titulo }); }
  for (const en of vivasAg(entregas)) {
    if (en.estado === 'Cerrada' || en.fecha_limite < hoy || en.fecha_limite > fin) continue;
    const av = avanceEntrega({ entrega: en, estados, docentes, plazas, hoy });
    if (av.pendientes.length) out.push({ fecha: en.fecha_limite, tipo: 'entrega', texto: en.nombre + ': ' + av.pendientes.length + ' sin entregar' });
  }
  for (const e of vivasAg(expedientes)) { const c = proximoCumple(e.nacimiento, hoy); if (c && c.dias <= dias) out.push({ fecha: c.fecha, tipo: 'cumple', texto: 'Cumpleaños de ' + ((porIdAg(docentes, e.docente) || {}).nombre || '?') }); }
  return out.sort((a, b) => a.fecha.localeCompare(b.fecha) || a.tipo.localeCompare(b.tipo));
}

// ---------------------------------------------------------------- exportar a .ics (Google Calendar, Outlook, teléfono)
const icsTxt = (s) => String(s).replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\r?\n/g, '\\n');
const icsFecha = (f) => f.replace(/-/g, '');
function crearIcs({ nombre, eventos, feriados, entregas }) {
  const L = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Sistema escolar//Agenda//ES', 'CALSCALE:GREGORIAN', 'X-WR-CALNAME:' + icsTxt(nombre || 'Agenda escolar')];
  const dia = (uid, ini, fin, titulo, desc) => {
    L.push('BEGIN:VEVENT', 'UID:' + uid + '@sistema-escolar', 'DTSTAMP:20000101T000000Z', 'DTSTART;VALUE=DATE:' + icsFecha(ini), 'DTEND;VALUE=DATE:' + icsFecha(sumarDias(fin, 1)), 'SUMMARY:' + icsTxt(titulo));
    if (desc) L.push('DESCRIPTION:' + icsTxt(desc));
    L.push('END:VEVENT');
  };
  for (const e of vivasAg(eventos)) {
    if (e.inicio) {
      const fin = e.fin || e.inicio;
      L.push('BEGIN:VEVENT', 'UID:' + e._id + '@sistema-escolar', 'DTSTAMP:20000101T000000Z', 'DTSTART:' + icsFecha(e.fecha) + 'T' + e.inicio.replace(':', '') + '00', 'DTEND:' + icsFecha(e.hasta || e.fecha) + 'T' + fin.replace(':', '') + '00', 'SUMMARY:' + icsTxt(e.titulo));
      if (e.lugar) L.push('LOCATION:' + icsTxt(e.lugar));
      if (e.descripcion) L.push('DESCRIPTION:' + icsTxt(e.descripcion));
      L.push('END:VEVENT');
    } else dia(e._id, e.fecha, e.hasta || e.fecha, e.titulo, e.descripcion);
  }
  for (const f of vivasAg(feriados)) dia('fer' + f._id, f.fecha, f.fecha, f.descripcion);
  for (const en of vivasAg(entregas)) dia('ent' + en._id, en.fecha_limite, en.fecha_limite, 'Entrega: ' + en.nombre, en.descripcion);
  L.push('END:VCALENDAR');
  return L.join('\r\n') + '\r\n';
}

// ===== compartido/esquema.js =====
// Esquema declarativo de datos. Una sola definición alimenta el servidor (validación,
// permisos, hojas de cálculo) y el navegador (listas, formularios, menú).
// Para agregar un módulo: añadir una entrada a MODULOS. No requiere más código.
//
// ambito: 'g' = global (catálogos, un solo archivo) | 'a' = anual (un archivo por año fiscal)
// campo:  { k, et (etiqueta), t (tipo), req, max, min, op (opciones), ref (módulo), def, pat (expresión regular), patMsg }
// tipos:  texto textoLargo correo numero dinero(centavos) fecha(AAAA-MM-DD) hora(HH:MM) lista bool ref(id) color enlace(https) horario
// etiqueta: campo (o lista de campos) que nombra a un registro en listas desplegables.
// unicos:   [['campoA','campoB'], …] combinaciones que no pueden repetirse (el servidor las exige; los vacíos no cuentan).
// protegido: true → no se puede eliminar un registro que otro módulo todavía usa (el servidor lo revisa en todos los años).
// ui:     { seccion, icono, columnas } solo describe cómo se muestra; el servidor lo ignora.
// Reglas de negocio (saldos, choques de horario, etc.) viven en reglas-*.js y las aplica el servidor al guardar.




const TODOS = '*';
const ADM = ['Director', 'Contador'];
const REGISTRA = ['Director', 'Contador', 'Digitador'];             // registran permisos, asistencia y reservas
const VE_PERSONAL = ['Director', 'Contador', 'Digitador'];          // datos de permisos y asistencia
const VE_DIRECTORIO = ['Director', 'Contador', 'Digitador', 'Consulta'];
const TEL = { pat: '^[267]\\d{3}-\\d{4}$', patMsg: 'use 8 dígitos que empiecen con 2, 6 o 7 (ej. 7123-4567)' };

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

  // ====================================================================== Personal docente
  tipos_permiso: {
    clave: 'tipos_permiso', titulo: 'Tipos de permiso', singular: 'Tipo de permiso', ambito: 'g', etiqueta: 'nombre', protegido: true,
    unicos: [['codigo']],
    campos: [
      { k: 'codigo', et: 'Código (2 a 6 letras)', t: 'texto', req: true, max: 6, pat: '^[A-Z0-9]{2,6}$', patMsg: 'use de 2 a 6 letras mayúsculas o números (ej. PER)' },
      { k: 'nombre', et: 'Nombre', t: 'texto', req: true, max: 80 },
      { k: 'limite_dias', et: 'Límite anual en días (0 = sin límite)', t: 'numero', min: 0, max: 365, def: 0, req: true },
      { k: 'color', et: 'Color en gráficos', t: 'color', def: '#2a78d6', req: true },
      { k: 'estado', et: 'Estado', t: 'lista', op: ['Activo', 'Inactivo'], def: 'Activo', req: true },
    ],
    permisos: { leer: VE_PERSONAL, escribir: ['Director'], eliminar: ['Director'] },
    ui: { seccion: 'Catálogos', icono: 'permiso', columnas: ['codigo', 'nombre', 'limite_dias', 'estado'] },
  },
  feriados: {
    clave: 'feriados', titulo: 'Feriados y asuetos', singular: 'Feriado', ambito: 'g', etiqueta: 'descripcion', unicos: [['fecha']],
    campos: [
      { k: 'fecha', et: 'Fecha', t: 'fecha', req: true },
      { k: 'descripcion', et: 'Descripción', t: 'texto', req: true, max: 80 },
    ],
    permisos: { leer: TODOS, escribir: ADM, eliminar: ADM },
    ui: { seccion: 'Catálogos', icono: 'bandera', columnas: ['fecha', 'descripcion'] },
  },
  docentes: {
    clave: 'docentes', titulo: 'Docentes', singular: 'Docente', ambito: 'g', etiqueta: 'nombre', protegido: true, unicos: [['nip']],
    campos: [
      { k: 'nip', et: 'NIP o código de empleado', t: 'texto', req: true, max: 20, pat: '^[A-Za-z0-9-]{1,20}$', patMsg: 'solo letras, números y guion' },
      { k: 'nombre', et: 'Nombre completo', t: 'texto', req: true, max: 120 },
      { k: 'estado', et: 'Estado', t: 'lista', op: ['Activo', 'Inactivo'], def: 'Activo', req: true },
      { k: 'nombramiento', et: 'Tipo de nombramiento', t: 'lista', op: NOMBRAMIENTOS, def: NOMBRAMIENTOS[0], req: true },
      { k: 'vigencia', et: 'Nombramiento vigente hasta', t: 'fecha' },
      { k: 'sustituye', et: 'Cubre a (si es interino)', t: 'texto', max: 120 },
      { k: 'ingreso', et: 'Fecha de ingreso al centro', t: 'fecha' },
      { k: 'cargo', et: 'Cargo, especialidad o grados', t: 'texto', max: 200 },
      Object.assign({ k: 'telefono', et: 'Teléfono principal', t: 'texto', max: 9 }, TEL),
      Object.assign({ k: 'telefono2', et: 'Teléfono 2', t: 'texto', max: 9 }, TEL),
      { k: 'correo', et: 'Correo principal', t: 'correo' },
      { k: 'correo2', et: 'Correo 2', t: 'correo' },
      { k: 'motivo_estado', et: 'Motivo del último cambio de estado', t: 'texto', max: 200 },
      { k: 'fecha_estado', et: 'Fecha del cambio de estado', t: 'fecha' },
      { k: 'notas', et: 'Notas', t: 'textoLargo', max: 500 },
    ],
    permisos: { leer: VE_DIRECTORIO, escribir: ADM, eliminar: ['Director'] },
    ui: { columnas: ['nip', 'nombre', 'nombramiento', 'telefono', 'estado'] },
  },
  plazas: {
    clave: 'plazas', titulo: 'Plazas por turno', singular: 'Plaza', ambito: 'g', etiqueta: ['turno'], protegido: true, unicos: [['docente', 'turno']],
    campos: [
      { k: 'docente', et: 'Docente', t: 'ref', ref: 'docentes', req: true },
      { k: 'turno', et: 'Turno', t: 'lista', op: TURNOS, req: true },
      { k: 'forma_pago', et: 'Partida (forma de pago)', t: 'lista', op: PARTIDAS, def: 'SB', req: true },
      { k: 'jornada_min', et: 'Jornada diaria en minutos (= 1 día de permiso)', t: 'numero', min: 30, max: 720, def: 300, req: true },
      { k: 'horario', et: 'Horario propio (vacío = turno completo)', t: 'horario' },
      { k: 'estado', et: 'Estado', t: 'lista', op: ['Activa', 'Inactiva'], def: 'Activa', req: true },
    ],
    permisos: { leer: VE_DIRECTORIO, escribir: ADM, eliminar: ['Director'] },
    ui: { columnas: ['docente', 'turno', 'forma_pago', 'jornada_min', 'estado'] },
  },
  expedientes: {
    clave: 'expedientes', titulo: 'Expedientes (datos personales y laborales)', singular: 'Expediente', ambito: 'g', etiqueta: 'dui', unicos: [['docente'], ['dui']],
    campos: [
      { k: 'docente', et: 'Docente', t: 'ref', ref: 'docentes', req: true },
      { k: 'dui', et: 'DUI', t: 'texto', max: 10, pat: '^\\d{8}-\\d$', patMsg: 'formato 00000000-0' },
      { k: 'nup', et: 'NUP (AFP o INPEP)', t: 'texto', max: 20 },
      { k: 'isss', et: 'Número de afiliación al ISSS', t: 'texto', max: 20 },
      { k: 'afp', et: 'Previsional', t: 'lista', op: ['AFP Crecer', 'AFP Confía', 'INPEP', 'IPSFA', 'Otra'] },
      { k: 'nacimiento', et: 'Fecha de nacimiento', t: 'fecha' },
      { k: 'direccion', et: 'Dirección', t: 'textoLargo', max: 300 },
      { k: 'emergencia_nombre', et: 'Contacto de emergencia', t: 'texto', max: 120 },
      Object.assign({ k: 'emergencia_telefono', et: 'Teléfono de emergencia', t: 'texto', max: 9 }, TEL),
      { k: 'emergencia_parentesco', et: 'Parentesco', t: 'texto', max: 40 },
      { k: 'esc_nivel', et: 'Escalafón: nivel', t: 'texto', max: 40 },
      { k: 'esc_categoria', et: 'Escalafón: categoría', t: 'texto', max: 40 },
      { k: 'esc_numero', et: 'Escalafón: número', t: 'texto', max: 40 },
      { k: 'especialidades', et: 'Especialidades (separadas por coma)', t: 'texto', max: 300 },
      { k: 'notas', et: 'Notas', t: 'textoLargo', max: 500 },
    ],
    permisos: { leer: ADM, escribir: ADM, eliminar: ['Director'] },
    ui: { columnas: ['docente', 'dui', 'nacimiento'] },
  },
  expediente_items: {
    clave: 'expediente_items', titulo: 'Títulos, capacitaciones, documentos e historial', singular: 'Registro del expediente', ambito: 'g', etiqueta: 'nombre',
    campos: [
      { k: 'docente', et: 'Docente', t: 'ref', ref: 'docentes', req: true },
      { k: 'tipo', et: 'Tipo', t: 'lista', op: ['Título', 'Capacitación', 'Documento', 'Historial'], req: true },
      { k: 'clase', et: 'Clase (DUI, Traslado, …)', t: 'texto', max: 60 },
      { k: 'nombre', et: 'Nombre o descripción', t: 'texto', req: true, max: 150 },
      { k: 'entidad', et: 'Institución o emisor', t: 'texto', max: 150 },
      { k: 'nivel', et: 'Nivel (títulos)', t: 'lista', op: EXP_NIVELES },
      { k: 'fecha', et: 'Fecha', t: 'fecha' },
      { k: 'vence', et: 'Vence o termina', t: 'fecha' },
      { k: 'enlace', et: 'Enlace al archivo escaneado (https)', t: 'enlace' },
      { k: 'sin_archivo', et: 'Existe solo en papel', t: 'bool' },
      { k: 'archivo_id', et: 'Archivo guardado en Drive (id)', t: 'texto', max: 80 },
      { k: 'archivo_nombre', et: 'Nombre del archivo', t: 'texto', max: 120 },
      { k: 'archivo_tam', et: 'Tamaño del archivo (bytes)', t: 'numero', min: 0 },
      { k: 'obs', et: 'Observaciones', t: 'textoLargo', max: 500 },
    ],
    permisos: { leer: ADM, escribir: ADM, eliminar: ADM },
    ui: { columnas: ['docente', 'tipo', 'nombre', 'vence'] },
  },
  permisos: {
    clave: 'permisos', titulo: 'Permisos', singular: 'Permiso', ambito: 'a', etiqueta: 'id_permiso',
    campos: [
      { k: 'docente', et: 'Docente', t: 'ref', ref: 'docentes', req: true },
      { k: 'turno', et: 'Turno', t: 'lista', op: TURNOS, req: true },
      { k: 'tipo', et: 'Tipo de permiso', t: 'ref', ref: 'tipos_permiso', req: true },
      { k: 'id_permiso', et: 'ID de permiso', t: 'texto', max: 30 },
      { k: 'partida', et: 'Partida', t: 'lista', op: PARTIDAS },
      { k: 'inicio', et: 'Fecha de inicio', t: 'fecha', req: true },
      { k: 'fin', et: 'Fecha de fin', t: 'fecha', req: true },
      { k: 'dias', et: 'Días', t: 'numero', min: 0, max: 365, def: 0 },
      { k: 'horas', et: 'Horas', t: 'numero', min: 0, max: 100, def: 0 },
      { k: 'minutos', et: 'Minutos', t: 'numero', min: 0, max: 59, def: 0 },
      { k: 'jornada_min', et: 'Jornada vigente al registrar (min)', t: 'numero', min: 0, max: 720, def: 0 },
      { k: 'obs', et: 'Observación o motivo', t: 'textoLargo', max: 500 },
    ],
    permisos: { leer: VE_PERSONAL, escribir: REGISTRA, eliminar: ADM },
    ui: { columnas: ['docente', 'tipo', 'inicio', 'fin', 'dias', 'horas', 'minutos'] },
  },
  asistencia: {
    clave: 'asistencia', titulo: 'Llegadas tardías, salidas e inasistencias', singular: 'Registro', ambito: 'a', etiqueta: 'fecha',
    unicos: [['docente', 'turno', 'fecha', 'tipo']],
    campos: [
      { k: 'docente', et: 'Docente', t: 'ref', ref: 'docentes', req: true },
      { k: 'turno', et: 'Turno', t: 'lista', op: TURNOS, req: true },
      { k: 'fecha', et: 'Fecha', t: 'fecha', req: true },
      { k: 'tipo', et: 'Tipo', t: 'lista', op: TIPOS_ASISTENCIA, req: true },
      { k: 'hora', et: 'Hora de llegada o salida', t: 'hora' },
      { k: 'minutos', et: 'Minutos', t: 'numero', min: 0, max: 720, def: 0 },
      { k: 'justificada', et: 'Justificada', t: 'bool' },
      { k: 'obs', et: 'Observación', t: 'textoLargo', max: 500 },
    ],
    permisos: { leer: VE_PERSONAL, escribir: REGISTRA, eliminar: ADM },
    ui: { columnas: ['fecha', 'docente', 'tipo', 'hora', 'minutos', 'justificada'] },
  },

  // ---------------- académico: estructura, carga, horario, aulas, suplencias y comisiones ----------------
  secciones: {
    clave: 'secciones', titulo: 'Secciones', singular: 'Sección', ambito: 'a', etiqueta: ['grado', 'seccion', 'turno'], protegido: true,
    unicos: [['grado', 'seccion', 'turno']],
    campos: [
      { k: 'grado', et: 'Grado', t: 'lista', op: GRADOS, req: true },
      { k: 'seccion', et: 'Sección (A, B…)', t: 'texto', req: true, max: 3, pat: '^[A-Za-z0-9]{1,3}$', patMsg: 'use 1 a 3 letras o números (ej. A)' },
      { k: 'turno', et: 'Turno', t: 'lista', op: TURNOS, req: true },
      { k: 'estudiantes', et: 'Estudiantes matriculados', t: 'numero', min: 0, max: 200 },
      { k: 'tutor', et: 'Docente guía (tutor)', t: 'ref', ref: 'docentes' },
      { k: 'aula', et: 'Aula fija', t: 'ref', ref: 'aulas' },
      { k: 'estado', et: 'Estado', t: 'lista', op: ['Activa', 'Inactiva'], def: 'Activa', req: true },
    ],
    permisos: { leer: VE_DIRECTORIO, escribir: ADM, eliminar: ADM },
    ui: { seccion: 'Académico', orden: 10, icono: 'grupo', columnas: ['grado', 'seccion', 'turno', 'estudiantes', 'tutor', 'aula', 'estado'] },
  },
  materias: {
    clave: 'materias', titulo: 'Materias', singular: 'Materia', ambito: 'g', etiqueta: 'nombre', protegido: true, unicos: [['nombre']],
    campos: [
      { k: 'nombre', et: 'Nombre', t: 'texto', req: true, max: 80 },
      { k: 'abreviatura', et: 'Abreviatura', t: 'texto', max: 8 },
      { k: 'color', et: 'Color en el horario', t: 'color', def: '#2a78d6', req: true },
      { k: 'estado', et: 'Estado', t: 'lista', op: ['Activa', 'Inactiva'], def: 'Activa', req: true },
    ],
    permisos: { leer: VE_DIRECTORIO, escribir: ADM, eliminar: ADM },
    ui: { seccion: 'Académico', orden: 11, icono: 'libro', columnas: ['nombre', 'abreviatura', 'color', 'estado'] },
  },
  plan_estudios: {
    clave: 'plan_estudios', titulo: 'Plan de estudios', singular: 'Materia del plan', ambito: 'g', etiqueta: ['grado', 'materia'],
    unicos: [['grado', 'materia']],
    campos: [
      { k: 'grado', et: 'Grado', t: 'lista', op: GRADOS, req: true },
      { k: 'materia', et: 'Materia', t: 'ref', ref: 'materias', req: true },
      { k: 'horas_semana', et: 'Horas por semana', t: 'numero', min: 1, max: 20, req: true },
    ],
    permisos: { leer: VE_DIRECTORIO, escribir: ADM, eliminar: ADM },
    ui: { seccion: 'Académico', orden: 12, icono: 'grid', columnas: ['grado', 'materia', 'horas_semana'] },
  },
  bloques_horario: {
    clave: 'bloques_horario', titulo: 'Franjas del horario', singular: 'Franja', ambito: 'g', etiqueta: ['turno', 'numero'], protegido: true,
    unicos: [['turno', 'numero']],
    campos: [
      { k: 'turno', et: 'Turno', t: 'lista', op: TURNOS, req: true },
      { k: 'numero', et: 'Número (orden)', t: 'numero', min: 1, max: 20, req: true },
      { k: 'tipo', et: 'Tipo', t: 'lista', op: TIPOS_BLOQUE, def: 'Clase', req: true },
      { k: 'inicio', et: 'Inicio', t: 'hora', req: true },
      { k: 'fin', et: 'Fin', t: 'hora', req: true },
    ],
    permisos: { leer: VE_DIRECTORIO, escribir: ADM, eliminar: ADM },
    ui: { seccion: 'Académico', orden: 13, icono: 'reloj', columnas: ['turno', 'numero', 'tipo', 'inicio', 'fin'] },
  },
  aulas: {
    clave: 'aulas', titulo: 'Aulas y espacios', singular: 'Aula', ambito: 'g', etiqueta: 'nombre', protegido: true, unicos: [['nombre']],
    campos: [
      { k: 'nombre', et: 'Nombre', t: 'texto', req: true, max: 60 },
      { k: 'tipo', et: 'Tipo', t: 'lista', op: TIPOS_AULA, def: 'Aula', req: true },
      { k: 'capacidad', et: 'Capacidad (personas)', t: 'numero', min: 0, max: 500 },
      { k: 'estado', et: 'Estado', t: 'lista', op: ['Activa', 'Inactiva'], def: 'Activa', req: true },
    ],
    permisos: { leer: VE_DIRECTORIO, escribir: ADM, eliminar: ADM },
    ui: { columnas: ['nombre', 'tipo', 'capacidad', 'estado'] },
  },
  carga: {
    clave: 'carga', titulo: 'Carga académica', singular: 'Carga', ambito: 'a', etiqueta: ['seccion', 'materia'], protegido: true,
    unicos: [['seccion', 'materia']],
    campos: [
      { k: 'docente', et: 'Docente', t: 'ref', ref: 'docentes', req: true },
      { k: 'seccion', et: 'Sección', t: 'ref', ref: 'secciones', req: true },
      { k: 'materia', et: 'Materia', t: 'ref', ref: 'materias', req: true },
      { k: 'horas', et: 'Horas por semana', t: 'numero', min: 1, max: 20, req: true },
    ],
    permisos: { leer: VE_DIRECTORIO, escribir: ADM, eliminar: ADM },
    ui: { columnas: ['docente', 'seccion', 'materia', 'horas'] },
  },
  no_disponible: {
    clave: 'no_disponible', titulo: 'Disponibilidad de docentes', singular: 'Franja no disponible', ambito: 'a', etiqueta: ['docente', 'dia'],
    unicos: [['docente', 'dia', 'bloque']],
    campos: [
      { k: 'docente', et: 'Docente', t: 'ref', ref: 'docentes', req: true },
      { k: 'dia', et: 'Día (1 = lunes … 5 = viernes)', t: 'numero', min: 1, max: 5, req: true },
      { k: 'bloque', et: 'Franja', t: 'ref', ref: 'bloques_horario', req: true },
      { k: 'motivo', et: 'Motivo', t: 'texto', max: 120 },
    ],
    permisos: { leer: VE_DIRECTORIO, escribir: ADM, eliminar: ADM },
    ui: { seccion: 'Académico', orden: 25, icono: 'permiso', columnas: ['docente', 'dia', 'bloque', 'motivo'] },
  },
  clases: {
    clave: 'clases', titulo: 'Horario de clases', singular: 'Clase', ambito: 'a', etiqueta: ['seccion', 'dia'],
    campos: [
      { k: 'seccion', et: 'Sección', t: 'ref', ref: 'secciones', req: true },
      { k: 'dia', et: 'Día (1 = lunes … 5 = viernes)', t: 'numero', min: 1, max: 5, req: true },
      { k: 'bloque', et: 'Franja', t: 'ref', ref: 'bloques_horario', req: true },
      { k: 'carga', et: 'Carga académica', t: 'ref', ref: 'carga', req: true },
      { k: 'aula', et: 'Aula', t: 'ref', ref: 'aulas' },
      { k: 'docente', et: 'Docente (lo fija el servidor)', t: 'ref', ref: 'docentes' },
      { k: 'materia', et: 'Materia (la fija el servidor)', t: 'ref', ref: 'materias' },
    ],
    permisos: { leer: VE_DIRECTORIO, escribir: ADM, eliminar: ADM },
    ui: { columnas: ['seccion', 'dia', 'bloque', 'materia', 'docente'] },
  },
  reservas: {
    clave: 'reservas', titulo: 'Reservas de aulas', singular: 'Reserva', ambito: 'a', etiqueta: ['aula', 'fecha'],
    campos: [
      { k: 'aula', et: 'Aula o espacio', t: 'ref', ref: 'aulas', req: true },
      { k: 'fecha', et: 'Fecha', t: 'fecha', req: true },
      { k: 'inicio', et: 'Desde', t: 'hora', req: true },
      { k: 'fin', et: 'Hasta', t: 'hora', req: true },
      { k: 'responsable', et: 'Responsable', t: 'ref', ref: 'docentes' },
      { k: 'motivo', et: 'Motivo o actividad', t: 'texto', req: true, max: 150 },
    ],
    permisos: { leer: VE_DIRECTORIO, escribir: REGISTRA, eliminar: REGISTRA },
    ui: { columnas: ['fecha', 'aula', 'inicio', 'fin', 'responsable', 'motivo'] },
  },
  suplencias: {
    clave: 'suplencias', titulo: 'Suplencias', singular: 'Suplencia', ambito: 'a', etiqueta: ['fecha', 'suplente'],
    unicos: [['fecha', 'clase']],
    campos: [
      { k: 'fecha', et: 'Fecha', t: 'fecha', req: true },
      { k: 'clase', et: 'Clase que se cubre', t: 'ref', ref: 'clases', req: true },
      { k: 'ausente', et: 'Docente que falta (lo fija el servidor)', t: 'ref', ref: 'docentes' },
      { k: 'suplente', et: 'Docente suplente', t: 'ref', ref: 'docentes', req: true },
      { k: 'motivo', et: 'Motivo', t: 'lista', op: MOTIVOS_SUPLENCIA, def: 'Permiso', req: true },
      { k: 'obs', et: 'Observación', t: 'textoLargo', max: 300 },
    ],
    permisos: { leer: VE_DIRECTORIO, escribir: REGISTRA, eliminar: REGISTRA },
    ui: { columnas: ['fecha', 'ausente', 'suplente', 'motivo'] },
  },
  comites: {
    clave: 'comites', titulo: 'Comités, comisiones y cargos', singular: 'Comité', ambito: 'g', etiqueta: 'nombre', protegido: true, unicos: [['nombre']],
    campos: [
      { k: 'nombre', et: 'Nombre', t: 'texto', req: true, max: 100 },
      { k: 'tipo', et: 'Tipo', t: 'lista', op: TIPOS_COMITE, def: 'Comité', req: true },
      { k: 'funciones', et: 'Funciones o descripción', t: 'textoLargo', max: 500 },
      { k: 'estado', et: 'Estado', t: 'lista', op: ['Activo', 'Inactivo'], def: 'Activo', req: true },
    ],
    permisos: { leer: VE_DIRECTORIO, escribir: ADM, eliminar: ADM },
    ui: { columnas: ['nombre', 'tipo', 'estado'] },
  },
  comite_integrantes: {
    clave: 'comite_integrantes', titulo: 'Integrantes de comités', singular: 'Integrante', ambito: 'a', etiqueta: ['comite', 'docente'],
    unicos: [['comite', 'docente']],
    campos: [
      { k: 'comite', et: 'Comité, comisión o cargo', t: 'ref', ref: 'comites', req: true },
      { k: 'docente', et: 'Docente', t: 'ref', ref: 'docentes', req: true },
      { k: 'cargo', et: 'Cargo dentro del comité', t: 'lista', op: CARGOS_COMITE, def: 'Miembro', req: true },
      { k: 'obs', et: 'Observación', t: 'texto', max: 200 },
    ],
    permisos: { leer: VE_DIRECTORIO, escribir: ADM, eliminar: ADM },
    ui: { columnas: ['comite', 'docente', 'cargo'] },
  },
  vigilancia: {
    clave: 'vigilancia', titulo: 'Turnos de vigilancia', singular: 'Turno de vigilancia', ambito: 'a', etiqueta: ['dia', 'lugar'],
    unicos: [['docente', 'dia', 'turno', 'lugar']],
    campos: [
      { k: 'docente', et: 'Docente', t: 'ref', ref: 'docentes', req: true },
      { k: 'turno', et: 'Turno', t: 'lista', op: TURNOS, req: true },
      { k: 'dia', et: 'Día (1 = lunes … 5 = viernes)', t: 'numero', min: 1, max: 5, req: true },
      { k: 'lugar', et: 'Lugar (patio, entrada, pasillo…)', t: 'texto', req: true, max: 60 },
      { k: 'inicio', et: 'Desde', t: 'hora' },
      { k: 'fin', et: 'Hasta', t: 'hora' },
    ],
    permisos: { leer: VE_DIRECTORIO, escribir: ADM, eliminar: ADM },
    ui: { columnas: ['docente', 'turno', 'dia', 'lugar', 'inicio', 'fin'] },
  },

  // ---------------- agenda: eventos, entregas y avisos ----------------
  eventos: {
    clave: 'eventos', titulo: 'Eventos del calendario', singular: 'Evento', ambito: 'a', etiqueta: ['fecha', 'titulo'],
    campos: [
      { k: 'titulo', et: 'Título', t: 'texto', req: true, max: 120 },
      { k: 'tipo', et: 'Tipo', t: 'lista', op: TIPOS_EVENTO, def: 'Actividad', req: true },
      { k: 'fecha', et: 'Fecha (o primer día)', t: 'fecha', req: true },
      { k: 'hasta', et: 'Hasta (si dura varios días)', t: 'fecha' },
      { k: 'inicio', et: 'Hora de inicio', t: 'hora' },
      { k: 'fin', et: 'Hora de fin', t: 'hora' },
      { k: 'turno', et: 'Turno', t: 'lista', op: DESTINOS, def: 'Todos', req: true },
      { k: 'lugar', et: 'Lugar', t: 'texto', max: 100 },
      { k: 'descripcion', et: 'Descripción', t: 'textoLargo', max: 500 },
    ],
    permisos: { leer: VE_DIRECTORIO, escribir: REGISTRA, eliminar: REGISTRA },
    ui: { columnas: ['fecha', 'titulo', 'tipo', 'turno'] },
  },
  entregas: {
    clave: 'entregas', titulo: 'Entregas de documentos', singular: 'Entrega', ambito: 'a', etiqueta: 'nombre', protegido: true,
    campos: [
      { k: 'nombre', et: 'Documento que se entrega', t: 'texto', req: true, max: 120 },
      { k: 'descripcion', et: 'Detalle o indicaciones', t: 'textoLargo', max: 500 },
      { k: 'fecha_limite', et: 'Fecha límite', t: 'fecha', req: true },
      { k: 'destino', et: 'Quiénes entregan', t: 'lista', op: DESTINOS, def: 'Todos', req: true },
      { k: 'estado', et: 'Estado', t: 'lista', op: ['Abierta', 'Cerrada'], def: 'Abierta', req: true },
    ],
    permisos: { leer: VE_DIRECTORIO, escribir: ADM, eliminar: ADM },
    ui: { columnas: ['nombre', 'fecha_limite', 'destino', 'estado'] },
  },
  entregas_estado: {
    clave: 'entregas_estado', titulo: 'Estado de entregas por docente', singular: 'Estado de entrega', ambito: 'a', etiqueta: ['entrega', 'docente'],
    unicos: [['entrega', 'docente']],
    campos: [
      { k: 'entrega', et: 'Entrega', t: 'ref', ref: 'entregas', req: true },
      { k: 'docente', et: 'Docente', t: 'ref', ref: 'docentes', req: true },
      { k: 'estado', et: 'Estado', t: 'lista', op: ESTADOS_ENTREGA, def: 'Pendiente', req: true },
      { k: 'fecha_entrega', et: 'Fecha de entrega', t: 'fecha' },
      { k: 'obs', et: 'Observación', t: 'texto', max: 200 },
    ],
    permisos: { leer: VE_DIRECTORIO, escribir: REGISTRA, eliminar: ADM },
    ui: { columnas: ['entrega', 'docente', 'estado', 'fecha_entrega'] },
  },
  avisos: {
    clave: 'avisos', titulo: 'Avisos y circulares', singular: 'Aviso', ambito: 'a', etiqueta: 'titulo', protegido: true,
    campos: [
      { k: 'titulo', et: 'Título', t: 'texto', req: true, max: 120 },
      { k: 'mensaje', et: 'Mensaje', t: 'textoLargo', req: true, max: 1500 },
      { k: 'fecha_inicio', et: 'Se publica el', t: 'fecha', req: true },
      { k: 'fecha_fin', et: 'Vigente hasta (opcional)', t: 'fecha' },
      { k: 'destino', et: 'Dirigido a', t: 'lista', op: DESTINOS, def: 'Todos', req: true },
      { k: 'importancia', et: 'Importancia', t: 'lista', op: IMPORTANCIA, def: 'Normal', req: true },
    ],
    permisos: { leer: VE_DIRECTORIO, escribir: ADM, eliminar: ADM },
    ui: { columnas: ['fecha_inicio', 'titulo', 'destino', 'importancia'] },
  },
  avisos_leidos: {
    clave: 'avisos_leidos', titulo: 'Enterados de avisos', singular: 'Enterado', ambito: 'a', etiqueta: ['aviso', 'docente'],
    unicos: [['aviso', 'docente']],
    campos: [
      { k: 'aviso', et: 'Aviso', t: 'ref', ref: 'avisos', req: true },
      { k: 'docente', et: 'Docente', t: 'ref', ref: 'docentes', req: true },
      { k: 'fecha', et: 'Fecha en que se enteró', t: 'fecha', req: true },
    ],
    permisos: { leer: VE_DIRECTORIO, escribir: REGISTRA, eliminar: REGISTRA },
    ui: { columnas: ['aviso', 'docente', 'fecha'] },
  },

  // Módulos que solo toca el servidor: nunca viajan por la sincronización.
  usuarios: {
    clave: 'usuarios', titulo: 'Usuarios', ambito: 'g', soloServidor: true, permisos: {},
    campos: [
      { k: 'usuario', t: 'texto', req: true, max: 30 },
      { k: 'nombre', t: 'texto', req: true, max: 120 },
      { k: 'cargo', t: 'texto', max: 80 },
      { k: 'correo', t: 'texto', max: 120 },
      { k: 'rol', t: 'lista', op: ['Director', 'Contador', 'Tesorero', 'Digitador', 'Consulta'], req: true },
      { k: 'activo', t: 'bool' },
      { k: 'sal', t: 'texto', max: 80 },
      { k: 'hash', t: 'texto', max: 120 },
      { k: 'version_sesion', t: 'numero' },
    ],
  },
  calendar_enlaces: {
    clave: 'calendar_enlaces', titulo: 'Enlaces con Google Calendar', ambito: 'g', soloServidor: true, permisos: {},
    campos: [
      { k: 'tipo', t: 'texto', req: true, max: 12 },
      { k: 'ref', t: 'texto', req: true, max: 40 },
      { k: 'anio', t: 'numero' },
      { k: 'cal_id', t: 'texto', max: 200 },
      { k: 'huella', t: 'texto', max: 20 },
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

// Configuración de la escuela (clave/valor). t: texto (por defecto) | hora | numero | lista (op).
const CONFIG_CLAVES = [
  { k: 'escuela_nombre', et: 'Nombre de la escuela', def: 'Centro Escolar', grupo: 'Datos de la escuela' },
  { k: 'escuela_codigo', et: 'Código de infraestructura', def: '', grupo: 'Datos de la escuela' },
  { k: 'escuela_direccion', et: 'Dirección', def: '', grupo: 'Datos de la escuela' },
  { k: 'escuela_telefono', et: 'Teléfono', def: '', grupo: 'Datos de la escuela' },
  { k: 'escuela_distrito', et: 'Distrito educativo', def: '', grupo: 'Datos de la escuela' },
  { k: 'escuela_zona', et: 'Zona (urbana o rural)', def: '', grupo: 'Datos de la escuela' },
  { k: 'escuela_municipio', et: 'Municipio', def: '', grupo: 'Datos de la escuela' },
  { k: 'escuela_lugar', et: 'Lugar para firmar los reportes (ciudad)', def: '', grupo: 'Datos de la escuela' },
  { k: 'director_nombre', et: 'Nombre del director(a)', def: '', grupo: 'Datos de la escuela' },
  { k: 'director_cargo', et: 'Cargo del director(a)', def: 'Director(a)', grupo: 'Datos de la escuela' },
  { k: 'turno_mat_entrada', et: 'Matutino: hora de entrada', def: '07:00', t: 'hora', grupo: 'Turnos' },
  { k: 'turno_mat_salida', et: 'Matutino: hora de salida', def: '12:00', t: 'hora', grupo: 'Turnos' },
  { k: 'turno_mat_subdirector', et: 'Matutino: subdirector(a)', def: '', grupo: 'Turnos' },
  { k: 'turno_mat_cargo', et: 'Matutino: cargo que firma', def: 'Subdirector(a)', grupo: 'Turnos' },
  { k: 'turno_vesp_entrada', et: 'Vespertino: hora de entrada', def: '13:00', t: 'hora', grupo: 'Turnos' },
  { k: 'turno_vesp_salida', et: 'Vespertino: hora de salida', def: '18:00', t: 'hora', grupo: 'Turnos' },
  { k: 'turno_vesp_subdirector', et: 'Vespertino: subdirector(a)', def: '', grupo: 'Turnos' },
  { k: 'turno_vesp_cargo', et: 'Vespertino: cargo que firma', def: 'Subdirector(a)', grupo: 'Turnos' },
  { k: 'personal_jornada_horas', et: 'Horas que equivalen a 1 día de permiso', def: '5', t: 'numero', grupo: 'Reglas de personal' },
  { k: 'personal_tolerancia_min', et: 'Minutos de tolerancia antes de contar llegada tardía', def: '0', t: 'numero', grupo: 'Reglas de personal' },
  { k: 'personal_alerta_saldo_dias', et: 'Avisar cuando el saldo baje a (días)', def: '1', t: 'numero', grupo: 'Reglas de personal' },
  { k: 'personal_alerta_tardias', et: 'Avisar con tantas llegadas tardías en el mes', def: '3', t: 'numero', grupo: 'Reglas de personal' },
  { k: 'personal_saldo_ambos', et: 'Docentes en ambos turnos: saldo de permisos', def: 'compartido', t: 'lista', op: ['compartido', 'separado'], grupo: 'Reglas de personal' },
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
var SERVIDOR_VERSION = '0.4.1+2c89afda';
var MAX_CAMBIOS = 200;             // cambios por sincronización
var LIMITE_FILAS = 1500;           // filas por respuesta (el cliente pide más si hace falta)
// Sesión, bloqueos, respaldos, zona horaria y año fiscal se configuran por escuela: ver ajustes_() en 45-config.gs.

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
  return new Date((ms || Date.now()) + ajustes_().zonaMs).toISOString().replace('T', ' ').slice(0, 19);
}
// Año fiscal en curso: el año en que empezó (si el año fiscal inicia en julio, enero de 2027 sigue siendo el año fiscal 2026).
function anioActual_() {
  var d = new Date(Date.now() + ajustes_().zonaMs);
  var anio = d.getUTCFullYear();
  return d.getUTCMonth() + 1 < ajustes_().fiscalMes ? anio - 1 : anio;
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
  var p = u._id + '.' + (Date.now() + ajustes_().sesionDias * 86400000) + '.' + (Number(u.version_sesion) || 1);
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
  var minimo = Math.max(8, ajustes_().claveMin);
  if (typeof clave !== 'string' || clave.length < minimo) throw Err_('DATOS', 'La contraseña debe tener al menos ' + minimo + ' caracteres.');
  if (clave.length > 100) throw Err_('DATOS', 'La contraseña es demasiado larga.');
  if (clave.toLowerCase() === String(usuario).toLowerCase()) throw Err_('DATOS', 'La contraseña no puede ser igual al usuario.');
}

function nuevoUsuario_(ctx, datos, clave) {
  var d = usuariosDe_(ctx);
  var sal = aleatorio_(24);
  var ahora = ts_(ctx);
  var f = {
    _id: uid(), _creado: ahoraLocal_(ahora), _upd_srv: ahora, _por: ctx.usuario ? ctx.usuario._id : '', _del: 0, _cv: {},
    usuario: datos.usuario, nombre: datos.nombre, cargo: datos.cargo || '', rol: datos.rol, activo: datos.activo !== false, correo: datos.correo || '',
    sal: sal, hash: hashClave_(clave, sal), version_sesion: 1,
  };
  agregarFila_(d, f);
  return f;
}

// Correo opcional: vacío es válido; si viene, debe tener forma de correo.
function leerCorreo_(v) {
  var c = String(v === undefined || v === null ? '' : v).trim().toLowerCase();
  if (c && !correoValido_(c)) throw Err_('DATOS', 'El correo no es válido.');
  return c;
}

function anotarFallo_(usuario) {
  var cache = CacheService.getScriptCache();
  var k = 'fallos:' + usuario;
  cache.put(k, String((Number(cache.get(k)) || 0) + 1), Math.min(ajustes_().bloqueoSeg, 21600));
}
function bloqueado_(usuario) {
  return (Number(CacheService.getScriptCache().get('fallos:' + usuario)) || 0) >= ajustes_().intentos;
}

// ---------- acciones ----------
function accionLogin_(ctx, p) {
  var nombre = String(p.usuario || '').trim().toLowerCase();
  var clave = String(p.clave || '');
  if (!nombre || !clave) throw Err_('DATOS', 'Escriba usuario y contraseña.');
  if (bloqueado_(nombre)) {
    bit_(ctx, 'login_bloqueado', '', '', { usuario: nombre }, { usuario: nombre });
    throw Err_('BLOQUEO', 'Demasiados intentos fallidos. Espere ' + Math.round(ajustes_().bloqueoSeg / 60) + ' minutos o pida ayuda al Director.');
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
  if (bloqueado_('__setup')) throw Err_('BLOQUEO', 'Demasiados intentos. Espere ' + Math.round(ajustes_().bloqueoSeg / 60) + ' minutos.');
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
    var correoDir = leerCorreo_(p.correo);
    var f = nuevoUsuario_(ctx, { usuario: nombre, nombre: nom, cargo: String(p.cargo || '').trim().slice(0, 80), rol: 'Director', correo: correoDir }, p.clave);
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
      return { id: f._id, usuario: f.usuario, nombre: f.nombre, cargo: f.cargo, correo: f.correo || '', rol: f.rol, activo: f.activo };
    }),
  };
}

function accionUsuariosGuardar_(ctx, p) {
  var nombre = String(p.usuario || '').trim().toLowerCase();
  if (!/^[a-z0-9._-]{3,30}$/.test(nombre)) throw Err_('DATOS', 'El usuario debe tener de 3 a 30 letras minúsculas, números, punto o guion.');
  var nom = String(p.nombre || '').trim();
  if (!nom) throw Err_('DATOS', 'Escriba el nombre completo.');
  if (ROLES.indexOf(p.rol) < 0 && !PLANTILLA.roles[p.rol]) throw Err_('DATOS', 'Rol no válido.');
  var activo = p.activo !== false;
  var cargo = String(p.cargo || '').trim().slice(0, 80);
  var clave = p.clave ? String(p.clave) : '';
  if (clave) validarClave_(clave, nombre);
  var correo = p.correo === undefined ? null : leerCorreo_(p.correo);   // null = no tocar

  var res = conBloqueo_(function () {
    var d = usuariosDe_(ctx);
    var otro = buscarUsuario_(ctx, nombre);
    if (otro && otro._id !== p.id) throw Err_('DATOS', 'Ya existe un usuario con ese nombre de acceso.');
    if (!p.id) {
      if (!clave) throw Err_('DATOS', 'Escriba una contraseña inicial.');
      var f = nuevoUsuario_(ctx, { usuario: nombre, nombre: nom, cargo: cargo, rol: p.rol, activo: activo, correo: correo || '' }, clave);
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
    var correoAntes = String(actual.correo || '');
    if (correo !== null) f2.correo = correo;
    if (clave) { f2.sal = aleatorio_(24); f2.hash = hashClave_(clave, f2.sal); }
    if (cambioAcceso) f2.version_sesion = (Number(actual.version_sesion) || 1) + 1;   // cierra sus sesiones abiertas
    f2._upd_srv = ts_(ctx);
    reemplazarFila_(d, f2);
    volcar_(ctx);
    if (clave) CacheService.getScriptCache().remove('fallos:' + nombre);   // una contraseña nueva del Director también levanta el bloqueo
    return { id: f2._id, nuevo: false, antes: { rol: actual.rol, activo: actual.activo }, correoCambio: correo !== null && correo !== correoAntes };
  });
  bit_(ctx, res.nuevo ? 'usuario_crear' : 'usuario_editar', 'usuarios', res.id,
    { usuario: nombre, rol: p.rol, activo: activo, claveNueva: !!clave, correoCambio: !!res.correoCambio, antes: res.antes || null });
  return accionUsuariosListar_(ctx);
}

// ===== servidor/21-recuperar.gs =====
// ---------- Recuperación de contraseña por correo ----------
// La persona pide un código de 8 dígitos de un solo uso; llega al correo guardado en su usuario y vence en 15 minutos.
// Solo se guarda el hash del código (con sal propia y la pimienta del script) en la caché del script: si la caché lo
// pierde, el código simplemente deja de servir y se pide otro. Con el código correcto se fija una contraseña nueva,
// se cierran todas las sesiones abiertas y se levanta el bloqueo por intentos fallidos.
// Nunca se revela si el usuario existe: la respuesta de «pedir código» es siempre la misma.

var REC_VIGENCIA_MS = 15 * 60000;   // vida del código
var REC_ESPERA_SEG = 60;            // mínimo entre dos pedidos del mismo usuario
var REC_MAX_PEDIDOS = 3;            // pedidos por usuario y hora
var REC_MAX_DIA = 40;               // pedidos de toda la escuela por día (protege la cuota de correos)
var REC_RESERVA_CUOTA = 20;         // correos diarios que no se tocan para otros usos (expedientes, avisos)
var REC_MENSAJE = 'Si el usuario existe y tiene un correo registrado, le enviamos un código de 8 dígitos. Vence en 15 minutos.';

function digitos_(n) {
  var s = '';
  while (s.length < n) {
    var h = aleatorio_(32);
    for (var i = 0; i + 1 < h.length && s.length < n; i += 2) {
      var b = parseInt(h.substr(i, 2), 16);
      if (b < 250) s += String(b % 10);   // descarta 250-255 para que cada dígito sea equiprobable
    }
  }
  return s;
}

function enmascarar_(c) {
  c = String(c || '');
  var i = c.indexOf('@');
  if (i < 1) return '';
  return c.charAt(0) + '***' + c.slice(i);
}

function recId_(u) { return 'rec:' + u._id; }

// Quien teclea puede escribir el usuario o su correo. Solo se acepta el correo si identifica a una única persona.
function recBuscar_(ctx, texto) {
  var t = String(texto || '').trim().toLowerCase();
  if (t.indexOf('@') < 0) return buscarUsuario_(ctx, t);
  var d = usuariosDe_(ctx), hallados = [];
  for (var i = 0; i < d.filas.length; i++) {
    var f = d.filas[i];
    if (!f._del && String(f.correo || '').trim().toLowerCase() === t) hallados.push(f);
  }
  return hallados.length === 1 ? hallados[0] : null;
}

// Devuelve '' si puede seguir, o el motivo por el que se frena. Se aplica igual a usuarios que existen y que no existen.
function recLimitar_(clave) {
  var cache = CacheService.getScriptCache();
  var hoy = ahoraLocal_().slice(0, 10);
  var kDia = 'recdia:' + hoy, kHora = 'rechora:' + clave, kEspera = 'recesp:' + clave;
  if (cache.get(kEspera)) return 'espera';
  var n = Number(cache.get(kHora)) || 0;
  if (n >= REC_MAX_PEDIDOS) return 'limite_usuario';
  var dia = Number(cache.get(kDia)) || 0;
  if (dia >= REC_MAX_DIA) return 'limite_dia';
  cache.put(kHora, String(n + 1), 3600);
  cache.put(kDia, String(dia + 1), 21600);
  cache.put(kEspera, '1', REC_ESPERA_SEG);
  return '';
}

// Crea el código, guarda su hash y lo envía. Devuelve true si el correo salió.
function recEmitir_(ctx, u, origen) {
  var destino = String(u.correo || '').trim().toLowerCase();
  var quien = origen === 'director' ? null : { usuario: u.usuario };
  if (MailApp.getRemainingDailyQuota() <= REC_RESERVA_CUOTA) {
    bit_(ctx, 'clave_recuperar_sin_cuota', 'usuarios', u._id, { origen: origen }, quien || undefined);
    return false;
  }
  var codigo = digitos_(8), sal = aleatorio_(24);
  var cache = CacheService.getScriptCache(), k = recId_(u);
  cache.put(k, JSON.stringify({ h: hashClave_(codigo, sal), sal: sal, vence: Date.now() + REC_VIGENCIA_MS, intentos: 0 }), REC_VIGENCIA_MS / 1000);
  var esc = leerConfig_(ctx).escuela_nombre || 'Centro Escolar';
  try {
    MailApp.sendEmail({
      to: destino,
      subject: 'Código para restablecer su contraseña',
      body: 'Hola ' + u.nombre + ',\n\nSu código para restablecer la contraseña de ' + esc + ' es:\n\n    ' + codigo +
        '\n\nVence en 15 minutos y sirve una sola vez. Si usted no lo pidió, ignore este mensaje: su contraseña actual no cambia. ' +
        'Nunca comparta este código con nadie.',
      name: String(esc).slice(0, 80),
    });
  } catch (e) {
    cache.remove(k);
    console.error('correo de recuperación: ' + (e && e.message || e));
    bit_(ctx, 'clave_recuperar_error_correo', 'usuarios', u._id, { origen: origen }, quien || undefined);
    return false;
  }
  bit_(ctx, 'clave_recuperar_enviado', 'usuarios', u._id, { para: enmascarar_(destino), origen: origen }, quien || undefined);
  return true;
}

function accionClaveRecuperar_(ctx, p) {
  var texto = String(p.usuario || '').trim().toLowerCase().slice(0, 120);
  if (!texto) throw Err_('DATOS', 'Escriba su usuario o su correo.');
  var resp = { mensaje: REC_MENSAJE, espera: REC_ESPERA_SEG };
  var plan = conBloqueo_(function () {
    var motivo = recLimitar_(texto.slice(0, 60));
    if (motivo) return { motivo: motivo };
    var u = recBuscar_(ctx, texto);
    if (!u) return { motivo: 'desconocido' };
    if (!u.activo) return { motivo: 'inactivo', u: u };
    if (!correoValido_(String(u.correo || '').trim().toLowerCase())) return { motivo: 'sin_correo', u: u };
    return { u: u };
  });
  if (plan.motivo) {
    // Misma respuesta y mismo tiempo que cuando sí se envía, para no delatar si el usuario existe.
    bit_(ctx, 'clave_recuperar_omitido', plan.u ? 'usuarios' : '', plan.u ? plan.u._id : '', { motivo: plan.motivo, usuario: texto.slice(0, 60) }, { usuario: texto.slice(0, 60) });
    Utilities.sleep(1200);
    return resp;
  }
  recEmitir_(ctx, plan.u, 'autoservicio');
  return resp;
}

// Fija la contraseña nueva si el código es el vigente. Todo fallo responde igual.
function accionClaveRestablecer_(ctx, p) {
  var texto = String(p.usuario || '').trim().toLowerCase().slice(0, 120);
  var codigo = String(p.codigo || '').replace(/\D/g, '');
  if (!texto || !codigo || !p.nueva) throw Err_('DATOS', 'Escriba su usuario, el código recibido y la contraseña nueva.');
  var nombreClave = texto.indexOf('@') >= 0 ? (String(texto).split('@')[0]) : texto;
  validarClave_(p.nueva, nombreClave);
  var maxIntentos = Math.max(1, Math.min(ajustes_().intentos, 10));
  var cache = CacheService.getScriptCache();
  var r = conBloqueo_(function () {
    var u = recBuscar_(ctx, texto);
    var raw = u && u.activo ? cache.get(recId_(u)) : null;
    var rec = null;
    if (raw) { try { rec = JSON.parse(raw); } catch (e) { rec = null; } }
    if (!u || !rec) { hashClave_(codigo, 'sal-falsa-para-igualar-tiempos'); return { fallo: u ? 'sin_codigo' : 'desconocido' }; }
    if (Date.now() > rec.vence) { cache.remove(recId_(u)); return { fallo: 'vencido', u: u }; }
    if (!iguales_(hashClave_(codigo, rec.sal), rec.h)) {
      rec.intentos = (Number(rec.intentos) || 0) + 1;
      if (rec.intentos >= maxIntentos) { cache.remove(recId_(u)); return { fallo: 'agotado', u: u }; }
      cache.put(recId_(u), JSON.stringify(rec), Math.max(1, Math.ceil((rec.vence - Date.now()) / 1000)));
      return { fallo: 'incorrecto', u: u };
    }
    var d = usuariosDe_(ctx);
    var f = Object.assign({}, d.filas[d.idx[u._id]]);
    f.sal = aleatorio_(24); f.hash = hashClave_(p.nueva, f.sal);
    f.version_sesion = (Number(f.version_sesion) || 1) + 1; f._upd_srv = ts_(ctx);
    reemplazarFila_(d, f);
    volcar_(ctx);
    cache.remove(recId_(u));                          // un solo uso
    cache.remove('fallos:' + f.usuario);              // levanta el bloqueo por intentos fallidos
    return { ok: true, u: f };
  });
  if (!r.ok) {
    bit_(ctx, 'clave_recuperar_fallido', r.u ? 'usuarios' : '', r.u ? r.u._id : '', { motivo: r.fallo, usuario: texto.slice(0, 60) }, { usuario: texto.slice(0, 60) });
    throw Err_('CODIGO', 'El código no es correcto o ya venció. Pida uno nuevo.');
  }
  bit_(ctx, 'clave_recuperada', 'usuarios', r.u._id, null, r.u);
  try {
    var esc = leerConfig_(ctx).escuela_nombre || 'Centro Escolar';
    MailApp.sendEmail({
      to: String(r.u.correo).trim().toLowerCase(), subject: 'Su contraseña fue cambiada',
      body: 'Hola ' + r.u.nombre + ',\n\nLa contraseña de su usuario en ' + esc + ' acaba de cambiarse con un código de recuperación. ' +
        'Si no fue usted, avise de inmediato al Director.',
      name: String(esc).slice(0, 80),
    });
  } catch (e) { console.error('aviso de cambio de clave: ' + (e && e.message || e)); }
  return { restablecida: true };
}

// El Director envía el código al correo de otra persona y, de paso, le levanta el bloqueo por intentos fallidos.
// (También puede escribirle una contraseña nueva directamente en «Editar usuario».)
function accionUsuariosRestablecerClave_(ctx, p) {
  var d = usuariosDe_(ctx);
  var i = d.idx[String(p.id || '')];
  var u = i === undefined ? null : d.filas[i];
  if (!u || u._del) throw Err_('DATOS', 'El usuario no existe.');
  CacheService.getScriptCache().remove('fallos:' + u.usuario);
  bit_(ctx, 'usuario_desbloquear', 'usuarios', u._id, { usuario: u.usuario });
  if (!correoValido_(String(u.correo || '').trim().toLowerCase())) {
    return { enviado: false, desbloqueado: true, mensaje: 'Se levantó el bloqueo, pero ' + u.nombre + ' no tiene correo registrado. Agréguelo en «Editar» o escríbale una contraseña nueva allí.' };
  }
  if (!u.activo) throw Err_('DATOS', 'El usuario está inactivo. Actívelo primero.');
  var ok = recEmitir_(ctx, u, 'director');
  if (!ok) throw Err_('CORREO', 'No se pudo enviar el correo (cuota diaria agotada o correo rechazado). Escríbale una contraseña nueva en «Editar».');
  return { enviado: true, desbloqueado: true, para: enmascarar_(u.correo) };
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

// Reglas de negocio por módulo (se registran en 35-reglas-*.gs). Cada una recibe
//   (ctx, d, fila, actual, anio, info)  con info = { nuevo, cambios }
// y lanza Err_('DATOS', mensaje) si no se debe guardar. Puede devolver { campo: valor } para completar campos derivados.
var REGLAS_ = {};
var REGLAS_ELIMINAR_ = {};

function etiquetaCampo_(mod, k) {
  for (var i = 0; i < mod.campos.length; i++) if (mod.campos[i].k === k) return mod.campos[i].et || k;
  return k;
}

// Combinaciones que no pueden repetirse (mod.unicos). Los valores vacíos no cuentan.
// Los textos se comparan sin importar mayúsculas ni espacios sobrantes (D-001 = d-001).
// Nombre legible para el mensaje: el campo de texto de la etiqueta; si son referencias, el nombre del módulo.
function rotuloBorrar_(mod, fila) {
  var e = Array.isArray(mod.etiqueta) ? mod.etiqueta : [mod.etiqueta], partes = [];
  for (var i = 0; i < e.length; i++) {
    var c = null;
    for (var j = 0; j < mod.campos.length; j++) if (mod.campos[j].k === e[i]) c = mod.campos[j];
    if (c && c.t !== 'ref' && fila[e[i]] !== '' && fila[e[i]] !== undefined) partes.push(String(fila[e[i]]));
  }
  return partes.length ? '“' + partes.join(' ') + '”' : 'este registro de «' + mod.titulo + '»';
}
function claveUnica_(v) { return typeof v === 'string' ? v.trim().toLowerCase() : v; }
function verificarUnicos_(mod, d, fila) {
  var us = mod.unicos || [];
  for (var u = 0; u < us.length; u++) {
    var combo = us[u], vacio = false;
    for (var k = 0; k < combo.length; k++) if (fila[combo[k]] === '' || fila[combo[k]] === null || fila[combo[k]] === undefined) vacio = true;
    if (vacio) continue;
    for (var i = 0; i < d.filas.length; i++) {
      var o = d.filas[i];
      if (o._del || o._id === fila._id) continue;
      var igual = true;
      for (var j = 0; j < combo.length; j++) if (claveUnica_(o[combo[j]]) !== claveUnica_(fila[combo[j]])) { igual = false; break; }
      if (igual) throw Err_('DATOS', 'Ya existe un registro con ' + combo.map(function (x) { return etiquetaCampo_(mod, x).toLowerCase(); }).join(' + ') + ' igual.');
    }
  }
}

// ¿Algún otro módulo todavía usa este registro? (módulos con protegido: true no se eliminan mientras tengan uso)
function usosDe_(ctx, mod, id, anio) {
  var usos = {};
  var anios = mod.ambito === 'a' ? [Number(anio)] : listarAnios_();
  Object.keys(MODULOS).forEach(function (k) {
    var m = MODULOS[k];
    if (m.soloServidor || m.clave === mod.clave) return;
    var cs = m.campos.filter(function (c) { return c.t === 'ref' && c.ref === mod.clave; });
    if (!cs.length) return;
    if (mod.ambito === 'a' && m.ambito !== 'a') return;
    var buckets = m.ambito === 'g' ? [0] : anios;
    buckets.forEach(function (a) {
      var dd = cargarMod_(ctx, m, a);
      dd.filas.forEach(function (f) {
        if (f._del) return;
        for (var i = 0; i < cs.length; i++) if (f[cs[i].k] === id) { usos[m.titulo] = (usos[m.titulo] || 0) + 1; return; }
      });
    });
  });
  return usos;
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
    if (c.eliminar && actual && !actual._del) {
      if (mod.protegido) {
        var usos = usosDe_(ctx, mod, c.id, c.anio);
        var lista = Object.keys(usos).map(function (t) { return usos[t] + ' en «' + t + '»'; });
        if (lista.length) throw Err_('DATOS', 'No se puede eliminar ' + (rotuloBorrar_(mod, actual)) + ': todavía se usa (' + lista.join(', ') + '). Si ya no se necesita, márquelo como inactivo.');
      }
      if (REGLAS_ELIMINAR_[mod.clave]) REGLAS_ELIMINAR_[mod.clave](ctx, d, actual, Number(c.anio) || 0);
    }
    var r = fusionar(actual, { campos: v ? v.valores : {}, eliminar: !!c.eliminar, base: c.base }, ts_(ctx), ctx.usuario._id);
    if (r.estado === 'rechazado') throw Err_('DATOS', r.mensaje);

    if (r.aplicados.length && actual) {   // la fila resultante debe seguir siendo válida (campos obligatorios)
      var datos = {};
      for (var k = 0; k < mod.campos.length; k++) datos[mod.campos[k].k] = r.fila[mod.campos[k].k];
      var full = validarFila(mod, datos, false);
      if (full.errores.length) throw Err_('DATOS', full.errores.map(function (e) { return e.mensaje; }).join('; '));
    }

    if (r.estado === 'creado' || r.aplicados.length) {
      r.fila._id = actual ? actual._id : c.id;
      verificarUnicos_(mod, d, r.fila);
      var regla = REGLAS_[mod.clave];
      if (regla) {
        var derivados = regla(ctx, d, r.fila, actual, Number(c.anio) || 0, { nuevo: r.estado === 'creado', cambios: r.aplicados });
        for (var dk in derivados || {}) {
          if (r.fila[dk] !== derivados[dk]) { r.fila[dk] = derivados[dk]; r.fila._cv[dk] = ts_(ctx); if (r.despues) r.despues[dk] = derivados[dk]; }
        }
      }
    }

    if (r.estado === 'creado') {
      r.fila._id = c.id; r.fila._creado = ahoraLocal_(ts_(ctx));
      agregarFila_(d, r.fila);
      bit_(ctx, 'crear', mod.clave, c.id, r.despues);
    } else if (r.estado === 'eliminado') {
      reemplazarFila_(d, r.fila);
      var snap = {};
      for (var sk = 0; sk < mod.campos.length; sk++) snap[mod.campos[sk].k] = actual[mod.campos[sk].k];
      bit_(ctx, 'eliminar', mod.clave, c.id, { motivo: typeof c.motivo === 'string' ? c.motivo.slice(0, 200) : '', registro: snap });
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
  sembrarPersonal_(ctx, anio);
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

// ===== servidor/35-reglas-personal.gs =====
// ---------- Reglas de negocio del personal docente (el servidor decide; la web solo avisa antes) ----------

function confPersonal_(ctx) { return ctx.confP || (ctx.confP = configPersonal(leerConfig_(ctx))); }
function vivas_(ctx, clave, anio) {
  return cargarMod_(ctx, MODULOS[clave], anio).filas.filter(function (f) { return !f._del; });
}
function hoyLocal_() { return ahoraLocal_().slice(0, 10); }
function exigir_(res) { if (res.errores.length) throw Err_('DATOS', res.errores.join(' ')); }
// `id` fijo para lo sembrado: así un respaldo restaurado en un servidor nuevo no duplica tipos ni feriados.
function nuevaFilaSistema_(ctx, campos, id) {
  var r = fusionar(null, { campos: campos }, ts_(ctx), 'sistema');
  r.fila._id = id || uid();
  r.fila._creado = ahoraLocal_(ts_(ctx));
  return r.fila;
}

// Primera vez: tipos de permiso predeterminados. Cada año: feriados propuestos (el Director los ajusta).
function sembrarPersonal_(ctx, anio) {
  var P = props_();
  var faltaTipos = !P.SEM_TIPOS, faltaBloques = !P.SEM_BLOQUES;
  var faltaFer = anio >= 2020 && anio <= 2100 && !P['SEM_FER_' + anio] && !!P['ID_ANIO_' + anio];
  if (!faltaTipos && !faltaFer && !faltaBloques) return;
  conBloqueo_(function () {
    PROPS_ = null;
    var marcas = {}, n = 0;
    if (!prop_('SEM_TIPOS')) {
      var dt = cargarMod_(ctx, MODULOS.tipos_permiso, 0);
      TIPOS_PERMISO_BASE.forEach(function (t) {
        if (dt.filas.some(function (f) { return !f._del && f.codigo === t.codigo; })) return;
        agregarFila_(dt, nuevaFilaSistema_(ctx, { codigo: t.codigo, nombre: t.nombre, limite_dias: t.limite_dias, color: t.color, estado: 'Activo' }, 'tipoperm' + String(t.codigo).toLowerCase())); n++;
      });
      marcas.SEM_TIPOS = '1';
    }
    if (!prop_('SEM_BLOQUES')) {
      var db = cargarMod_(ctx, MODULOS.bloques_horario, 0);
      BLOQUES_BASE.forEach(function (b) {
        if (db.filas.some(function (f) { return !f._del && f.turno === b.turno && f.numero === b.numero; })) return;
        agregarFila_(db, nuevaFilaSistema_(ctx, { turno: b.turno, numero: b.numero, tipo: b.tipo, inicio: b.inicio, fin: b.fin }, 'bloque' + b.turno.slice(0, 3).toLowerCase() + ('0' + b.numero).slice(-2))); n++;
      });
      marcas.SEM_BLOQUES = '1';
    }
    if (anio && !prop_('SEM_FER_' + anio) && prop_('ID_ANIO_' + anio)) {
      var df = cargarMod_(ctx, MODULOS.feriados, 0);
      feriadosPredeterminados(anio).forEach(function (f) {
        if (df.filas.some(function (x) { return !x._del && x.fecha === f.fecha; })) return;
        agregarFila_(df, nuevaFilaSistema_(ctx, { fecha: f.fecha, descripcion: f.descripcion }, 'feriado' + f.fecha.replace(/-/g, ''))); n++;
      });
      marcas['SEM_FER_' + anio] = '1';
    }
    volcar_(ctx);
    setProps_(marcas);
    if (n) bit_(ctx, 'sembrado', 'personal', '', { registros: n, anio: anio });
  });
}

// ---------- permisos ----------
REGLAS_.permisos = function (ctx, d, fila, actual, anio, info) {
  if (!info.nuevo && info.cambios.every(function (k) { return k === 'obs' || k === 'partida'; })) return {};
  var res = reglasPermiso({
    fila: fila, nuevo: info.nuevo, permisos: d.filas, docentes: vivas_(ctx, 'docentes', 0), plazas: vivas_(ctx, 'plazas', 0),
    tipos: vivas_(ctx, 'tipos_permiso', 0), feriados: conjuntoFeriados(vivas_(ctx, 'feriados', 0)), cfg: confPersonal_(ctx), anio: anio,
  });
  exigir_(res);
  return { jornada_min: res.derivados.jornada_min };
};

// ---------- llegadas tardías, salidas tempranas e inasistencias ----------
REGLAS_.asistencia = function (ctx, d, fila, actual, anio, info) {
  var res = reglasAsistencia({
    fila: fila, nuevo: info.nuevo, docentes: vivas_(ctx, 'docentes', 0), plazas: vivas_(ctx, 'plazas', 0), permisos: vivas_(ctx, 'permisos', anio),
    cfg: confPersonal_(ctx), feriados: conjuntoFeriados(vivas_(ctx, 'feriados', 0)), anio: anio, hoy: hoyLocal_(),
  });
  exigir_(res);
  return { minutos: res.derivados.minutos, hora: res.derivados.hora };
};

// ---------- tipos de permiso: el código no cambia una vez creado (los reportes se basan en él) ----------
REGLAS_.tipos_permiso = function (ctx, d, fila, actual) {
  if (actual && actual.codigo !== fila.codigo) throw Err_('DATOS', 'El código de un tipo de permiso no se puede cambiar. Cree uno nuevo e inactive este.');
  return {};
};

// ---------- expedientes: un solo expediente por docente (ya lo exigen los únicos); el DUI se valida en el esquema ----------

// ===== servidor/36-reglas-academico.gs =====
// ---------- Reglas del área académica: carga, horario, reservas y suplencias ----------
// Los choques de horario se revisan aquí, con las mismas funciones que usa la pantalla para avisar.

function ctxAcademico_(ctx, anio) {
  return {
    docentes: vivas_(ctx, 'docentes', 0), plazas: vivas_(ctx, 'plazas', 0), secciones: vivas_(ctx, 'secciones', anio), materias: vivas_(ctx, 'materias', 0),
    bloques: vivas_(ctx, 'bloques_horario', 0), aulas: vivas_(ctx, 'aulas', 0), carga: vivas_(ctx, 'carga', anio), clases: vivas_(ctx, 'clases', anio),
    noDisp: vivas_(ctx, 'no_disponible', anio), cfg: confPersonal_(ctx),
  };
}

REGLAS_.carga = function (ctx, d, fila, actual, anio, info) {
  var a = ctxAcademico_(ctx, anio);
  exigir_(reglasCarga({
    fila: fila, nuevo: info.nuevo, carga: d.filas.filter(function (f) { return !f._del; }), secciones: a.secciones, materias: a.materias, docentes: a.docentes,
    plazas: a.plazas, plan: vivas_(ctx, 'plan_estudios', 0), bloques: a.bloques,
  }));
  if (actual && actual.docente !== fila.docente && true) {
    // cambiar de docente una carga que ya tiene clases: las clases deben seguir sin chocar
    var cl = a.clases.filter(function (c) { return c.carga === fila._id; });
    if (cl.length) {
      var res = conflictosHorario({
        clases: a.clases, carga: a.carga.map(function (c) { return c._id === fila._id ? fila : c; }), secciones: a.secciones, bloques: a.bloques, noDisp: a.noDisp,
        aulas: a.aulas, plazas: a.plazas, docentes: a.docentes, cfg: a.cfg,
      }).filter(function (x) { return x.tipo === 'docente' && x.ids.some(function (id) { return cl.some(function (c) { return c._id === id; }); }); });
      if (res.length) throw Err_('DATOS', 'Al cambiar de docente se produciría un choque de horario: ' + res[0].texto + '.');
    }
  }
  // las clases guardan una copia del docente: se actualiza solo si cambia (la hace el servidor al guardar la clase)
  return {};
};

REGLAS_ELIMINAR_.carga = function (ctx, d, actual, anio) {
  var n = vivas_(ctx, 'clases', anio).filter(function (c) { return c.carga === actual._id; }).length;
  if (n) throw Err_('DATOS', 'Esta carga tiene ' + n + ' clase(s) en el horario. Quite primero esas clases.');
};

REGLAS_.clases = function (ctx, d, fila, actual, anio, info) {
  var a = ctxAcademico_(ctx, anio);
  var res = reglasClase({
    fila: fila, nuevo: info.nuevo, clases: d.filas.filter(function (f) { return !f._del; }), carga: a.carga, secciones: a.secciones, bloques: a.bloques, noDisp: a.noDisp,
    aulas: a.aulas, plazas: a.plazas, docentes: a.docentes, cfg: a.cfg,
  });
  exigir_(res);
  return { docente: res.derivados.docente, materia: res.derivados.materia, aula: res.derivados.aula };
};

REGLAS_ELIMINAR_.clases = function (ctx, d, actual, anio) {
  var n = vivas_(ctx, 'suplencias', anio).filter(function (s) { return s.clase === actual._id; }).length;
  if (n) throw Err_('DATOS', 'Esta clase tiene ' + n + ' suplencia(s) registrada(s). Elimínelas primero si fue un error.');
};

REGLAS_.reservas = function (ctx, d, fila, actual, anio, info) {
  var a = ctxAcademico_(ctx, anio);
  exigir_(reglasReserva({
    fila: fila, nuevo: info.nuevo, reservas: d.filas.filter(function (f) { return !f._del; }), clases: a.clases, bloques: a.bloques, aulas: a.aulas, docentes: a.docentes,
    feriados: conjuntoFeriados(vivas_(ctx, 'feriados', 0)), anio: anio,
  }));
  return {};
};

REGLAS_.suplencias = function (ctx, d, fila, actual, anio, info) {
  var a = ctxAcademico_(ctx, anio);
  var res = reglasSuplencia({
    fila: fila, nuevo: info.nuevo, suplencias: d.filas.filter(function (f) { return !f._del; }), clases: a.clases, carga: a.carga, bloques: a.bloques, docentes: a.docentes,
    permisos: vivas_(ctx, 'permisos', anio), asistencia: vivas_(ctx, 'asistencia', anio), secciones: a.secciones,
  });
  exigir_(res);
  return { ausente: res.derivados.ausente };
};

// Los horarios de las plazas y las franjas no se pueden dejar en un estado que rompa clases ya asignadas sin avisar.
REGLAS_.bloques_horario = function (ctx, d, fila, actual) {
  {
    var a = horaAMin(fila.inicio), z = horaAMin(fila.fin);
    if (a === null || z === null || z <= a) throw Err_('DATOS', 'La hora de fin de la franja debe ser posterior a la de inicio.');
    var otros = d.filas.filter(function (f) { return !f._del && f._id !== fila._id && f.turno === fila.turno; });
    for (var i = 0; i < otros.length; i++) if (solapan(fila, otros[i])) throw Err_('DATOS', 'La franja se cruza con la franja ' + otros[i].numero + ' del mismo turno.');
  }
  return {};
};

REGLAS_.comite_integrantes = function (ctx, d, fila, actual, anio, info) {
  var doc = vivas_(ctx, 'docentes', 0).filter(function (x) { return x._id === fila.docente; })[0];
  if (doc && info.nuevo && doc.estado === 'Inactivo') throw Err_('DATOS', doc.nombre + ' está deshabilitado.');
  return {};
};

// ===== servidor/37-reglas-agenda.gs =====
// ---------- Reglas de la agenda: eventos, entregas y avisos ----------

REGLAS_.eventos = function (ctx, d, fila, actual, anio) {
  exigir_(reglasEvento({ fila: fila, anio: anio }));
  return {};
};

REGLAS_.entregas_estado = function (ctx, d, fila, actual, anio) {
  var entrega = vivas_(ctx, 'entregas', anio).filter(function (e) { return e._id === fila.entrega; })[0];
  var res = reglasEntregaEstado({ fila: fila, entrega: entrega, docentes: vivas_(ctx, 'docentes', 0) });
  exigir_(res);
  return res.derivados;
};

REGLAS_.avisos = function (ctx, d, fila, actual, anio) {
  exigir_(reglasAviso({ fila: fila, anio: anio }));
  return {};
};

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

// ===== servidor/45-config.gs =====
// ---------- Configuración de la escuela ----------
// Las opciones y su validación viven en compartido/config-escuela.js (las mismas reglas que usa la web).
// En la hoja CONFIG cada opción es una fila clave/valor (texto; listas y tablas en JSON).
// Solo el Director puede cambiarla; cada cambio queda en la bitácora con el valor anterior y el nuevo.
//
// Para no leer la hoja en cada solicitud, lo que el servidor necesita siempre (seguridad, respaldos, zona horaria,
// roles propios y módulos apagados) se copia a dos propiedades del script al guardar: CFG_AJUSTES y CFG_PLANTILLA.

var AJUSTES_ = null;
var AJUSTES_FUENTE_ = null;

function ajustesDe_(t) {
  return {
    escuela: t.escuela_nombre,
    zonaMs: offsetZona(t.zona_horaria) * 60000,
    fiscalMes: MESES.indexOf(t.fiscal_mes_inicio) + 1 || 1,
    claveMin: t.seg_clave_min,
    intentos: t.seg_intentos_max,
    bloqueoSeg: t.seg_bloqueo_min * 60,
    sesionDias: t.seg_sesion_dias,
    respFrecuencia: t.resp_frecuencia,
    respHora: t.resp_hora,
    respCopias: t.resp_copias,
    respCarpeta: idCarpeta(t.resp_carpeta) || '',
    avisos: { activo: t.avisos_activo, destinatarios: t.avisos_destinatarios, eventos: t.avisos_eventos },
  };
}

// Valores vigentes; sin configuración guardada se usan los de fábrica (los mismos de siempre).
function ajustes_() {
  var p = props_();
  if (AJUSTES_FUENTE_ !== p || !AJUSTES_) {
    var crudo = p.CFG_AJUSTES, a = null;
    if (crudo) { try { a = JSON.parse(crudo); } catch (e) { a = null; } }
    AJUSTES_ = a || ajustesDe_(configDefecto());
    AJUSTES_FUENTE_ = p;
  }
  return AJUSTES_;
}

function cargarPlantilla_() {
  var crudo = prop_('CFG_PLANTILLA'), t = null;
  if (crudo) { try { t = JSON.parse(crudo); } catch (e) { t = null; } }
  fijarPlantilla(t || plantillaDe(configDefecto()));
}

function leerConfig_(ctx) {
  if (ctx.cfgTxt) return ctx.cfgTxt;
  var out = configATextos(configDefecto());
  var h = ssGlobal_(ctx).getSheetByName('CONFIG');
  if (h && h.getLastRow() > 0) {
    var v = h.getRange(1, 1, h.getLastRow(), 2).getValues();
    for (var r = 0; r < v.length; r++) if (v[r][0] in out) out[v[r][0]] = String(v[r][1]);
  }
  ctx.cfgTxt = out;
  return out;
}

function escribirConfigHoja_(ss, textos) {
  var h = ss.getSheetByName('CONFIG') || ss.insertSheet('CONFIG');
  var filas = CONFIG_ORDEN.map(function (k) { return [k, textos[k]]; });
  var total = Math.max(h.getLastRow(), filas.length);
  while (filas.length < total) filas.push(['', '']);
  if (h.getMaxRows() < total) h.insertRowsAfter(h.getMaxRows(), total - h.getMaxRows());
  var rango = h.getRange(1, 1, total, 2);
  rango.setNumberFormat('@');   // texto: Sheets no convierte 'true', fechas ni números
  rango.setValues(filas);
}

function ctxValidacion_() {
  return { modulos: modulosSincronizables(), rutas: null, roles: [] };
}

// Avisos por correo (si la escuela los activó). Nunca incluyen datos sensibles ni valores de la configuración.
function avisar_(evento, asunto, cuerpo) {
  try {
    var a = ajustes_().avisos;
    if (!a || !a.activo || !a.destinatarios.length || a.eventos.indexOf(evento) < 0) return false;
    MailApp.sendEmail(a.destinatarios.join(','), '[' + ajustes_().escuela + '] ' + asunto, cuerpo);
    return true;
  } catch (e) {
    console.error('aviso por correo: ' + (e && e.message || e));
    return false;
  }
}

var ORIGENES_CONFIG_ = { manual: 'config_guardar', asistente: 'config_asistente', restablecer: 'config_restablecer', importar: 'config_importar' };

function accionConfigGuardar_(ctx, p) {
  var cambios = p.config && typeof p.config === 'object' && !Array.isArray(p.config) ? p.config : null;
  if (!cambios) throw Err_('DATOS', 'No se recibió la configuración.');
  var accion = ORIGENES_CONFIG_[p.origen || 'manual'];
  if (!accion) throw Err_('DATOS', 'Origen de cambio no válido.');
  var res = conBloqueo_(function () {
    PROPS_ = null; AJUSTES_FUENTE_ = null; ctx.cfgTxt = null;
    var actual = configDeTextos(leerConfig_(ctx));
    if (p.rev !== undefined && Number(p.rev) !== actual.config_rev) throw Err_('CONFLICTO', 'Otra persona cambió la configuración mientras usted la editaba. Recargue la página y vuelva a intentar.');
    var v = validarConfig(actual, cambios, ctxValidacion_());
    if (v.errores.length) throw Err_('DATOS', v.errores.slice(0, 6).map(function (e) { return e.mensaje; }).join('\n'));
    var nueva = v.config;

    // un rol propio no se puede quitar mientras haya usuarios con ese rol
    var nombresRoles = nueva.roles_personalizados.map(function (r) { return r.nombre; });
    var ocupados = {};
    usuariosDe_(ctx).filas.forEach(function (u) {
      if (!u._del && ROLES.indexOf(u.rol) < 0 && nombresRoles.indexOf(u.rol) < 0) ocupados[u.rol] = (ocupados[u.rol] || 0) + 1;
    });
    var faltan = Object.keys(ocupados);
    if (faltan.length) throw Err_('DATOS', 'El rol “' + faltan[0] + '” está asignado a ' + ocupados[faltan[0]] + ' usuario(s). Cámbieles el rol antes de quitarlo.');

    // carpeta de respaldos: debe existir y ser accesible
    if (nueva.resp_carpeta !== actual.resp_carpeta && nueva.resp_carpeta) {
      var idc = idCarpeta(nueva.resp_carpeta);
      if (!idc) throw Err_('DATOS', 'La carpeta de respaldos no es válida: pegue el enlace de la carpeta de Drive o su id.');
      var carpeta = null;
      try { carpeta = DriveApp.getFolderById(idc); } catch (e) { carpeta = null; }
      if (!carpeta) throw Err_('DATOS', 'No se pudo abrir la carpeta de Drive indicada. Verifique el enlace y que la cuenta del sistema tenga acceso.');
      nueva.resp_carpeta = idc;
    }

    var lista = diffConfig(actual, nueva);
    if (!lista.length) return { sinCambios: true, textos: leerConfig_(ctx) };

    nueva.config_rev = actual.config_rev + 1;
    var plantilla = JSON.stringify(plantillaDe(nueva)), ajuste = JSON.stringify(ajustesDe_(nueva));
    if (plantilla.length > 8500) throw Err_('DATOS', 'Los roles propios tienen demasiadas reglas de acceso: simplifíquelas.');
    var textos = configATextos(nueva);
    escribirConfigHoja_(ssGlobal_(ctx), textos);
    setProps_({ CFG_PLANTILLA: plantilla, CFG_AJUSTES: ajuste });
    AJUSTES_FUENTE_ = null;
    fijarPlantilla(plantillaDe(nueva));
    ctx.cfgTxt = textos;
    return { sinCambios: false, textos: textos, lista: lista, horaCambio: actual.resp_hora !== nueva.resp_hora, antes: actual };
  });

  if (res.sinCambios) return { config: res.textos, cambios: 0 };

  // bitácora: un renglón por grupo de opciones, con el valor anterior y el nuevo
  var porGrupo = {};
  res.lista.forEach(function (c) { (porGrupo[c.grupo] = porGrupo[c.grupo] || []).push(c.et + ': ' + c.antes + ' → ' + c.despues); });
  Object.keys(porGrupo).forEach(function (g) { bit_(ctx, accion, 'config', g, (p.nota ? String(p.nota).slice(0, 80) + ' · ' : '') + porGrupo[g].join(' | ')); });

  var aviso = '';
  if (res.horaCambio) {
    try { instalarRespaldoDiario(); } catch (e) { aviso = 'El respaldo automático no pudo reprogramarse: ' + (e && e.message || e); }
  }
  avisar_('Cambios en la configuración', 'Se cambió la configuración', ctx.usuario.nombre + ' modificó: ' + res.lista.map(function (c) { return c.et; }).slice(0, 15).join(', ') + '.');
  return { config: res.textos, cambios: res.lista.length, aviso: aviso };
}

// Últimos cambios de configuración (se buscan en la bitácora, de lo más nuevo a lo más viejo).
function accionConfigHistorial_(ctx, p) {
  var tam = Math.min(Number(p.tam) || 40, 100);
  var info = asegurarHoja_(ssGlobal_(ctx), MODULOS.bitacora);
  var ultima = info.hoja.getLastRow();
  var eventos = [];
  var fin = ultima, vistas = 0;
  while (fin >= 2 && eventos.length < tam && vistas < 4000) {
    var ini = Math.max(fin - 499, 2);
    var vals = info.hoja.getRange(ini, 1, fin - ini + 1, info.cols.length).getValues();
    for (var r = vals.length - 1; r >= 0 && eventos.length < tam; r--) {
      var f = {};
      for (var c = 0; c < info.cols.length; c++) f[info.cols[c]] = desdeCelda_(MODULOS.bitacora, info.cols[c], vals[r][c]);
      if (f.modulo === 'config' && String(f.accion).indexOf('config_') === 0) eventos.push({ fecha: f.fecha, usuario: f.usuario, accion: f.accion, grupo: f.registro, detalle: f.detalle });
    }
    vistas += fin - ini + 1;
    fin = ini - 1;
  }
  return { eventos: eventos };
}

// ===== servidor/50-respaldo.gs =====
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

// ===== servidor/60-correo.gs =====
// ---------- Correo: envío de expedientes a los docentes ----------
// El correo sale de la cuenta que desplegó el sistema (MailApp). El servidor usa SIEMPRE el correo
// guardado del docente, nunca el que mande el cliente, y solo adjunta un PDF.

var MAX_PDF_BYTES = 1200000;

function correoValido_(c) {
  return typeof c === 'string' && c.length <= 120 && /^[^\s@,;<>]+@[^\s@,;<>]+\.[^\s@,;<>]+$/.test(c);
}

function accionCorreoCuota_(ctx) {
  return { cuota: MailApp.getRemainingDailyQuota() };
}

function accionExpedientesEnviar_(ctx, p) {
  var docente = String(p.docente || '');
  var asunto = String(p.asunto || '').trim();
  var mensaje = String(p.mensaje || '');
  var archivo = String(p.archivo || 'expediente.pdf').replace(/[^A-Za-z0-9._-]+/g, '_').slice(0, 80);
  if (!/\.pdf$/i.test(archivo)) archivo += '.pdf';
  if (!asunto || asunto.length > 150 || /[\r\n]/.test(asunto)) throw Err_('DATOS', 'El asunto es obligatorio, de una sola línea y de hasta 150 caracteres.');
  if (!mensaje.trim() || mensaje.length > 3000) throw Err_('DATOS', 'El mensaje es obligatorio y puede tener hasta 3000 caracteres.');
  if (typeof p.pdf !== 'string' || !p.pdf || p.pdf.length > Math.ceil(MAX_PDF_BYTES * 4 / 3) + 8) throw Err_('DATOS', 'El PDF falta o es demasiado grande.');
  var d = cargarMod_(ctx, MODULOS.docentes, null);
  var fila = d.filas[d.idx[docente]];
  if (!fila || fila._del) throw Err_('DATOS', 'El docente no existe.');
  var destino = String(fila.correo || '').trim().toLowerCase();
  if (!correoValido_(destino)) throw Err_('DATOS', fila.nombre + ' no tiene un correo válido guardado.');
  var bytes;
  try { bytes = Utilities.base64Decode(p.pdf); } catch (e) { throw Err_('DATOS', 'El PDF no se pudo leer.'); }
  if (!bytes || bytes.length < 100 || bytes.length > MAX_PDF_BYTES || bytes[0] !== 37 || bytes[1] !== 80 || bytes[2] !== 68 || bytes[3] !== 70) throw Err_('DATOS', 'El archivo adjunto no es un PDF válido.');
  if (MailApp.getRemainingDailyQuota() < 1) throw Err_('CUOTA', 'Se agotó la cuota diaria de correos de Google. Continúe mañana.');
  var cfg = leerConfig_(ctx);
  MailApp.sendEmail({
    to: destino, subject: asunto, body: mensaje,
    name: String(cfg.escuela_nombre || 'Centro Escolar').slice(0, 80),
    attachments: [Utilities.newBlob(bytes, 'application/pdf', archivo)],
  });
  bit_(ctx, 'correo_expediente', 'docentes', docente, { para: destino, archivo: archivo, bytes: bytes.length });
  return { enviado: true, para: destino, cuota: MailApp.getRemainingDailyQuota() };
}

// ===== servidor/61-archivos.gs =====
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

// ===== servidor/62-calendario.gs =====
// ---------- Google Calendar ----------
// Publica los eventos y las fechas límite de entregas en un calendario de Google (de la cuenta que instaló el sistema).
// La tabla calendar_enlaces recuerda qué evento de Google corresponde a cada registro, así publicar es repetible:
// crea lo nuevo, actualiza lo que cambió y quita lo que se eliminó.

var MAX_OPS_CALENDARIO = 120;

function calConfig_(ctx) {
  var t = configDeTextos(leerConfig_(ctx));
  return { activo: t.cal_activo === true, nombre: String(t.cal_nombre || 'Calendario escolar').slice(0, 100) || 'Calendario escolar', recordatorio: Math.max(0, Math.min(10080, Number(t.cal_recordatorio_min) || 0)) };
}

function calObtener_(nombre, crear) {
  var lista = CalendarApp.getCalendarsByName(nombre);
  for (var i = 0; i < lista.length; i++) if (lista[i].isOwnedByMe()) return lista[i];
  return crear ? CalendarApp.createCalendar(nombre, { timeZone: 'America/El_Salvador' }) : null;
}

function huella_(s) {
  var h = 5381;
  for (var i = 0; i < s.length; i++) h = ((h * 33) ^ s.charCodeAt(i)) >>> 0;
  return h.toString(36);
}

function fechaLocal_(iso, dias) {
  var p = iso.split('-');
  return new Date(Number(p[0]), Number(p[1]) - 1, Number(p[2]) + (dias || 0));
}
function conHora_(iso, hm) {
  var p = iso.split('-'), h = String(hm || '00:00').split(':');
  return new Date(Number(p[0]), Number(p[1]) - 1, Number(p[2]), Number(h[0]), Number(h[1]));
}

// Lo que debería existir en Google según los datos del sistema.
function calDeseados_(ctx, anio) {
  var out = {};
  vivas_(ctx, 'eventos', anio).forEach(function (e) {
    var tipo = e.hasta && e.hasta > e.fecha ? 'varios' : 'dia';
    out['evento|' + e._id] = {
      tipo: 'evento', ref: e._id, titulo: e.titulo + (e.turno && e.turno !== 'Todos' ? ' (' + e.turno + ')' : ''), lugar: e.lugar || '',
      descripcion: [e.tipo, e.descripcion].filter(Boolean).join('. '), fecha: e.fecha, hasta: e.hasta || '', inicio: e.inicio || '', fin: e.fin || '', destino: e.turno || 'Todos', modo: tipo,
    };
  });
  vivas_(ctx, 'entregas', anio).forEach(function (e) {
    out['entrega|' + e._id] = {
      tipo: 'entrega', ref: e._id, titulo: 'Entrega: ' + e.nombre, lugar: '', descripcion: e.descripcion || '', fecha: e.fecha_limite, hasta: '', inicio: '', fin: '', destino: e.destino || 'Todos', modo: 'dia',
    };
  });
  return out;
}

function calHuellaDe_(x) {
  return huella_([x.titulo, x.lugar, x.descripcion, x.fecha, x.hasta, x.inicio, x.fin].join('|'));
}

function calInvitados_(ctx, destino) {
  var docs = destinatarios({ destino: destino, docentes: vivas_(ctx, 'docentes', 0), plazas: vivas_(ctx, 'plazas', 0) });
  var vistos = {}, out = [];
  docs.forEach(function (d) {
    var c = String(d.correo || '').trim().toLowerCase();
    if (correoValido_(c) && !vistos[c]) { vistos[c] = true; out.push(c); }
  });
  return out.slice(0, 100);
}

function calCrearEvento_(cal, x, invitados, recordatorio) {
  var op = { location: x.lugar, description: x.descripcion };
  if (invitados && invitados.length) { op.guests = invitados.join(','); op.sendInvites = true; }
  var ev;
  if (x.inicio) {
    var fin = x.fin || x.inicio;
    var ultimo = x.hasta && x.hasta > x.fecha ? x.hasta : x.fecha;
    ev = cal.createEvent(x.titulo, conHora_(x.fecha, x.inicio), conHora_(ultimo, x.fin || x.inicio), op);
  } else {
    ev = x.hasta && x.hasta > x.fecha ? cal.createAllDayEvent(x.titulo, fechaLocal_(x.fecha), fechaLocal_(x.hasta, 1), op) : cal.createAllDayEvent(x.titulo, fechaLocal_(x.fecha), op);
  }
  ev.removeAllReminders();
  if (recordatorio > 0) ev.addPopupReminder(recordatorio);
  return ev;
}

function calActualizarEvento_(ev, x) {
  ev.setTitle(x.titulo); ev.setLocation(x.lugar); ev.setDescription(x.descripcion);
  if (x.inicio) {
    var ultimo = x.hasta && x.hasta > x.fecha ? x.hasta : x.fecha;
    ev.setTime(conHora_(x.fecha, x.inicio), conHora_(ultimo, x.fin || x.inicio));
  } else if (x.hasta && x.hasta > x.fecha) ev.setAllDayDates(fechaLocal_(x.fecha), fechaLocal_(x.hasta, 1));
  else ev.setAllDayDate(fechaLocal_(x.fecha));
}

function accionCalendarEstado_(ctx, p) {
  var c = calConfig_(ctx);
  var enlaces = vivas_(ctx, 'calendar_enlaces', 0).filter(function (e) { return e.anio === Number(p.anio); });
  var deseados = c.activo ? calDeseados_(ctx, Number(p.anio)) : {};
  var pendientes = 0;
  var porClave = {};
  enlaces.forEach(function (e) { porClave[e.tipo + '|' + e.ref] = e; });
  Object.keys(deseados).forEach(function (k) { var e = porClave[k]; if (!e || e.huella !== calHuellaDe_(deseados[k])) pendientes++; });
  enlaces.forEach(function (e) { if (!deseados[e.tipo + '|' + e.ref]) pendientes++; });
  return { activo: c.activo, nombre: c.nombre, publicados: enlaces.length, pendientes: c.activo ? pendientes : 0 };
}

function accionCalendarPublicar_(ctx, p) {
  var c = calConfig_(ctx), anio = Number(p.anio);
  if (!c.activo) throw Err_('DATOS', 'Google Calendar está desactivado. Actívelo en Configuración → Datos y respaldos → Google Calendar.');
  if (!anio || !prop_('ID_ANIO_' + anio)) throw Err_('DATOS', 'El año no existe.');
  var invitar = p.invitar === true;
  var res = { creados: 0, actualizados: 0, quitados: 0, errores: 0, pendientes: 0 };
  conBloqueo_(function () {
    PROPS_ = null;
    var cal = calObtener_(c.nombre, true);
    var d = cargarMod_(ctx, MODULOS.calendar_enlaces, 0);
    var enlaces = {};
    d.filas.forEach(function (e) { if (!e._del && e.anio === anio) enlaces[e.tipo + '|' + e.ref] = e; });
    var deseados = calDeseados_(ctx, anio), ops = 0;
    Object.keys(deseados).forEach(function (k) {
      var x = deseados[k], e = enlaces[k], h = calHuellaDe_(x);
      if (e && e.huella === h) return;
      if (ops >= MAX_OPS_CALENDARIO) { res.pendientes++; return; }
      ops++;
      try {
        var ev = e && e.cal_id ? cal.getEventById(e.cal_id) : null;
        if (ev) { calActualizarEvento_(ev, x); res.actualizados++; }
        else { ev = calCrearEvento_(cal, x, invitar ? calInvitados_(ctx, x.destino) : [], c.recordatorio); res.creados++; }
        var campos = { tipo: x.tipo, ref: x.ref, anio: anio, cal_id: ev.getId(), huella: h };
        if (e) {
          var f = Object.assign({}, e, campos); f._upd_srv = ts_(ctx); reemplazarFila_(d, f);
        } else {
          var r = fusionar(null, { campos: campos }, ts_(ctx), ctx.usuario._id); r.fila._id = uid(); r.fila._creado = ahoraLocal_(ts_(ctx)); agregarFila_(d, r.fila);
        }
      } catch (err) { res.errores++; console.error('calendar: ' + (err && err.message)); }
    });
    Object.keys(enlaces).forEach(function (k) {
      if (deseados[k]) return;
      var e = enlaces[k];
      if (ops >= MAX_OPS_CALENDARIO) { res.pendientes++; return; }
      ops++;
      try {
        var ev = e.cal_id ? cal.getEventById(e.cal_id) : null;
        if (ev) ev.deleteEvent();
        var f = Object.assign({}, e); f._del = 1; f._upd_srv = ts_(ctx); reemplazarFila_(d, f);
        res.quitados++;
      } catch (err) { res.errores++; console.error('calendar: ' + (err && err.message)); }
    });
    volcar_(ctx);
  });
  bit_(ctx, 'calendar_publicar', 'eventos', String(anio), res);
  return res;
}

function accionCalendarQuitar_(ctx, p) {
  var c = calConfig_(ctx), anio = Number(p.anio), quitados = 0;
  conBloqueo_(function () {
    PROPS_ = null;
    var cal = calObtener_(c.nombre, false);
    var d = cargarMod_(ctx, MODULOS.calendar_enlaces, 0);
    d.filas.forEach(function (e) {
      if (e._del || e.anio !== anio) return;
      try { var ev = cal && e.cal_id ? cal.getEventById(e.cal_id) : null; if (ev) ev.deleteEvent(); } catch (err) { console.error('calendar: ' + (err && err.message)); }
      var f = Object.assign({}, e); f._del = 1; f._upd_srv = ts_(ctx); reemplazarFila_(d, f); quitados++;
    });
    volcar_(ctx);
  });
  bit_(ctx, 'calendar_quitar', 'eventos', String(anio), { quitados: quitados });
  return { quitados: quitados };
}

// ===== servidor/90-api.gs =====
// ---------- Entrada web ----------
// POST con cuerpo de texto JSON (sin preflight CORS). El token viaja en el cuerpo, nunca en la URL.

var ACCIONES_ = {
  ping: { publica: true, fn: function (ctx) { return accionPing_(ctx); } },
  setup: { publica: true, fn: function (ctx, p) { return accionSetup_(ctx, p); } },
  login: { publica: true, fn: function (ctx, p) { return accionLogin_(ctx, p); } },
  'clave.recuperar': { publica: true, fn: function (ctx, p) { return accionClaveRecuperar_(ctx, p); } },
  'clave.restablecer': { publica: true, fn: function (ctx, p) { return accionClaveRestablecer_(ctx, p); } },
  sesion: { fn: function (ctx) { return accionSesion_(ctx); } },
  sync: { fn: function (ctx, p) { return accionSync_(ctx, p); } },
  'cuenta.cambiarClave': { fn: function (ctx, p) { return accionCambiarClave_(ctx, p); } },
  'usuarios.listar': { roles: ['Director'], fn: function (ctx) { return accionUsuariosListar_(ctx); } },
  'usuarios.restablecerClave': { roles: ['Director'], fn: function (ctx, p) { return accionUsuariosRestablecerClave_(ctx, p); } },
  'usuarios.guardar': { roles: ['Director'], fn: function (ctx, p) { return accionUsuariosGuardar_(ctx, p); } },
  'config.guardar': { roles: ['Director'], fn: function (ctx, p) { return accionConfigGuardar_(ctx, p); } },
  'config.historial': { roles: ['Director'], fn: function (ctx, p) { return accionConfigHistorial_(ctx, p); } },
  'anios.crear': { roles: ['Director'], fn: function (ctx, p) { return accionAniosCrear_(ctx, p); } },
  'bitacora.listar': { roles: ['Director', 'Contador'], fn: function (ctx, p) { return accionBitacoraListar_(ctx, p); } },
  'respaldo.listar': { roles: ['Director'], fn: function (ctx) { return accionRespaldoListar_(ctx); } },
  'respaldo.crear': { roles: ['Director'], fn: function (ctx) { return accionRespaldoCrear_(ctx); } },
  'correo.cuota': { roles: ['Director', 'Contador'], fn: function (ctx) { return accionCorreoCuota_(ctx); } },
  'archivos.subir': { roles: ['Director', 'Contador'], fn: function (ctx, p) { return accionArchivosSubir_(ctx, p); } },
  'archivos.obtener': { roles: ['Director', 'Contador'], fn: function (ctx, p) { return accionArchivosObtener_(ctx, p); } },
  'archivos.eliminar': { roles: ['Director', 'Contador'], fn: function (ctx, p) { return accionArchivosEliminar_(ctx, p); } },
  'calendar.estado': { roles: ['Director', 'Contador'], fn: function (ctx, p) { return accionCalendarEstado_(ctx, p); } },
  'calendar.publicar': { roles: ['Director', 'Contador'], fn: function (ctx, p) { return accionCalendarPublicar_(ctx, p); } },
  'calendar.quitar': { roles: ['Director'], fn: function (ctx, p) { return accionCalendarQuitar_(ctx, p); } },
  'expedientes.enviar': { roles: ['Director', 'Contador'], fn: function (ctx, p) { return accionExpedientesEnviar_(ctx, p); } },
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
  cargarPlantilla_();
  var ctx = nuevoCtx_();
  var salida;
  try {
    if (texto && texto.length > 12000000) throw Err_('DATOS', 'La solicitud es demasiado grande.');
    var p = JSON.parse(texto || '{}');
    var def = ACCIONES_[p.accion];
    if (!def) throw Err_('DATOS', 'Acción desconocida.');
    if (texto && texto.length > 1500000 && p.accion !== 'archivos.subir') throw Err_('DATOS', 'La solicitud es demasiado grande.');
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
  cargarPlantilla_();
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
