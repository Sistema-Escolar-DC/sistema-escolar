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
import { TURNOS, PARTIDAS, TIPOS_ASISTENCIA, NOMBRAMIENTOS, EXP_NIVELES } from './reglas-personal.js';

export const TODOS = '*';
const ADM = ['Director', 'Contador'];
const REGISTRA = ['Director', 'Contador', 'Digitador'];             // registran permisos, asistencia y reservas
const VE_PERSONAL = ['Director', 'Contador', 'Digitador'];          // datos de permisos y asistencia
const VE_DIRECTORIO = ['Director', 'Contador', 'Digitador', 'Consulta'];
const TEL = { pat: '^[267]\\d{3}-\\d{4}$', patMsg: 'use 8 dígitos que empiecen con 2, 6 o 7 (ej. 7123-4567)' };

export const MODULOS = {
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

// Configuración de la escuela (clave/valor). t: texto (por defecto) | hora | numero | lista (op).
export const CONFIG_CLAVES = [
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

export function modulosSincronizables() {
  return Object.keys(MODULOS).filter((k) => !MODULOS[k].soloServidor);
}
