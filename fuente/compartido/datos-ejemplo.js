// Datos de ejemplo OPCIONALES para probar todos los módulos de personal y académico.
// Todo es inventado (nombres, DUI, teléfonos). Cada registro tiene un identificador que empieza con "ejemplo",
// así se pueden quitar sin tocar nada real. Este archivo no toca el DOM: lo usan la web y las pruebas.
import { sumarDias, diaSemana } from './comun.js';

export const PREFIJO_EJEMPLO = 'ejemplo';
export const esEjemplo = (id) => typeof id === 'string' && id.startsWith(PREFIJO_EJEMPLO);

// Orden de creación (las referencias van después de lo que referencian). Para quitar se recorre al revés.
export const ORDEN_EJEMPLO = [
  'docentes', 'plazas', 'expedientes', 'permisos', 'asistencia', 'aulas', 'materias', 'secciones', 'plan_estudios', 'carga',
  'comites', 'comite_integrantes', 'vigilancia', 'eventos', 'entregas', 'entregas_estado', 'avisos', 'reservas',
];

const id = (pref, n) => PREFIJO_EJEMPLO + pref + String(n).padStart(3, '0');

// Primer día hábil (lunes a viernes) en o después de `iso`.
const habil = (iso) => { let f = iso; while (diaSemana(f) === 0 || diaSemana(f) === 6) f = sumarDias(f, 1); return f; };

