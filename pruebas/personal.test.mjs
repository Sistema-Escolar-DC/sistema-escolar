// Personal docente: reglas puras (las mismas que usan el servidor y la web) y su cumplimiento en el servidor.
// Todos los datos son ficticios.
import test from 'node:test';
import assert from 'node:assert/strict';
import { crearServidorSimulado } from './gas-simulado.mjs';
import { uid } from '../fuente/compartido/comun.js';
import {
  pascua, feriadosPredeterminados, conjuntoFeriados, sumarHabiles, habilesEntre, minutosTarde, tiempoAMin, formatoTiempo, proximoCumple, revisionExpediente,
  alertasPersonal, configPersonal, saldosDocente, minutosSalidaTemprana, TIPOS_PERMISO_BASE,
} from '../fuente/compartido/reglas-personal.js';

const CLAVE = 'ClaveSegura#1';
const CFG = configPersonal({});

test('reglas: Semana Santa, días hábiles y tiempos', () => {
  assert.equal(pascua(2026), '2026-04-05');
  const fer = conjuntoFeriados(feriadosPredeterminados(2026));
  assert.ok(fer.has('2026-04-03') && fer.has('2026-05-01') && fer.has('2026-09-15'));
  assert.equal(sumarHabiles('2026-03-02', 5, fer), '2026-03-06');
  assert.equal(sumarHabiles('2026-03-06', 2, fer), '2026-03-09', 'cuenta el día de inicio y salta el fin de semana');
  assert.equal(habilesEntre('2026-04-01', '2026-04-10', fer), 6, 'sin jueves ni viernes santo ni fin de semana');
  assert.equal(tiempoAMin(1, 2, 30, 300), 300 + 120 + 30);
  assert.equal(formatoTiempo(750, 300), '2 días 2 h 30 min');
});

test('reglas: llegada tardía respeta la tolerancia', () => {
  assert.equal(minutosTarde('07:05', '07:00', 5), 0);
  assert.equal(minutosTarde('07:06', '07:00', 5), 6);
  assert.equal(minutosTarde('06:55', '07:00', 0), 0);
  const plaza = { turno: 'Matutino', jornada_min: 300, horario: '' };
  assert.ok(minutosSalidaTemprana('10:00', plaza, CFG, '2026-03-02', new Set()) > 0);
});

test('reglas: cumpleaños, expediente y alertas', () => {
  assert.deepEqual(proximoCumple('1990-03-10', '2026-03-10'), { dias: 0, fecha: '2026-03-10', edad: 36 });
  assert.equal(proximoCumple('1990-03-09', '2026-03-10').fecha, '2027-03-09');
  assert.equal(proximoCumple('2000-02-29', '2026-03-01').fecha, '2027-02-28');
  const r = revisionExpediente({ nombre: 'Ana', telefono: '7000-0000' }, { dui: '00000000-0' }, []);
  assert.ok(r.ok >= 2 && r.ok < r.total);
  const docentes = [{ _id: 'd1', nombre: 'Ana Prueba', estado: 'Activo', vigencia: '2026-03-20' }];
  const al = alertasPersonal({ hoy: '2026-03-10', docentes, plazas: [], permisos: [], asistencias: [], tipos: [], expedientes: [], items: [], cfg: CFG, anio: 2026 });
  assert.equal(al.length, 1); assert.match(al[0].texto, /Nombramiento vence/);
});

test('reglas: el saldo comparte jornada entre turnos', () => {
  const tipos = [{ _id: 't1', ...TIPOS_PERMISO_BASE.find((t) => t.codigo === 'PER') }];
  const plazas = [{ _id: 'p1', docente: 'd1', turno: 'Matutino', jornada_min: 300, estado: 'Activa' }, { _id: 'p2', docente: 'd1', turno: 'Vespertino', jornada_min: 300, estado: 'Activa' }];
  const permisos = [{ _id: 'x', docente: 'd1', turno: 'Matutino', tipo: 't1', inicio: '2026-03-02', fin: '2026-03-02', dias: 1, horas: 0, minutos: 0, jornada_min: 300 }];
  const s = saldosDocente({ docenteId: 'd1', anio: 2026, permisos, tipos, plazas, cfg: { ...CFG, saldoAmbos: true }, turno: 'Vespertino' });
  assert.equal(s.tipos.t1.usado, 300);
});

// ---------------------------------------------------------------- servidor
function preparar() {
  const s = crearServidorSimulado();
  const dir = s.llamar({ accion: 'setup', codigo: s.instalar(), usuario: 'diego', nombre: 'Diego C.', cargo: 'Administrador', clave: CLAVE });
  const sesion = (usuario, rol) => {
    assert.equal(s.llamar({ accion: 'usuarios.guardar', token: dir.token, usuario, nombre: 'Usuario ' + usuario, rol, clave: CLAVE }).ok, true);
    return s.llamar({ accion: 'login', usuario, clave: CLAVE });
  };
  const sync = (ses, cambios) => s.llamar({ accion: 'sync', token: ses.token, anio: ses.anio, cambios });
  const nuevo = (mod, campos, extra = {}) => ({ opid: uid(), mod, id: uid(), campos, base: 0, anio: dir.anio, ...extra });
  const uno = (ses, c) => sync(ses, [c]).resultados[0];
  const tipos = sync(dir, []).filas.tipos_permiso;
  const per = tipos.find((t) => t.codigo === 'PER')._id;
  const doc = nuevo('docentes', { nip: 'D-001', nombre: 'Ana Prueba', estado: 'Activo', nombramiento: 'Propietario (planta)' });
  const plaza = nuevo('plazas', { docente: doc.id, turno: 'Matutino', forma_pago: 'SB', jornada_min: 300, estado: 'Activa' });
  const base = sync(dir, [doc, plaza]).resultados;
  assert.deepEqual(base.map((r) => r.estado), ['ok', 'ok'], JSON.stringify(base));
  const permiso = (campos) => nuevo('permisos', { docente: doc.id, turno: 'Matutino', tipo: per, inicio: '2026-03-02', fin: '2026-03-02', dias: 1, horas: 0, minutos: 0, jornada_min: 0, ...campos });
  const filaDe = (ses, mod, id) => sync(ses, []).filas[mod].find((f) => f._id === id);
  return { s, dir, sesion, sync, filaDe, nuevo, uno, doc, plaza, per, permiso };
}

