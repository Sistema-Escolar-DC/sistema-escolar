// Reglas del personal docente: permisos, saldos, llegadas tardías, alertas y estadísticas.
// Son funciones puras (reciben listas de filas y devuelven resultados). El servidor las usa para decidir qué se
// acepta y la web para avisar al instante; así los dos siempre aplican la misma regla.
import { horaAMin, minAHora, diaSemana, sumarDias, diasEntre, finDeMes } from './comun.js';

export const TURNOS = ['Matutino', 'Vespertino'];
export const PARTIDAS = ['SB', 'SS', 'HC', 'INT'];
export const PARTIDA_NOMBRE = { SB: 'Sueldo base', SS: 'Sobresueldo', HC: 'Hora clase', INT: 'Interino' };
export const DIAS_NOMBRE = ['Domingo', 'Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes', 'Sábado'];
export const MESES_NOMBRE = ['Enero', 'Febrero', 'Marzo', 'Abril', 'Mayo', 'Junio', 'Julio', 'Agosto', 'Septiembre', 'Octubre', 'Noviembre', 'Diciembre'];
export const TIPOS_ASISTENCIA = ['Llegada tardía', 'Salida temprana', 'Inasistencia'];
export const NOMBRAMIENTOS = ['Propietario (planta)', 'Interino', 'Hora clase', 'Contrato', 'Otro'];

// Tipos de permiso que el sistema crea la primera vez (después se editan en Configuración de personal).
export const TIPOS_PERMISO_BASE = [
  { codigo: 'PER', nombre: 'Motivos personales', limite_dias: 5, color: '#2a78d6' },
  { codigo: 'MIS', nombre: 'Misión oficial (RH7)', limite_dias: 0, color: '#eb6834' },
  { codigo: 'ENF', nombre: 'Enfermedad', limite_dias: 15, color: '#1baf7a' },
  { codigo: 'DUE', nombre: 'Enfermedad de pariente o duelo', limite_dias: 20, color: '#eda100' },
  { codigo: 'INC', nombre: 'Incapacidad (certificado ISSS)', limite_dias: 90, color: '#e87ba4' },
];

