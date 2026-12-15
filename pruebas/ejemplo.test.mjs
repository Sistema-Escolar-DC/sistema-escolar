// Datos de ejemplo opcionales: todos los registros pasan las reglas del servidor, y se pueden quitar sin dejar rastro.
import test from 'node:test';
import assert from 'node:assert/strict';
import { crearServidorSimulado } from './gas-simulado.mjs';
import { planEjemplo, esEjemplo, ORDEN_EJEMPLO, PREFIJO_EJEMPLO } from '../fuente/compartido/datos-ejemplo.js';
import { ID_RE, uid } from '../fuente/compartido/comun.js';
import { MODULOS } from '../fuente/compartido/esquema.js';

const CLAVE = 'ClaveSegura#1';
function preparar() {
  const s = crearServidorSimulado();
  const dir = s.llamar({ accion: 'setup', codigo: s.instalar(), usuario: 'diego', nombre: 'Diego C.', cargo: 'Administrador', clave: CLAVE });
  const sync = (cambios) => s.llamar({ accion: 'sync', token: dir.token, anio: dir.anio, cambios });
  const tipos = sync([]).filas.tipos_permiso;
  return { s, dir, sync, tipos };
}
const cambio = (dir, o) => ({ opid: uid(), mod: o.mod, id: o.id, campos: o.valores, base: 0, anio: MODULOS[o.mod].ambito === 'a' ? dir.anio : 0 });

test('ejemplo: el plan tiene identificadores válidos, solo módulos conocidos y las referencias van después de lo referenciado', () => {
  const { tipos, dir } = preparar();
  const plan = planEjemplo({ anio: dir.anio, tipos });
  assert.ok(plan.length > 80);
  for (const o of plan) {
    assert.ok(ID_RE.test(o.id) && esEjemplo(o.id) && o.id.startsWith(PREFIJO_EJEMPLO), o.id);
    assert.ok(ORDEN_EJEMPLO.includes(o.mod), o.mod);
  }
  assert.equal(new Set(plan.map((o) => o.id)).size, plan.length, 'sin identificadores repetidos');
  // todo lo que un registro referencia ya se creó antes
  const vistos = new Set();
  for (const o of plan) {
    for (const c of MODULOS[o.mod].campos) if (c.t === 'ref' && esEjemplo(o.valores[c.k])) assert.ok(vistos.has(o.valores[c.k]), `${o.id}.${c.k} apunta a ${o.valores[c.k]} que aún no existe`);
    vistos.add(o.id);
  }
});

test('ejemplo: el servidor acepta todo el plan, es repetible y se quita por completo', () => {
  const { dir, sync, tipos } = preparar();
  const plan = planEjemplo({ anio: dir.anio, tipos });
  const r = sync(plan.map((o) => cambio(dir, o))).resultados;
  const malos = r.map((x, i) => ({ ...x, mod: plan[i].mod, id: plan[i].id })).filter((x) => x.estado !== 'ok');
  assert.deepEqual(malos, [], JSON.stringify(malos));
  const filas = sync([]).filas;
  for (const mod of ORDEN_EJEMPLO) assert.ok(filas[mod].some((f) => esEjemplo(f._id)), 'falta ' + mod);
  assert.equal(filas.docentes.length, 8);
  assert.equal(filas.plazas.length, 9, 'una docente trabaja en los dos turnos');

  // cargarlo otra vez no duplica nada (edita lo mismo)
  const otra = sync(plan.map((o) => ({ ...cambio(dir, o), base: filas[o.mod].find((f) => f._id === o.id)._upd_srv }))).resultados;
  assert.equal(otra.filter((x) => x.estado === 'error').length, 0, JSON.stringify(otra.filter((x) => x.estado === 'error')));
  assert.equal(sync([]).filas.docentes.length, 8);

  // quitar: de lo último a lo primero
  const quitar = [];
  for (const mod of [...ORDEN_EJEMPLO].reverse()) for (const f of sync([]).filas[mod].filter((x) => esEjemplo(x._id))) quitar.push({ opid: uid(), mod, id: f._id, campos: {}, base: f._upd_srv, anio: MODULOS[mod].ambito === 'a' ? dir.anio : 0, eliminar: true, motivo: 'prueba' });
  const q = sync(quitar).resultados;
  assert.deepEqual(q.filter((x) => x.estado !== 'ok'), [], JSON.stringify(q.filter((x) => x.estado !== 'ok')));
  const fin = sync([]).filas;
  for (const mod of ORDEN_EJEMPLO) assert.equal(fin[mod].filter((f) => esEjemplo(f._id) && !f._del).length, 0, mod);
});

test('ejemplo: sin tipos de permiso reales no inventa permisos', () => {
  const plan = planEjemplo({ anio: 2026, tipos: [] });
  assert.equal(plan.filter((o) => o.mod === 'permisos').length, 0);
});
