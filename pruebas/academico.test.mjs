// Académico: carga, horario (choques), generador automático, reservas y suplencias. Datos ficticios.
import test from 'node:test';
import assert from 'node:assert/strict';
import { crearServidorSimulado } from './gas-simulado.mjs';
import { uid } from '../fuente/compartido/comun.js';
import { generarHorario } from '../sitio/js/generador.js';
import {
  BLOQUES_BASE, reglasClase, conflictosHorario, horasPendientes, reglasReserva, ocupacionAula, reglasSuplencia, clasesSinCubrir, candidatosSuplente, dentroDeHorario,
} from '../fuente/compartido/reglas-academico.js';
import { configPersonal } from '../fuente/compartido/reglas-personal.js';

const CLAVE = 'ClaveSegura#1';
const CFG = configPersonal({});

// ---------------------------------------------------------------- escenario en memoria para reglas y generador
function escenario({ docentes = 4, secciones = 3, horas = 5 } = {}) {
  const bloques = BLOQUES_BASE.map((b, i) => ({ _id: 'b' + i, ...b }));
  const D = Array.from({ length: docentes }, (_, i) => ({ _id: 'd' + i, nombre: 'Docente ' + i, estado: 'Activo' }));
  const plazas = D.map((d, i) => ({ _id: 'p' + i, docente: d._id, turno: 'Matutino', jornada_min: 300, estado: 'Activa', horario: '' }));
  const S = Array.from({ length: secciones }, (_, i) => ({ _id: 's' + i, grado: '7.º', seccion: String.fromCharCode(65 + i), turno: 'Matutino', aula: 'a' + i }));
  const aulas = S.map((s, i) => ({ _id: 'a' + i, nombre: 'Aula ' + (i + 1), estado: 'Activa' }));
  const carga = [];
  S.forEach((s, i) => ['m1', 'm2', 'm3'].forEach((m, j) => carga.push({ _id: `c${i}${j}`, docente: D[(i + j) % docentes]._id, seccion: s._id, materia: m, horas })));
  return { bloques, docentes: D, plazas, secciones: S, aulas, carga, clases: [], noDisp: [], cfg: CFG };
}

test('generador: coloca todas las horas sin choques y es repetible', () => {
  const e = escenario();
  const r = generarHorario({ ...e, semilla: 3 });
  assert.equal(r.sinColocar.length, 0, JSON.stringify(r.sinColocar));
  assert.equal(r.nuevas.length, 45);
  const clases = r.nuevas.map((c, i) => ({ _id: 'x' + i, ...c }));
  assert.deepEqual(conflictosHorario({ ...e, clases }), []);
  assert.deepEqual(horasPendientes({ carga: e.carga, clases }), []);
  assert.deepEqual(generarHorario({ ...e, semilla: 3 }).nuevas, r.nuevas, 'misma semilla, mismo horario');
});

test('generador: respeta disponibilidad, no mueve lo guardado y dice por qué no cabe algo', () => {
  const e = escenario({ docentes: 2, secciones: 1, horas: 4 });
  e.noDisp = e.bloques.filter((b) => b.turno === 'Matutino' && b.tipo === 'Clase').map((b, i) => ({ _id: 'n' + i, docente: 'd0', dia: 1, bloque: b._id }));
  const fija = { _id: 'f1', seccion: 's0', dia: 2, bloque: 'b0', carga: 'c00', aula: 'a0', docente: 'd0' };
  const r = generarHorario({ ...e, clases: [fija] });
  assert.ok(r.nuevas.every((c) => !(c.dia === 1 && e.carga.find((x) => x._id === c.carga).docente === 'd0')), 'el lunes no se asigna a quien no puede');
  assert.ok(!r.nuevas.some((c) => c.dia === 2 && c.bloque === 'b0' && c.seccion === 's0'), 'no pisa la clase fija');
  // una carga imposible: más horas de las que caben en la semana
  const e2 = escenario({ docentes: 1, secciones: 1, horas: 30 });
  const r2 = generarHorario({ ...e2, intentos: 3 });
  assert.ok(r2.sinColocar.length > 0 && r2.sinColocar[0].motivos.length > 0 && r2.sinColocar[0].faltan > 0);
});

