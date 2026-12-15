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
import { ROLES, esFecha, uid } from './comun.js';

export const MESES = ['Enero', 'Febrero', 'Marzo', 'Abril', 'Mayo', 'Junio', 'Julio', 'Agosto', 'Septiembre', 'Octubre', 'Noviembre', 'Diciembre'];
export const DIAS_SEMANA = ['Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes', 'Sábado', 'Domingo'];
export const ROLES_BASE_PERSONALIZADOS = ['Contador', 'Tesorero', 'Digitador', 'Consulta'];
export const NIVELES_PERMISO = { n: 'Sin acceso', l: 'Solo lectura', e: 'Lectura y escritura', x: 'Todo (incluye eliminar)' };
export const MAX_TEXTO_CONFIG = 45000;   // una celda de Sheets admite 50 000 caracteres
export const MAX_LOGO = 40000;
export const PAISES = ['El Salvador', 'Guatemala', 'Honduras', 'Nicaragua', 'Costa Rica', 'Panamá', 'México', 'Colombia', 'Ecuador', 'Perú', 'Chile', 'Argentina', 'República Dominicana', 'España', 'Estados Unidos', 'Otro'];
export const ZONAS = ['UTC-12:00', 'UTC-11:00', 'UTC-10:00', 'UTC-09:00', 'UTC-08:00', 'UTC-07:00', 'UTC-06:00', 'UTC-05:00', 'UTC-04:30', 'UTC-04:00', 'UTC-03:30', 'UTC-03:00', 'UTC-02:00', 'UTC-01:00', 'UTC+00:00', 'UTC+01:00', 'UTC+02:00', 'UTC+03:00', 'UTC+03:30', 'UTC+04:00', 'UTC+05:00', 'UTC+05:30', 'UTC+06:00', 'UTC+07:00', 'UTC+08:00', 'UTC+09:00', 'UTC+10:00', 'UTC+11:00', 'UTC+12:00'];
export const FORMATOS_NUMERO = ['1,234.50', '1.234,50', '1 234,50'];
export const FORMATOS_FECHA = ['DD/MM/AAAA', 'MM/DD/AAAA', 'AAAA-MM-DD'];
export const TIPOS_PERIODO = ['Semestres (2 períodos)', 'Trimestres (3 períodos)', 'Cuatrimestres (4 períodos)', 'Bimestres (5 períodos)', 'Personalizado'];
export const WIDGETS_INICIO = ['Indicadores', 'Alertas', 'Pendientes de sincronizar', 'Accesos rápidos', 'Resumen de caja', 'Calendario y entregas'];
export const EVENTOS_AVISO = ['Respaldo automático (hecho o fallido)', 'Cambios en la configuración', 'Cierre de período', 'Documentos por vencer', 'Stock bajo'];
export const TIPOS_DOCUMENTO = ['Constancia de trabajo', 'Constancia de estudios', 'Carta de cobro', 'Acta de entrega', 'Acta de baja', 'Otro'];

// Variables que se pueden escribir entre llaves en los textos de documentos y el membrete.
export const VARIABLES_BASE = ['escuela', 'siglas', 'codigo', 'lema', 'direccion', 'telefono', 'correo', 'director', 'cargo_director', 'lugar', 'fecha', 'anio'];
export const VARIABLES_DOC = {
  'Constancia de trabajo': ['nombre', 'cargo', 'documento', 'fecha_ingreso'],
  'Constancia de estudios': ['nombre_estudiante', 'grado', 'seccion', 'anio_escolar'],
  'Carta de cobro': ['responsable', 'estudiante', 'concepto', 'monto', 'vencimiento'],
  'Acta de entrega': ['bien', 'codigo_bien', 'responsable', 'estado'],
  'Acta de baja': ['bien', 'codigo_bien', 'responsable', 'motivo'],
  'Otro': ['nombre'],
};
export const VARIABLES_RECIBO = ['SERIE', 'AAAA', 'AA', 'MM', 'N'];
export const VARIABLES_CODIGO_BIEN = ['PREFIJO', 'AAAA', 'N'];

