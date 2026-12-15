// Reglas de la carga académica, el horario, las aulas y las suplencias.
// Son funciones puras: el servidor las exige al guardar y la web las usa para avisar al instante y para generar horarios.
import { horaAMin, minAHora, diaSemana, sumarDias } from './comun.js';
import { TURNOS, DIAS_NOMBRE, plazasDe, bloquesDelDia, fmtFecha } from './reglas-personal.js';

export const GRADOS = ['Parvularia 4', 'Parvularia 5', 'Parvularia 6', '1.º', '2.º', '3.º', '4.º', '5.º', '6.º', '7.º', '8.º', '9.º', '1.º Bachillerato', '2.º Bachillerato', '3.º Bachillerato'];
export const TIPOS_AULA = ['Aula', 'Laboratorio', 'Sala de cómputo', 'Cancha', 'Salón de usos múltiples', 'Biblioteca', 'Otro'];
export const TIPOS_BLOQUE = ['Clase', 'Recreo'];
export const TIPOS_COMITE = ['Comité', 'Comisión', 'Cargo'];
export const CARGOS_COMITE = ['Coordinador(a)', 'Secretario(a)', 'Tesorero(a)', 'Vocal', 'Miembro'];
export const MOTIVOS_SUPLENCIA = ['Permiso', 'Incapacidad', 'Misión oficial', 'Inasistencia', 'Otro'];
export const DIAS_CLASE = [1, 2, 3, 4, 5];

// Franjas de clase y recreo que se siembran la primera vez; el Director las ajusta a su centro.
export const BLOQUES_BASE = (() => {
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
export const solapan = (a, b) => !!a && !!b && MIN(a.inicio) < MIN(b.fin) && MIN(b.inicio) < MIN(a.fin);
const nombreDoc = (docentes, id) => (porId(docentes, id) || {}).nombre || 'el docente';
export const secNombre = (s) => (s ? s.grado + ' ' + s.seccion : 'la sección');
const nombreSec = (secciones, id) => secNombre(porId(secciones, id));
const LUNES_REF = '2026-03-02';   // un lunes cualquiera: sirve para consultar el horario propio por día de semana
export const fechaDeDia = (dia) => sumarDias(LUNES_REF, dia - 1);

export function bloquesDelTurno(bloques, turno, soloClases) {
  return vivas(bloques).filter((b) => b.turno === turno && (!soloClases || b.tipo === 'Clase')).sort((a, b) => a.numero - b.numero);
}
export const nombreBloque = (b) => (b ? `${b.tipo === 'Recreo' ? 'Recreo' : 'Hora ' + b.numero} (${b.inicio}–${b.fin})` : '—');

// ¿El docente trabaja en ese momento según su horario propio? Sin horario propio, el turno completo cuenta.
export function dentroDeHorario(plaza, cfg, dia, bloque) {
  if (!plaza) return false;
  const bl = bloquesDelDia(plaza, cfg, fechaDeDia(dia), null);
  return bl.some((x) => MIN(x[0]) <= MIN(bloque.inicio) && MIN(x[1]) >= MIN(bloque.fin));
}

// ---------------------------------------------------------------- carga académica
export const horasAsignadas = (carga, docenteId) => vivas(carga).filter((c) => c.docente === docenteId).reduce((s, c) => s + (c.horas || 0), 0);
export const clasesDeCarga = (clases, cargaId) => vivas(clases).filter((c) => c.carga === cargaId);

export function reglasCarga({ fila, nuevo, carga, secciones, materias, docentes, plazas, plan, bloques }) {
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
export function reglasClase({ fila, nuevo, clases, carga, secciones, bloques, noDisp, aulas, plazas, docentes, cfg }) {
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
export function conflictosHorario({ clases, carga, secciones, bloques, noDisp, aulas, plazas, docentes, cfg }) {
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
export function horasPendientes({ carga, clases }) {
  const usadas = {};
  for (const c of vivas(clases)) usadas[c.carga] = (usadas[c.carga] || 0) + 1;
  return vivas(carga).map((ca) => ({ carga: ca, faltan: Math.max(0, (ca.horas || 0) - (usadas[ca._id] || 0)), sobran: Math.max(0, (usadas[ca._id] || 0) - (ca.horas || 0)) })).filter((x) => x.faltan || x.sobran);
}

// Horas de clase que da un docente por día de la semana (0 = lunes en la posición 0).
export function horasPorDia({ clases, carga, docenteId }) {
  const r = [0, 0, 0, 0, 0];
  for (const c of vivas(clases)) { const ca = porId(carga, c.carga); if (ca && ca.docente === docenteId && c.dia >= 1 && c.dia <= 5) r[c.dia - 1]++; }
  return r;
}

// ---------------------------------------------------------------- reservas de aulas
export function reglasReserva({ fila, nuevo, reservas, clases, bloques, aulas, docentes, feriados, anio }) {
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
export function ocupacionAula({ aulaId, fecha, clases, bloques, reservas, secciones, feriados }) {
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
export function aulasLibres({ fecha, inicio, fin, aulas, clases, bloques, reservas, secciones, feriados }) {
  return vivas(aulas).filter((a) => a.estado !== 'Inactiva' && !ocupacionAula({ aulaId: a._id, fecha, clases, bloques, reservas, secciones, feriados }).some((o) => solapan({ inicio, fin }, o)));
}

// ---------------------------------------------------------------- suplencias
export function reglasSuplencia({ fila, nuevo, suplencias, clases, carga, bloques, docentes, permisos, asistencia, secciones }) {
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
export function clasesSinCubrir({ fecha, docentes, plazas, clases, carga, bloques, permisos, asistencia, suplencias, secciones, feriados }) {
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
export function candidatosSuplente({ fecha, clase, docentes, plazas, clases, carga, bloques, suplencias, permisos, asistencia, noDisp }) {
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