test('reglas de clase: choque de docente, sección, aula y horas completas', () => {
  const e = escenario({ docentes: 2, secciones: 2, horas: 1 });
  e.carga = [
    { _id: 'k1', docente: 'd0', seccion: 's0', materia: 'm1', horas: 1 },
    { _id: 'k2', docente: 'd0', seccion: 's1', materia: 'm1', horas: 1 },
    { _id: 'k3', docente: 'd1', seccion: 's0', materia: 'm2', horas: 1 },
  ];
  const base = { _id: 'c1', seccion: 's0', dia: 1, bloque: 'b0', carga: 'k1', aula: 'a0' };
  e.clases = [base];
  const r = (fila) => reglasClase({ ...e, fila: { _id: 'nuevo', aula: '', ...fila }, nuevo: true });
  assert.match(r({ seccion: 's1', dia: 1, bloque: 'b0', carga: 'k2' }).errores.join(' '), /ya da clase/, 'mismo docente a la misma hora');
  assert.match(r({ seccion: 's0', dia: 1, bloque: 'b0', carga: 'k3' }).errores.join(' '), /ya tiene clase/, 'misma sección');
  assert.match(r({ seccion: 's0', dia: 1, bloque: 'b3', carga: 'k3' }).errores.join(' '), /recreo/i);
  assert.match(r({ seccion: 's0', dia: 2, bloque: 'b0', carga: 'k1' }).errores.join(' '), /Ya se asignaron/);
  assert.match(r({ seccion: 's1', dia: 2, bloque: 'b0', carga: 'k3' }).errores.join(' '), /no de/, 'la carga es de otra sección');
  const ok = r({ seccion: 's1', dia: 2, bloque: 'b0', carga: 'k2' });
  assert.deepEqual(ok.errores, []); assert.equal(ok.derivados.docente, 'd0'); assert.equal(ok.derivados.aula, 'a1', 'toma el aula fija de la sección');
  // el aula ocupada se detecta aunque la clase la pida explícita
  assert.match(r({ seccion: 's1', dia: 1, bloque: 'b0', carga: 'k2', aula: 'a0' }).errores.join(' '), /aula/i);
});

test('horario propio: una hora fuera del horario del docente solo avisa', () => {
  const plaza = { turno: 'Matutino', estado: 'Activa', horario: JSON.stringify({ 1: [['07:00', '09:00']] }) };
  const b = (i) => BLOQUES_BASE[i];
  assert.equal(dentroDeHorario(plaza, CFG, 1, b(0)), true);
  assert.equal(dentroDeHorario(plaza, CFG, 1, b(4)), false);
  assert.equal(dentroDeHorario(plaza, CFG, 2, b(0)), false, 'el martes no labora');
});

test('reservas: no se cruzan entre sí ni con las clases del horario', () => {
  const e = escenario({ docentes: 1, secciones: 1 });
  const feriados = new Set();
  const clases = [{ _id: 'c1', seccion: 's0', dia: 1, bloque: 'b0', carga: 'c00', aula: 'a0' }];
  const reservas = [{ _id: 'r1', aula: 'a0', fecha: '2026-03-03', inicio: '09:00', fin: '10:00', motivo: 'Reunión' }];
  const f = (campos) => reglasReserva({ fila: { _id: 'n', aula: 'a0', fecha: '2026-03-03', inicio: '08:00', fin: '09:00', motivo: 'X', ...campos }, nuevo: true, reservas, clases, bloques: e.bloques, aulas: e.aulas, docentes: e.docentes, feriados, anio: 2026 });
  assert.deepEqual(f({}).errores, []);
  assert.match(f({ inicio: '09:30', fin: '10:30' }).errores.join(), /ya está reservada/);
  assert.match(f({ fecha: '2026-03-02', inicio: '07:10', fin: '07:20' }).errores.join(), /tiene clase/);
  assert.deepEqual(f({ fecha: '2026-03-02', inicio: '08:30', fin: '09:00' }).errores, []);
  assert.match(f({ inicio: '10:00', fin: '09:00' }).errores.join(), /posterior/);
  const o = ocupacionAula({ aulaId: 'a0', fecha: '2026-03-02', clases, bloques: e.bloques, reservas, secciones: e.secciones, feriados });
  assert.equal(o.length, 1); assert.equal(o[0].tipo, 'clase');
});

