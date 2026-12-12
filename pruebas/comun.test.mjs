import test from 'node:test';
import assert from 'node:assert/strict';
import { aCentavos, centavosATexto, formatoDinero, sumaCentavos, esFecha, normalizar, validarFila, uid, ID_RE, puede } from '../fuente/compartido/comun.js';
import { fusionar } from '../fuente/compartido/fusion.js';
import { MODULOS } from '../fuente/compartido/esquema.js';

test('dinero: texto a centavos enteros sin flotantes', () => {
  assert.equal(aCentavos('12'), 1200);
  assert.equal(aCentavos('12.5'), 1250);
  assert.equal(aCentavos('$ 1,234.56'), 123456);
  assert.equal(aCentavos('0.07'), 7);
  assert.equal(aCentavos('-3.10'), -310);
  assert.equal(aCentavos('19.99') + aCentavos('0.01'), 2000);   // con floats daría 19.999999...
  for (const malo of ['', 'abc', '1.234', '1,23', '12.', '.5', '1e3', null, 5]) assert.equal(aCentavos(malo), null, String(malo));
  assert.equal(aCentavos('-0'), 0);
  assert.ok(Object.is(aCentavos('-0.00'), 0));
});

test('dinero: formato', () => {
  assert.equal(formatoDinero(123456), '$1,234.56');
  assert.equal(formatoDinero(5), '$0.05');
  assert.equal(formatoDinero(-100000), '-$1,000.00');
  assert.equal(centavosATexto(1250), '12.50');
  assert.equal(sumaCentavos([10, 20, 5]), 35);
});

test('fechas, texto e ids', () => {
  assert.ok(esFecha('2026-02-28')); assert.ok(!esFecha('2026-02-30')); assert.ok(!esFecha('26-1-1'));
  assert.equal(normalizar('  Ángel Peña '), 'angel pena');
  const a = uid(), b = uid();
  assert.ok(ID_RE.test(a)); assert.notEqual(a, b);
});

test('validarFila: tipos, obligatorios y campos desconocidos', () => {
  const m = MODULOS.rubros;
  assert.deepEqual(validarFila(m, { nombre: 'Matrícula', tipo: 'Ingreso', precio: 1500 }).errores, []);
  const r = validarFila(m, { nombre: '', tipo: 'Otro', precio: 12.5, x: 1 });
  const claves = r.errores.map((e) => e.k).sort();
  assert.deepEqual(claves, ['nombre', 'precio', 'tipo', 'x']);
  assert.equal(validarFila(m, { nombre: 'A', tipo: 'Egreso' }).valores.estado, 'Activo');   // valor por defecto
  assert.equal(validarFila(m, { nombre: '  Cuota  ' }, true).valores.nombre, 'Cuota');        // parcial
});

test('permisos por rol', () => {
  assert.ok(puede(MODULOS.proveedores, 'Tesorero', 'escribir'));
  assert.ok(!puede(MODULOS.proveedores, 'Tesorero', 'eliminar'));
  assert.ok(!puede(MODULOS.proveedores, 'Consulta', 'escribir'));
  assert.ok(puede(MODULOS.proveedores, 'Consulta', 'leer'));
  assert.ok(puede(MODULOS.rubros, 'Director', 'eliminar'));
  assert.ok(!puede(MODULOS.usuarios, 'Director', 'leer'));   // solo servidor
});

test('fusión: conflicto por campo con reloj del servidor', () => {
  const base = { _id: 'x', _del: 0, _upd_srv: 100, _cv: { nombre: 50, telefono: 100 }, nombre: 'A', telefono: '1', nit: '' };
  // el cliente editó cuando el servidor estaba en 60: telefono cambió después (100 > 60) => conflicto; nombre no (50 <= 60)
  const r = fusionar(base, { campos: { nombre: 'B', telefono: '2' }, base: 60 }, 200, 'u1');
  assert.equal(r.estado, 'parcial');
  assert.deepEqual(r.aplicados, ['nombre']); assert.deepEqual(r.conflictos, ['telefono']);
  assert.equal(r.fila.nombre, 'B'); assert.equal(r.fila.telefono, '1'); assert.equal(r.fila._upd_srv, 200);
  assert.equal(base.nombre, 'A', 'no muta la fila original');
  assert.equal(fusionar(base, { campos: { telefono: '1' }, base: 0 }, 300).estado, 'sin_cambios');
  assert.equal(fusionar(base, { eliminar: true }, 300).estado, 'eliminado');
  assert.equal(fusionar({ ...base, _del: 1 }, { campos: { nombre: 'Z' }, base: 999 }, 300).estado, 'rechazado');
  assert.equal(fusionar(null, { campos: { nombre: 'N' } }, 10, 'u').estado, 'creado');
});