// ---------------------------------------------------------------- configuración
// La configuración de la escuela se guarda como texto; aquí se convierte a valores usables.
export function configPersonal(c) {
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
export function tiempoAMin(d, h, m, jornadaMin) { return (Number(d) || 0) * jornadaMin + (Number(h) || 0) * 60 + (Number(m) || 0); }

export function minATiempo(min, jornadaMin) {
  const neg = min < 0;
  let a = Math.abs(Math.round(min));
  const d = Math.floor(a / jornadaMin); a -= d * jornadaMin;
  const h = Math.floor(a / 60);
  return { d, h, m: a - h * 60, neg };
}

export function formatoTiempo(min, jornadaMin, corto) {
  const x = minATiempo(min, jornadaMin);
  const s = [];
  if (x.d) s.push(x.d + (corto ? 'd' : x.d === 1 ? ' día' : ' días'));
  if (x.h) s.push(x.h + (corto ? 'h' : ' h'));
  if (x.m || !s.length) s.push(x.m + (corto ? 'm' : ' min'));
  return (x.neg ? '-' : '') + s.join(' ');
}

export function formatoHM(min) { const t = Math.round(min); return Math.floor(t / 60) + ':' + String(t % 60).padStart(2, '0'); }

export function fmtFecha(iso) { return /^\d{4}-\d\d-\d\d$/.test(iso || '') ? iso.slice(8) + '/' + iso.slice(5, 7) + '/' + iso.slice(0, 4) : String(iso || ''); }
export function fechaLarga(iso) { return Number(iso.slice(8)) + ' de ' + MESES_NOMBRE[Number(iso.slice(5, 7)) - 1].toLowerCase() + ' de ' + iso.slice(0, 4); }
export function anioDe(iso) { return Number(String(iso).slice(0, 4)); }

// ---------------------------------------------------------------- feriados y días hábiles
// Domingo de Pascua (algoritmo gregoriano anónimo).
export function pascua(anio) {
  const a = anio % 19, b = Math.floor(anio / 100), c = anio % 100, d = Math.floor(b / 4), e = b % 4, f = Math.floor((b + 8) / 25), g = Math.floor((b - f + 1) / 3);
  const h = (19 * a + b - d - g + 15) % 30, i = Math.floor(c / 4), k = c % 4, l = (32 + 2 * e + 2 * i - h - k) % 7, m = Math.floor((a + 11 * h + 22 * l) / 451);
  const mes = Math.floor((h + l - 7 * m + 114) / 31), dia = ((h + l - 7 * m + 114) % 31) + 1;
  return anio + '-' + String(mes).padStart(2, '0') + '-' + String(dia).padStart(2, '0');
}

// Asuetos nacionales y escolares que el sistema propone para un año (el Director los ajusta en Configuración).
export function feriadosPredeterminados(anio) {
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

export function conjuntoFeriados(filas) {
  const s = new Set();
  for (const f of filas || []) if (!f._del && f.fecha) s.add(f.fecha);
  return s;
}

export function esHabil(iso, feriados) { const w = diaSemana(iso); return w !== 0 && w !== 6 && !(feriados && feriados.has(iso)); }

export function habilesEntre(ini, fin, feriados) {
  if (!ini || !fin || fin < ini) return 0;
  let n = 0;
  for (let d = ini; d <= fin; d = sumarDias(d, 1)) if (esHabil(d, feriados)) n++;
  return n;
}

// Cuenta la fecha inicial como el día 1 (si es hábil). Devuelve la fecha del día hábil número n.
export function sumarHabiles(ini, n, feriados) {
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
export function tieneHorarioPropio(plaza) { return !!horarioDe(plaza); }

// Bloques [[entrada, salida], …] que el docente trabaja ese día. Sin horario propio: el horario oficial del turno de lunes a viernes.
export function bloquesDelDia(plaza, cfg, iso, feriados) {
  if (feriados && feriados.has(iso)) return [];
  const w = diaSemana(iso);
  const h = horarioDe(plaza);
  if (h) return (h[w] || []).map((b) => [b[0], b[1]]);
  const t = cfg.turnos[plaza && plaza.turno] || cfg.turnos.Matutino;
  return w >= 1 && w <= 5 ? [[t.entrada, t.salida]] : [];
}

export function minutosBloques(bl) { let m = 0; for (const b of bl) m += Math.max(0, horaAMin(b[1]) - horaAMin(b[0])); return m; }

export function minutosSemana(plaza) {
  const h = horarioDe(plaza);
  if (!h) return null;
  let m = 0;
  for (let w = 1; w <= 6; w++) m += minutosBloques(h[w] || []);
  return m;
}

export function textoHorario(plaza, cfg) {
  const t = cfg.turnos[plaza.turno] || cfg.turnos.Matutino;
  const h = horarioDe(plaza);
  if (!h) return 'Turno completo · L–V ' + t.entrada + '–' + t.salida;
  const n = ['', 'L', 'M', 'Mi', 'J', 'V', 'S'];
  const dias = [];
  for (let w = 1; w <= 6; w++) if (h[w] && h[w].length) dias.push(n[w] + ' ' + h[w].map((b) => b[0] + '–' + b[1]).join(', '));
  return dias.join(' · ') + ' · ' + formatoHM(minutosSemana(plaza)) + ' h/sem';
}

// Minutos que el docente tenía programados entre dos fechas (sin contar feriados).
export function minutosProgramados(plaza, cfg, ini, fin, feriados) {
  if (!ini || !fin || fin < ini) return 0;
  let m = 0;
  for (let d = ini; d <= fin; d = sumarDias(d, 1)) m += minutosBloques(bloquesDelDia(plaza, cfg, d, feriados));
  return m;
}

export function laboraEseDia(plaza, cfg, iso, feriados) { return bloquesDelDia(plaza, cfg, iso, feriados).length > 0; }

// Hora de entrada que le toca ese día (para comparar la llegada). null si no labora.
export function entradaDelDia(plaza, cfg, iso, feriados) {
  const b = bloquesDelDia(plaza, cfg, iso, feriados);
  return b.length ? b[0][0] : null;
}

// Minutos de retraso (0 si llegó dentro de la tolerancia).
export function minutosTarde(hora, entrada, toleranciaMin) {
  const h = horaAMin(hora), e = horaAMin(entrada);
  if (h === null || e === null) return 0;
  const diff = h - e;
  return diff > (toleranciaMin || 0) ? diff : 0;
}

// Minutos que faltaron para terminar su jornada ese día.
export function minutosSalidaTemprana(hora, plaza, cfg, iso, feriados) {
  const b = bloquesDelDia(plaza, cfg, iso, feriados);
  if (!b.length) return 0;
  const fin = horaAMin(b[b.length - 1][1]), h = horaAMin(hora);
  if (fin === null || h === null) return 0;
  return fin > h ? fin - h : 0;
}

// ---------------------------------------------------------------- plazas, saldos
export function plazasDe(plazas, docenteId, soloActivas) {
  return (plazas || []).filter((p) => !p._del && p.docente === docenteId && (!soloActivas || p.estado !== 'Inactiva'));
}
export function turnosDe(plazas, docenteId) { return plazasDe(plazas, docenteId, true).map((p) => p.turno); }
export function jornadaDePlaza(plaza, cfg) { return plaza && plaza.jornada_min > 0 ? plaza.jornada_min : cfg.jornadaMin; }

// Jornada con que se expresa el saldo: si el docente labora en ambos turnos y el saldo es compartido, suma las dos jornadas.
export function jornadaSaldo(docenteId, plazas, cfg, turno) {
  const act = plazasDe(plazas, docenteId, true);
  if (cfg.saldoCompartido && act.length > 1) return act.reduce((a, p) => a + jornadaDePlaza(p, cfg), 0);
  const p = act.find((x) => x.turno === turno) || act[0];
  return jornadaDePlaza(p, cfg);
}

// Minutos de un permiso. Usa la jornada que tenía el docente al registrarlo (jornada_min); si falta, la actual.
export function minutosPermiso(p, jornadaFallback) {
  return tiempoAMin(p.dias, p.horas, p.minutos, p.jornada_min > 0 ? p.jornada_min : jornadaFallback);
}

export function tipoDe(tipos, id) { return (tipos || []).find((t) => t._id === id) || null; }

// Saldo por tipo de permiso de un docente en un año. `hasta` (inclusive) calcula el saldo a una fecha;
// `excluirId` ignora un permiso (al editarlo); `extra` suma permisos aún no guardados.
export function saldosDocente({ docenteId, anio, permisos, tipos, plazas, cfg, turno, hasta, excluirId, extra }) {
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
export function reglasPermiso({ fila, nuevo, permisos, docentes, plazas, tipos, feriados, cfg, anio }) {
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
export function reglasAsistencia({ fila, nuevo, docentes, plazas, permisos, cfg, feriados, anio, hoy }) {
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
export const EXP_CLASES_DOC = ['DUI', 'Título', 'Nombramiento / acuerdo', 'Constancia', 'Escalafón', 'Contrato', 'Certificado de salud', 'Solvencias', 'Evaluación', 'Otro'];
export const EXP_CLASES_HIST = ['Ingreso al magisterio', 'Ingreso al centro', 'Traslado', 'Cambio de nombramiento', 'Ascenso / cambio de categoría', 'Interinato cubierto', 'Licencia', 'Permuta', 'Reconocimiento', 'Sanción / amonestación', 'Otro'];
export const EXP_NIVELES = ['Bachillerato', 'Técnico', 'Profesorado', 'Licenciatura', 'Ingeniería', 'Especialidad', 'Maestría', 'Doctorado', 'Otro'];

export function diasHasta(fecha, hoy) { return diasEntre(hoy, fecha); }

// Próximo cumpleaños: { dias, fecha, edad } (dias = 0 si es hoy).
export function proximoCumple(nacimiento, hoy) {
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
export function revisionExpediente(docente, exp, items) {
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
export function alertasPersonal({ hoy, docentes, plazas, permisos, asistencias, tipos, expedientes, items, cfg, anio, horizonte }) {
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
export function resumenAnual({ anio, permisos, asistencias, plazas, tipos, cfg, docentes }) {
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

export function mesesDeAnio(anio) { return MESES_NOMBRE.map((n, i) => ({ n, desde: anio + '-' + String(i + 1).padStart(2, '0') + '-01', hasta: finDeMes(anio, i + 1) })); }
export function hhmm(min) { return minAHora(min); }