test('suplencias: sugiere a quien está libre y rechaza choques', () => {
  const e = escenario({ docentes: 3, secciones: 1, horas: 1 });
  e.carga = [{ _id: 'k1', docente: 'd0', seccion: 's0', materia: 'm1', horas: 1 }, { _id: 'k2', docente: 'd1', seccion: 's0', materia: 'm2', horas: 1 }];
  const clases = [{ _id: 'c1', seccion: 's0', dia: 1, bloque: 'b0', carga: 'k1', aula: '' }, { _id: 'c2', seccion: 's0', dia: 1, bloque: 'b1', carga: 'k2', aula: '' }];
  const permisos = [{ _id: 'p', docente: 'd0', inicio: '2026-03-02', fin: '2026-03-02' }];
  const ctx = { fecha: '2026-03-02', docentes: e.docentes, plazas: e.plazas, clases, carga: e.carga, bloques: e.bloques, suplencias: [], permisos, asistencia: [], secciones: e.secciones, feriados: new Set(), noDisp: [] };
  const pend = clasesSinCubrir(ctx);
  assert.equal(pend.length, 1); assert.equal(pend[0].ausente, 'd0'); assert.equal(pend[0].motivo, 'Permiso');
  const cand = candidatosSuplente({ ...ctx, clase: 'c1' });
  assert.deepEqual(cand.map((x) => x.docente._id), ['d1', 'd2'], 'd0 es el ausente y no aparece');
  assert.ok(cand.every((x) => x.libre), 'd1 da clase en la hora siguiente, no en la misma');
  const mal = reglasSuplencia({ ...ctx, fila: { _id: 'n', fecha: '2026-03-02', clase: 'c1', suplente: 'd0' }, nuevo: true });
  assert.match(mal.errores.join(), /mismo docente/);
  const otroDia = reglasSuplencia({ ...ctx, fila: { _id: 'n', fecha: '2026-03-03', clase: 'c1', suplente: 'd2' }, nuevo: true });
  assert.match(otroDia.errores.join(), /lunes/);
  const bien = reglasSuplencia({ ...ctx, fila: { _id: 'n', fecha: '2026-03-02', clase: 'c1', suplente: 'd2' }, nuevo: true });
  assert.deepEqual(bien.errores, []); assert.equal(bien.derivados.ausente, 'd0');
});

