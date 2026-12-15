// ===== compartido/comun.js =====
// Código compartido entre el navegador y Apps Script.
// Reglas: sin `import`, solo `export function|const`, sin APIs del navegador al cargar.
// El empaquetador del servidor elimina la palabra `export` y concatena los archivos.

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
var SERVIDOR_VERSION = '0.1.0+73837b3f';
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
    usuario: datos.usuario, nombre: datos.nombre, cargo: datos.cargo || '', rol: datos.rol, activo: datos.activo !== false,
    sal: sal, hash: hashClave_(clave, sal), version_sesion: 1,
  };
  agregarFila_(d, f);
  return f;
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
  if (ROLES.indexOf(p.rol) < 0 && !PLANTILLA.roles[p.rol]) throw Err_('DATOS', 'Rol no válido.');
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
  'config.historial': { roles: ['Director'], fn: function (ctx, p) { return accionConfigHistorial_(ctx, p); } },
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
  cargarPlantilla_();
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