test('servidor: siembra tipos de permiso y feriados una sola vez', () => {
  const { sync, dir } = preparar();
  const f = sync(dir, []).filas;
  assert.equal(f.tipos_permiso.length, TIPOS_PERMISO_BASE.length);
  assert.ok(f.feriados.some((x) => x.fecha === '2026-05-01'));
  assert.equal(sync(dir, []).filas.tipos_permiso.length, TIPOS_PERMISO_BASE.length, 'el segundo sync no duplica la siembra');
});

test('servidor: permisos validan límite anual, traslapes e ID repetido y fijan la jornada', () => {
  const { uno, dir, permiso, filaDe } = preparar();
  const c = permiso({ dias: 3, inicio: '2026-03-02', fin: '2026-03-04', id_permiso: 'A-1' });
  const a = uno(dir, c);
  assert.equal(a.estado, 'ok', JSON.stringify(a));
  assert.equal(filaDe(dir, 'permisos', c.id).jornada_min, 300, 'la jornada la fija el servidor');
  assert.equal(uno(dir, permiso({ dias: 1, inicio: '2026-03-03', fin: '2026-03-03' })).estado, 'rechazado', 'traslape');
  assert.equal(uno(dir, permiso({ dias: 1, inicio: '2026-03-10', fin: '2026-03-10', id_permiso: 'A-1' })).estado, 'rechazado', 'ID repetido');
  assert.equal(uno(dir, permiso({ dias: 2, inicio: '2026-03-10', fin: '2026-03-11' })).estado, 'ok');
  const r = uno(dir, permiso({ dias: 1, inicio: '2026-03-12', fin: '2026-03-12' }));
  assert.equal(r.estado, 'rechazado'); assert.match(r.mensaje, /límite anual/);
  assert.equal(uno(dir, permiso({ dias: 1, inicio: '2025-03-12', fin: '2025-03-12' })).estado, 'rechazado', 'otro año');
});

test('servidor: llegadas tardías — el servidor calcula los minutos y rechaza lo que no es tardanza', () => {
  const { uno, dir, nuevo, doc, filaDe } = preparar();
  const t = (campos) => nuevo('asistencia', { docente: doc.id, turno: 'Matutino', fecha: '2026-03-02', tipo: 'Llegada tardía', hora: '', minutos: 0, justificada: false, obs: '', ...campos });
  const c = t({ hora: '07:20', minutos: 1 });
  const ok = uno(dir, c);
  assert.equal(ok.estado, 'ok', JSON.stringify(ok)); assert.equal(filaDe(dir, 'asistencia', c.id).minutos, 20, 'ignora los minutos enviados');
  assert.equal(uno(dir, t({ fecha: '2026-03-03', hora: '07:00' })).estado, 'rechazado', 'dentro de la hora de entrada');
  assert.equal(uno(dir, t({ fecha: '2031-03-03', hora: '07:30' })).estado, 'rechazado', 'fecha futura');
  assert.equal(uno(dir, t({ fecha: '2026-03-04', tipo: 'Inasistencia' })).estado, 'ok');
});

test('servidor: docentes únicos, protegidos y tipos de permiso con código fijo', () => {
  const { uno, dir, nuevo, doc, permiso, per, sync } = preparar();
  assert.equal(uno(dir, nuevo('docentes', { nip: 'd-001', nombre: 'Otra Persona', estado: 'Activo', nombramiento: 'Propietario (planta)' })).estado, 'rechazado', 'NIP repetido sin importar mayúsculas');
  assert.equal(uno(dir, permiso({ dias: 1 })).estado, 'ok');
  const del = uno(dir, { opid: uid(), mod: 'docentes', id: doc.id, eliminar: true, base: Number.MAX_SAFE_INTEGER, motivo: 'prueba' });
  assert.equal(del.estado, 'rechazado', 'tiene permisos y plazas');
  const cambio = uno(dir, { opid: uid(), mod: 'tipos_permiso', id: per, campos: { codigo: 'XXX' }, base: Number.MAX_SAFE_INTEGER });
  assert.equal(cambio.estado, 'rechazado', 'el código de un tipo no se cambia');
  assert.ok(sync(dir, []).ok);
});

test('servidor: permisos por rol del personal', () => {
  const { sesion, uno, permiso, nuevo, doc } = preparar();
  const dig = sesion('digita', 'Digitador'), con = sesion('consulta', 'Consulta'), tes = sesion('tesorera', 'Tesorero');
  assert.equal(uno(dig, permiso({ dias: 1 })).estado, 'ok');
  assert.equal(uno(con, permiso({ dias: 1, inicio: '2026-03-20', fin: '2026-03-20' })).codigo, 'PERMISO');
  assert.equal(uno(tes, permiso({ dias: 1, inicio: '2026-03-23', fin: '2026-03-23' })).codigo, 'PERMISO');
  assert.equal(uno(dig, nuevo('expedientes', { docente: doc.id })).codigo, 'PERMISO', 'el expediente es solo de Director y Contador');
});