// ---------------------------------------------------------------- servidor
function preparar() {
  const s = crearServidorSimulado();
  const dir = s.llamar({ accion: 'setup', codigo: s.instalar(), usuario: 'diego', nombre: 'Diego C.', cargo: 'Administrador', clave: CLAVE });
  const sync = (ses, cambios) => s.llamar({ accion: 'sync', token: ses.token, anio: ses.anio, cambios });
  const nuevo = (mod, campos, extra = {}) => ({ opid: uid(), mod, id: uid(), campos, base: 0, anio: dir.anio, ...extra });
  const uno = (c, ses = dir) => sync(ses, [c]).resultados[0];
  const filas = (mod) => sync(dir, []).filas[mod] || [];
  const mk = (mod, campos) => { const c = nuevo(mod, campos); const r = uno(c); assert.equal(r.estado, 'ok', mod + ': ' + JSON.stringify(r)); return c.id; };
  const bl = (t, n) => 'bloque' + t.slice(0, 3).toLowerCase() + ('0' + n).slice(-2);
  const d1 = mk('docentes', { nip: 'D-1', nombre: 'Ana Prueba', estado: 'Activo', nombramiento: 'Propietario (planta)' });
  const d2 = mk('docentes', { nip: 'D-2', nombre: 'Beto Prueba', estado: 'Activo', nombramiento: 'Propietario (planta)' });
  for (const d of [d1, d2]) mk('plazas', { docente: d, turno: 'Matutino', forma_pago: 'SB', jornada_min: 300, estado: 'Activa' });
  const mat = mk('materias', { nombre: 'Matemática', abreviatura: 'MAT', color: '#2a78d6', estado: 'Activa' });
  const len = mk('materias', { nombre: 'Lenguaje', abreviatura: 'LEN', color: '#eb6834', estado: 'Activa' });
  const sec = mk('secciones', { grado: '7.º', seccion: 'A', turno: 'Matutino', estado: 'Activa' });
  const sec2 = mk('secciones', { grado: '7.º', seccion: 'B', turno: 'Matutino', estado: 'Activa' });
  const c1 = mk('carga', { docente: d1, seccion: sec, materia: mat, horas: 2 });
  const c2 = mk('carga', { docente: d1, seccion: sec2, materia: mat, horas: 2 });
  const c3 = mk('carga', { docente: d2, seccion: sec, materia: len, horas: 2 });
  return { s, dir, sync, nuevo, uno, filas, mk, bl, d1, d2, mat, len, sec, sec2, c1, c2, c3 };
}

test('servidor: siembra las franjas del horario una sola vez', () => {
  const { filas } = preparar();
  assert.equal(filas('bloques_horario').length, BLOQUES_BASE.length);
});

test('servidor: la carga exige plaza en el turno, no se repite y no se borra con clases', () => {
  const { uno, nuevo, mk, d1, mat, sec, c1, bl, dir, sync } = preparar();
  const turnoV = mk('secciones', { grado: '8.º', seccion: 'A', turno: 'Vespertino', estado: 'Activa' });
  const r = uno(nuevo('carga', { docente: d1, seccion: turnoV, materia: mat, horas: 3 }));
  assert.equal(r.estado, 'rechazado'); assert.match(r.mensaje, /plaza activa en el turno Vespertino/);
  assert.equal(uno(nuevo('carga', { docente: d1, seccion: sec, materia: mat, horas: 1 })).estado, 'rechazado', 'sección + materia ya asignadas');
  mk('clases', { seccion: sec, dia: 1, bloque: bl('Matutino', 1), carga: c1 });
  const del = uno({ opid: uid(), mod: 'carga', id: c1, eliminar: true, base: Number.MAX_SAFE_INTEGER, anio: dir.anio, motivo: 'prueba' });
  assert.equal(del.estado, 'rechazado'); assert.match(del.mensaje, /todavía se usa \(1 en «Horario de clases»\)/);
  assert.ok(sync(dir, []).ok);
});

test('servidor: el horario rechaza choques y completa docente y materia', () => {
  const { uno, nuevo, mk, filas, sec, sec2, c1, c2, c3, bl, mat, d1 } = preparar();
  const id = mk('clases', { seccion: sec, dia: 1, bloque: bl('Matutino', 1), carga: c1 });
  const c = filas('clases').find((x) => x._id === id);
  assert.equal(c.docente, d1); assert.equal(c.materia, mat);
  assert.match(uno(nuevo('clases', { seccion: sec2, dia: 1, bloque: bl('Matutino', 1), carga: c2 })).mensaje, /ya da clase/, 'mismo docente, misma hora');
  assert.match(uno(nuevo('clases', { seccion: sec, dia: 1, bloque: bl('Matutino', 1), carga: c3 })).mensaje, /ya tiene clase/);
  assert.match(uno(nuevo('clases', { seccion: sec, dia: 1, bloque: bl('Matutino', 4), carga: c3 })).mensaje, /recreo/i);
  assert.match(uno(nuevo('clases', { seccion: sec, dia: 2, bloque: bl('Vespertino', 1), carga: c3 })).mensaje, /turno/);
  assert.equal(uno(nuevo('clases', { seccion: sec2, dia: 2, bloque: bl('Matutino', 1), carga: c2 })).estado, 'ok');
  assert.match(uno(nuevo('clases', { seccion: sec2, dia: 3, bloque: bl('Matutino', 1), carga: c2 })).estado, /ok/);
  assert.match(uno(nuevo('clases', { seccion: sec2, dia: 4, bloque: bl('Matutino', 1), carga: c2 })).mensaje, /Ya se asignaron/);
});