// Devuelve la lista ordenada de operaciones { mod, id, valores }. `tipos`: tipos de permiso reales (para enlazar por código).
export function planEjemplo({ anio, tipos = [] }) {
  const ops = [];
  const add = (mod, i, valores) => ops.push({ mod, id: i, valores });
  const tipo = (codigo) => (tipos.find((t) => t.codigo === codigo && !t._del) || {})._id;

  // ------------------------------------------------ docentes y plazas
  const DOC = [
    ['EJ-001', 'Ana María Hernández de López', 'Propietario (planta)', '2.º A · Lenguaje', ['Matutino'], 'SB'],
    ['EJ-002', 'Carlos Eduardo Martínez Rivas', 'Propietario (planta)', 'Matemática 7.º y 8.º', ['Matutino'], 'SB'],
    ['EJ-003', 'Sofía Beatriz Ramírez Cruz', 'Propietario (planta)', 'Ciencias Naturales', ['Matutino'], 'SS'],
    ['EJ-004', 'José Roberto Flores Guzmán', 'Propietario (planta)', 'Lenguaje y Estudios Sociales', ['Vespertino'], 'SB'],
    ['EJ-005', 'Karla Patricia Mejía Orellana', 'Propietario (planta)', 'Educación Física (dos turnos)', ['Matutino', 'Vespertino'], 'SB'],
    ['EJ-006', 'Luis Fernando Alvarado Pineda', 'Hora clase', 'Ciencias (2 h diarias)', ['Vespertino'], 'HC'],
    ['EJ-007', 'Marta Elena Castillo Serrano', 'Interino', 'Inglés', ['Matutino'], 'INT'],
    ['EJ-008', 'Ricardo Antonio Vásquez Portillo', 'Propietario (planta)', 'Estudios Sociales', ['Matutino'], 'SB'],
  ];
  DOC.forEach(([nip, nombre, nombramiento, cargo, turnos, fp], i) => {
    const n = i + 1;
    const v = { nip, nombre, estado: 'Activo', nombramiento, cargo, telefono: `7${String(100 + n)}-${String(2000 + n * 11)}`, correo: `docente${n}@ejemplo.edu.sv`, ingreso: `${2012 + n}-01-15`, notas: 'Dato de ejemplo (inventado).' };
    if (nombramiento === 'Interino') { v.vigencia = `${anio}-12-31`; v.sustituye = 'Docente en licencia'; }
    add('docentes', id('doc', n), v);
    turnos.forEach((t, j) => add('plazas', id('pla', n * 10 + j), { docente: id('doc', n), turno: t, forma_pago: fp, jornada_min: fp === 'HC' ? 120 : 300, horario: '', estado: 'Activa' }));
    add('expedientes', id('exp', n), { docente: id('doc', n), dui: `0${n}234567-${n % 10}`, afp: n % 2 ? 'AFP Crecer' : 'AFP Confía', nacimiento: `${1975 + n}-05-1${n}`, emergencia_nombre: 'Contacto de ejemplo', emergencia_telefono: '7000-0000', emergencia_parentesco: 'Familiar' });
  });
  // un horario propio de ejemplo (lunes a jueves, jornada corta de la tarde)
  const h6 = ops.find((o) => o.mod === 'plazas' && o.valores.docente === id('doc', 6));
  h6.valores.horario = JSON.stringify({ 1: [['15:00', '17:00']], 2: [['15:00', '17:00']], 3: [['15:00', '17:00']], 4: [['15:00', '17:00']] });

  // ------------------------------------------------ permisos y llegadas tardías del año
  const PER = tipo('PER'), ENF = tipo('ENF'), MIS = tipo('MIS');
  const d1 = habil(`${anio}-02-10`), d2 = habil(`${anio}-03-17`), d3 = habil(`${anio}-04-14`), d4 = habil(`${anio}-05-12`);
  const permiso = (n, d, turno, t, partida, inicio, fin, dias, horas, minutos, obs) =>
    add('permisos', id('per', n), { docente: id('doc', d), turno, tipo: t, id_permiso: String(100 + n), partida, inicio, fin, dias, horas, minutos, jornada_min: 0, obs: obs + ' (ejemplo)' });
  if (PER) {
    permiso(1, 1, 'Matutino', PER, 'SB', d1, d1, 1, 0, 0, 'Trámite personal');
    permiso(2, 2, 'Matutino', PER, 'SB', d2, d2, 0, 2, 30, 'Cita médica');
    permiso(4, 4, 'Vespertino', PER, 'SB', d4, d4, 1, 0, 0, 'Asunto familiar');
  }
  if (ENF) permiso(3, 3, 'Matutino', ENF, 'SS', d3, sumarDias(d3, 2), 3, 0, 0, 'Enfermedad');
  if (MIS) permiso(5, 5, 'Matutino', MIS, 'SB', d2, d2, 1, 0, 0, 'Capacitación del MINED');
  const a1 = habil(`${anio}-02-17`), a2 = habil(`${anio}-02-24`);
  add('asistencia', id('asi', 1), { docente: id('doc', 2), turno: 'Matutino', fecha: a1, tipo: 'Llegada tardía', hora: '07:20', minutos: 20, justificada: false, obs: '' });
  add('asistencia', id('asi', 2), { docente: id('doc', 7), turno: 'Matutino', fecha: a1, tipo: 'Llegada tardía', hora: '07:10', minutos: 10, justificada: true, obs: 'Tráfico (ejemplo)' });
  add('asistencia', id('asi', 3), { docente: id('doc', 4), turno: 'Vespertino', fecha: a2, tipo: 'Inasistencia', hora: '', minutos: 0, justificada: false, obs: '' });

  // ------------------------------------------------ académico
  const AULAS = [['Aula 7.º A', 'Aula', 35], ['Aula 7.º B', 'Aula', 35], ['Aula 8.º A', 'Aula', 35], ['Laboratorio de ciencias', 'Laboratorio', 30], ['Sala de cómputo', 'Sala de cómputo', 25]];
  AULAS.forEach(([nombre, t, capacidad], i) => add('aulas', id('aul', i + 1), { nombre, tipo: t, capacidad, estado: 'Activa' }));
  const MAT = [['Lenguaje y Literatura', 'LEN', '#2a78d6', 5], ['Matemática', 'MAT', '#eb6834', 5], ['Ciencias Naturales', 'CIE', '#1baf7a', 4], ['Estudios Sociales', 'SOC', '#eda100', 3], ['Inglés', 'ING', '#e87ba4', 3], ['Educación Física', 'EDF', '#7a5cd6', 2]];
  MAT.forEach(([nombre, abreviatura, color], i) => add('materias', id('mat', i + 1), { nombre, abreviatura, color, estado: 'Activa' }));
  const SEC = [['7.º', 'A', 'Matutino', 32, 1, 1], ['7.º', 'B', 'Matutino', 30, 2, 2], ['8.º', 'A', 'Matutino', 28, 3, 3], ['8.º', 'B', 'Vespertino', 26, 4, null]];
  SEC.forEach(([grado, seccion, turno, estudiantes, tutor, aula], i) => add('secciones', id('sec', i + 1), { grado, seccion, turno, estudiantes, tutor: id('doc', tutor), aula: aula ? id('aul', aula) : '', estado: 'Activa' }));
  ['7.º', '8.º'].forEach((grado, g) => MAT.forEach(([, , , horas], i) => add('plan_estudios', id('pln', g * 10 + i + 1), { grado, materia: id('mat', i + 1), horas_semana: horas })));
  const MAT_DOC = { Matutino: [1, 2, 3, 8, 7, 5], Vespertino: [4, 5, 6, 4, 6, 5] };   // docente que da cada materia, por turno
  SEC.forEach(([, , turno], s) => MAT.forEach(([, , , horas], m) => add('carga', id('car', (s + 1) * 10 + m + 1), { docente: id('doc', MAT_DOC[turno][m]), seccion: id('sec', s + 1), materia: id('mat', m + 1), horas })));

  const COM = [['Comité de Convivencia Escolar', 'Comité', 'Promover la convivencia y atender casos de disciplina.'], ['Comisión de Actos Cívicos', 'Comisión', 'Organizar los actos cívicos y la agenda cultural.'], ['Coordinación de Matemática', 'Cargo', 'Coordina la planificación del área.']];
  COM.forEach(([nombre, t, funciones], i) => add('comites', id('com', i + 1), { nombre, tipo: t, funciones, estado: 'Activo' }));
  [[1, 1, 'Coordinador(a)'], [1, 3, 'Secretario(a)'], [1, 7, 'Vocal'], [2, 8, 'Coordinador(a)'], [2, 1, 'Miembro'], [3, 2, 'Coordinador(a)']]
    .forEach(([c, d, cargo], i) => add('comite_integrantes', id('int', i + 1), { comite: id('com', c), docente: id('doc', d), cargo, obs: '' }));
  [[8, 1, 'Entrada principal', 'Matutino'], [5, 2, 'Patio central', 'Matutino'], [4, 3, 'Pasillo de aulas', 'Vespertino']]
    .forEach(([d, dia, lugar, turno], i) => add('vigilancia', id('vig', i + 1), { docente: id('doc', d), turno, dia, lugar, inicio: turno === 'Matutino' ? '09:00' : '15:00', fin: turno === 'Matutino' ? '09:15' : '15:15' }));

  // ------------------------------------------------ agenda
  const e1 = habil(`${anio}-06-05`), e2 = habil(`${anio}-09-14`), e3 = habil(`${anio}-03-27`);
  add('eventos', id('eve', 1), { titulo: 'Reunión general de docentes', tipo: 'Reunión', fecha: e3, hasta: '', inicio: '12:30', fin: '13:30', turno: 'Todos', lugar: 'Sala de usos múltiples', descripcion: 'Evento de ejemplo.' });
  add('eventos', id('eve', 2), { titulo: 'Acto cívico de la bandera', tipo: 'Acto cívico', fecha: e1, hasta: '', inicio: '07:30', fin: '08:30', turno: 'Matutino', lugar: 'Patio central', descripcion: 'Evento de ejemplo.' });
  add('eventos', id('eve', 3), { titulo: 'Evaluación del segundo período', tipo: 'Evaluación', fecha: e2, hasta: sumarDias(e2, 4), inicio: '', fin: '', turno: 'Todos', lugar: '', descripcion: 'Evento de ejemplo.' });
  add('entregas', id('ent', 1), { nombre: 'Planificación del período', descripcion: 'Entregar impresa y firmada. (Ejemplo)', fecha_limite: habil(`${anio}-12-20`), destino: 'Todos', estado: 'Abierta' });
  add('entregas', id('ent', 2), { nombre: 'Notas del primer período', descripcion: 'Registro digital. (Ejemplo)', fecha_limite: habil(`${anio}-04-30`), destino: 'Matutino', estado: 'Cerrada' });
  [[1, 'Entregado'], [2, 'Tarde'], [3, 'Pendiente']].forEach(([d, estado], i) => add('entregas_estado', id('ees', i + 1), { entrega: id('ent', 2), docente: id('doc', d), estado, fecha_entrega: estado === 'Pendiente' ? '' : habil(`${anio}-04-28`), obs: '' }));
  add('avisos', id('avi', 1), { titulo: 'Bienvenida al sistema (ejemplo)', mensaje: 'Estos datos son de ejemplo para practicar. Un Director puede quitarlos desde la pantalla Docentes.', fecha_inicio: `${anio}-01-01`, fecha_fin: `${anio}-12-31`, destino: 'Todos', importancia: 'Normal' });
  add('reservas', id('res', 1), { aula: id('aul', 5), fecha: habil(`${anio}-03-10`), inicio: '10:00', fin: '11:00', responsable: id('doc', 7), motivo: 'Práctica de inglés (ejemplo)' });
  return ops;
}