// ---------- utilidades ----------
export function variablesEn(texto) {
  const out = [];
  String(texto || '').replace(/\{([^{}]*)\}/g, (m, v) => { out.push(v.trim()); return m; });
  return out;
}
export function rellenarPlantilla(texto, valores) {
  return String(texto || '').replace(/\{([^{}]*)\}/g, (m, v) => {
    const k = v.trim();
    return Object.prototype.hasOwnProperty.call(valores, k) && valores[k] !== undefined && valores[k] !== null ? String(valores[k]) : m;
  });
}
export function offsetZona(txt) {   // 'UTC-06:00' -> -360 (minutos)
  const m = /^UTC([+-])(\d\d):(\d\d)$/.exec(String(txt || ''));
  return m ? (m[1] === '-' ? -1 : 1) * (Number(m[2]) * 60 + Number(m[3])) : -360;
}
export function idCarpeta(txt) {   // acepta el id o el enlace de una carpeta de Drive; '' si no es válido
  const t = String(txt || '').trim();
  if (!t) return '';
  const m = /\/folders\/([A-Za-z0-9_-]{10,100})/.exec(t) || /^([A-Za-z0-9_-]{10,100})$/.exec(t);
  return m ? m[1] : null;
}
const CF_ULTIMO_DIA = [31, 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
const cfDd = (n) => String(n).padStart(2, '0');

// Reparte los meses lectivos en períodos de tamaño parecido. mesIni/mesFin: 1-12 (puede cruzar de año).
export function generarPeriodos(tipo, mesIni, mesFin) {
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
export function horaAMinutos(h) { return Number(h.slice(0, 2)) * 60 + Number(h.slice(3, 5)); }
export function minutosAHora(m) { return cfDd(Math.floor(m / 60)) + ':' + cfDd(m % 60); }

// Bloques de clase, con recreo cada `cada` clases, dentro del turno.
export function generarBloques(turno, claseMin, recreoMin, cada) {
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

export const CONFIG_GRUPOS = [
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

export const CONFIG_CAMPOS = {};
export const CONFIG_ORDEN = [];
for (const g of CONFIG_GRUPOS) for (const s of g.secciones) for (const c of s.campos) { if (c.t === 'nota') continue; c.grupo = g.id; c.seccion = s.id; CONFIG_CAMPOS[c.k] = c; CONFIG_ORDEN.push(c.k); }
for (const c of CF_INTERNOS) { CONFIG_CAMPOS[c.k] = c; CONFIG_ORDEN.push(c.k); }

const cfCopia = (v) => (v !== null && typeof v === 'object' ? JSON.parse(JSON.stringify(v)) : v);
export function configDefecto() {
  const o = {};
  for (const k of CONFIG_ORDEN) o[k] = cfCopia(CONFIG_CAMPOS[k].def);
  return o;
}
export function filaNueva(campoTabla) {
  const f = { id: uid() };
  for (const c of campoTabla.cols) f[c.k] = cfCopia(c.def);
  return f;
}

// ---------- texto <-> valores ----------
export function configATextos(tipada) {
  const out = {};
  for (const k of CONFIG_ORDEN) {
    const v = tipada[k];
    out[k] = typeof v === 'string' ? v : typeof v === 'number' || typeof v === 'boolean' ? String(v) : JSON.stringify(v === undefined ? CONFIG_CAMPOS[k].def : v);
  }
  return out;
}
export function configDeTextos(textos) {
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
export function opcionesDe(c, ctx) {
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
export function etiquetaFila(campoTabla, fila) {
  const k = (campoTabla.resumen && campoTabla.resumen[0]) || 'nombre';
  return fila && fila[k] !== undefined ? String(fila[k]) : '';
}

// ¿Qué filas de otras tablas usan esta fila? [{ tabla: 'grados', etiqueta: 'grado', n }]
export function usosDeFila(tipada, tablaClave, id) {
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
export function validarConfig(actual, cambios, ctx) {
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
export function resumenValor(c, v) {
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
export function diffConfig(antes, despues) {
  const out = [];
  for (const k of CONFIG_ORDEN) {
    const c = CONFIG_CAMPOS[k];
    if (c.servidor) continue;
    if (JSON.stringify(antes[k]) !== JSON.stringify(despues[k])) out.push({ k, et: c.et, grupo: c.grupo || 'interno', antes: resumenValor(c, antes[k]), despues: resumenValor(c, despues[k]) });
  }
  return out;
}

// Parte de la configuración que cambia el comportamiento compartido (permisos, módulos, formato).
export function plantillaDe(t) {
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
