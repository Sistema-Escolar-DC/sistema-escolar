import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { validarNovedades, contarNoLeidas, comparar } from '../sitio/js/compartido/novedades.js';

const lista = JSON.parse(readFileSync(new URL('../fuente/web/novedades.json', import.meta.url), 'utf8'));
const pkg = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8'));

test('novedades.json es válido y está ordenado de la más nueva a la más antigua', () => {
  assert.deepEqual(validarNovedades(lista), []);
});

test('la versión de package.json tiene su entrada en novedades.json (súbala al publicar un cambio)', () => {
  assert.equal(lista[0].version, pkg.version, 'Agregue arriba de fuente/web/novedades.json una entrada con la versión de package.json');
});

test('validación detecta errores típicos', () => {
  const ok = { version: '1.0.0', fecha: '2026-01-02', titulo: 'x', cambios: ['a'] };
  assert.deepEqual(validarNovedades([ok]), []);
  assert.ok(validarNovedades([]).length);
  assert.ok(validarNovedades([{ ...ok, version: '1.0' }]).length);
  assert.ok(validarNovedades([{ ...ok, fecha: '2/1/2026' }]).length);
  assert.ok(validarNovedades([{ ...ok, fecha: '2026-13-45' }]).length);
  assert.ok(validarNovedades([{ ...ok, cambios: [] }]).length);
  assert.ok(validarNovedades([ok, { ...ok, version: '1.1.0' }]).length, 'orden incorrecto');
  assert.ok(validarNovedades([ok, ok]).length, 'versión repetida');
});

test('comparar versiones numéricamente', () => {
  assert.ok(comparar('0.10.0', '0.9.0') > 0);
  assert.equal(comparar('1.2.3', '1.2.3'), 0);
});

test('no leídas: cuenta lo más nuevo que la última versión vista', () => {
  const l = [{ version: '0.3.0' }, { version: '0.2.0' }, { version: '0.1.0' }];
  assert.equal(contarNoLeidas(l, '0.3.0'), 0);
  assert.equal(contarNoLeidas(l, '0.2.0'), 1);
  assert.equal(contarNoLeidas(l, '0.1.0'), 2);
  assert.equal(contarNoLeidas(l, ''), 3, 'nunca la abrió');
  assert.equal(contarNoLeidas(l, '9.9.9'), 3, 'versión vista desconocida');
  assert.equal(contarNoLeidas([], ''), 0);
});