test('servidor: reservas de aulas y suplencias', () => {
  const { uno, nuevo, mk, sec, c1, d1, d2, bl, dir } = preparar();
  const aula = mk('aulas', { nombre: 'Laboratorio', tipo: 'Laboratorio', capacidad: 30, estado: 'Activa' });
  assert.equal(uno(nuevo('reservas', { aula, fecha: '2026-03-10', inicio: '08:00', fin: '09:00', motivo: 'Reunión' })).estado, 'ok');
  assert.equal(uno(nuevo('reservas', { aula, fecha: '2026-03-10', inicio: '08:30', fin: '09:30', motivo: 'Otra' })).estado, 'rechazado', 'se cruza');
  assert.equal(uno(nuevo('reservas', { aula, fecha: '2026-03-10', inicio: '09:00', fin: '10:00', motivo: 'Seguida' })).estado, 'ok');
  const cl = mk('clases', { seccion: sec, dia: 1, bloque: bl('Matutino', 1), carga: c1 });
  assert.match(uno(nuevo('suplencias', { fecha: '2026-03-03', clase: cl, suplente: d2, motivo: 'Permiso' })).mensaje, /lunes/);
  assert.match(uno(nuevo('suplencias', { fecha: '2026-03-02', clase: cl, suplente: d1, motivo: 'Permiso' })).mensaje, /mismo docente/);
  const ok = nuevo('suplencias', { fecha: '2026-03-02', clase: cl, suplente: d2, motivo: 'Permiso' });
  assert.equal(uno(ok).estado, 'ok');
  assert.equal(uno(nuevo('suplencias', { fecha: '2026-03-02', clase: cl, suplente: d2, motivo: 'Permiso' })).estado, 'rechazado', 'la clase ya tiene suplente ese día');
  const del = uno({ opid: uid(), mod: 'clases', id: cl, eliminar: true, base: Number.MAX_SAFE_INTEGER, anio: dir.anio, motivo: 'prueba' });
  assert.equal(del.estado, 'rechazado', 'una clase con suplencias no se borra');
});

test('servidor: franjas que se cruzan y permisos por rol', () => {
  const { uno, nuevo, s, dir, filas } = preparar();
  assert.equal(uno(nuevo('bloques_horario', { turno: 'Matutino', numero: 9, tipo: 'Clase', inicio: '07:10', fin: '07:30' })).estado, 'rechazado');
  assert.equal(uno(nuevo('bloques_horario', { turno: 'Matutino', numero: 9, tipo: 'Clase', inicio: '11:45', fin: '12:00' })).estado, 'ok');
  assert.ok(s.llamar({ accion: 'usuarios.guardar', token: dir.token, usuario: 'digita', nombre: 'D', rol: 'Digitador', clave: CLAVE }).ok);
  const dig = s.llamar({ accion: 'login', usuario: 'digita', clave: CLAVE });
  assert.equal(uno(nuevo('secciones', { grado: '9.º', seccion: 'A', turno: 'Matutino', estado: 'Activa' }), dig).codigo, 'PERMISO');
  assert.equal(uno(nuevo('reservas', { aula: filas('aulas')[0] && filas('aulas')[0]._id || uid(), fecha: '2026-03-10', inicio: '08:00', fin: '09:00', motivo: 'X' }), dig).codigo === 'PERMISO', false, 'el Digitador sí reserva (falla por otra razón, no de permiso)');
});
