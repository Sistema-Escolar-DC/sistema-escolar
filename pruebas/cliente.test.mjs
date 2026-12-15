import test from 'node:test';
import assert from 'node:assert/strict';
import { crearServidorSimulado } from './gas-simulado.mjs';
import { Almacen, AdaptadorMemoria, Datos } from '../sitio/js/almacen.js';
import { Sincronizador } from '../sitio/js/sincronizacion.js';
import { ErrorApi, ErrorRed } from '../sitio/js/api.js';

const CLAVE = 'ClaveSegura#1';

function mundo() {
  const s = crearServidorSimulado();
  const codigo = s.instalar();
  const dir = s.llamar({ accion: 'setup', codigo, usuario: 'diego', nombre: 'Diego', clave: CLAVE });
  const usuario = (u, rol) => { s.llamar({ accion: 'usuarios.guardar', token: dir.token, usuario: u, nombre: u, rol, clave: CLAVE }); return s.llamar({ accion: 'login', usuario: u, clave: CLAVE }); };
  // Un "equipo" = almacén local + sincronizador conectado (o no) al servidor simulado
  const equipo = (perfil) => {
    const est = { enLinea: true, perderRespuesta: false };
    const alm = new Almacen(new AdaptadorMemoria());
    const api = async (accion, datos) => {
      if (!est.enLinea) throw new ErrorRed('Sin conexión con el servidor.');
      const r = s.llamar({ accion, token: perfil.token, ...datos });
      if (est.perderRespuesta) { est.perderRespuesta = false; throw new ErrorRed('Sin conexión con el servidor.'); }
      if (!r.ok) throw new ErrorApi(r.codigo, r.mensaje);
      return r;
    };
    const getAnio = () => perfil.anio;
    return { est, alm, datos: new Datos(alm, getAnio), sync: new Sincronizador({ almacen: alm, api, getAnio }), perfil };
  };
  return { s, dir, usuario, equipo };
}

test('sin conexión: se guarda local, se ve como pendiente y se sincroniza al volver internet', async () => {
  const { s, dir, equipo } = mundo();
  const a = equipo(dir);
  a.est.enLinea = false;
  const { id } = await a.datos.guardar('proveedores', null, { nombre: 'Librería Central', telefono: '2222-3333' });
  let lista = await a.datos.lista('proveedores');
  assert.equal(lista.length, 1); assert.equal(lista[0]._pend, true); assert.equal(lista[0].estado, 'Activo');
  await a.sync.ejecutar();
  assert.equal(a.sync.estado.fase, 'offline'); assert.equal(a.sync.estado.pendientes, 1);
  assert.equal((await a.datos.lista('proveedores')).length, 1, 'sigue visible mientras tanto');
  a.est.enLinea = true;
  await a.sync.ejecutar();
  assert.equal(a.sync.estado.fase, 'ok'); assert.equal(a.sync.estado.pendientes, 0);
  lista = await a.datos.lista('proveedores');
  assert.equal(lista[0]._pend, false); assert.ok(lista[0]._upd_srv > 0, 'trae la marca de tiempo del servidor');
  assert.equal(s.llamar({ accion: 'sync', token: dir.token, anio: dir.anio }).filas.proveedores[0]._id, id);
});

test('dos equipos: el segundo recibe lo del primero y edita con la base correcta', async () => {
  const { dir, equipo } = mundo();
  const a = equipo(dir), b = equipo(dir);
  const { id } = await a.datos.guardar('proveedores', null, { nombre: 'Ferretería' });
  await a.sync.ejecutar(); await b.sync.ejecutar();
  assert.equal((await b.datos.lista('proveedores'))[0].nombre, 'Ferretería');
  await b.datos.guardar('proveedores', id, { nombre: 'Ferretería El Sol', estado: 'Activo' });
  await b.sync.ejecutar(); await a.sync.ejecutar();
  assert.equal((await a.datos.lista('proveedores'))[0].nombre, 'Ferretería El Sol');
  assert.deepEqual(await a.alm.rechazados(), []);
});

test('conflicto por campo: gana el servidor en el campo en disputa y el resto se conserva', async () => {
  const { dir, equipo } = mundo();
  const a = equipo(dir), b = equipo(dir);
  const { id } = await a.datos.guardar('proveedores', null, { nombre: 'Distribuidora', telefono: '1111-1111' });
  await a.sync.ejecutar(); await b.sync.ejecutar();
  b.est.enLinea = false;                                         // B edita sin conexión
  await b.datos.guardar('proveedores', id, { telefono: '9999-9999', nit: '0614-000000-000-0' });
  await a.datos.guardar('proveedores', id, { telefono: '2222-2222' });
  await a.sync.ejecutar();                                        // A llega primero
  b.est.enLinea = true;
  await b.sync.ejecutar();
  const fila = (await b.datos.lista('proveedores'))[0];
  assert.equal(fila.telefono, '2222-2222', 'valor del servidor');
  assert.equal(fila.nit, '0614-000000-000-0', 'el campo sin conflicto se aplicó');
  const r = await b.alm.rechazados();
  assert.equal(r.length, 1); assert.deepEqual(r[0].conflicto, ['telefono']); assert.match(r[0].mensaje, /telefono/);
  assert.equal((await b.alm.cola()).length, 0);
});

test('rechazo por rol: el cambio local desaparece y queda el motivo', async () => {
  const { usuario, equipo } = mundo();
  const lectora = equipo(usuario('lectora', 'Consulta'));
  await lectora.datos.guardar('proveedores', null, { nombre: 'No debería' });
  assert.equal((await lectora.datos.lista('proveedores')).length, 1);
  await lectora.sync.ejecutar();
  assert.equal((await lectora.datos.lista('proveedores')).length, 0);
  const r = await lectora.alm.rechazados();
  assert.equal(r.length, 1); assert.match(r[0].mensaje, /Consulta/);
});

test('la cola junta ediciones y descarta altas que se eliminan antes de sincronizar', async () => {
  const { dir, equipo } = mundo();
  const a = equipo(dir);
  const { id } = await a.datos.guardar('proveedores', null, { nombre: 'Uno' });
  await a.sync.ejecutar();
  const base = (await a.datos.lista('proveedores'))[0]._upd_srv;
  a.est.enLinea = false;
  await a.datos.guardar('proveedores', id, { telefono: '1' });
  await a.datos.guardar('proveedores', id, { nit: '2' });
  const cola = await a.alm.cola();
  assert.equal(cola.length, 1); assert.deepEqual(cola[0].campos, { telefono: '1', nit: '2' }); assert.equal(cola[0].base, base);
  assert.equal((await a.datos.guardar('proveedores', id, { telefono: '1' })).sinCambios, true);
  const { id: id2 } = await a.datos.guardar('proveedores', null, { nombre: 'Efímero' });
  await a.datos.eliminar('proveedores', id2);
  assert.equal((await a.alm.cola()).length, 1, 'alta + baja sin sincronizar = nada que enviar');
});

test('respuesta perdida: el reintento no duplica registros', async () => {
  const { s, dir, equipo } = mundo();
  const a = equipo(dir);
  await a.datos.guardar('proveedores', null, { nombre: 'Única' });
  a.est.perderRespuesta = true;
  await a.sync.ejecutar();
  assert.equal(a.sync.estado.fase, 'offline'); assert.equal((await a.alm.cola()).length, 1);
  await a.sync.ejecutar();
  assert.equal((await a.alm.cola()).length, 0);
  assert.equal(s.llamar({ accion: 'sync', token: dir.token, anio: dir.anio }).filas.proveedores.length, 1);
});

test('validación local: centavos enteros, obligatorios y ref inexistente', async () => {
  const { dir, equipo } = mundo();
  const a = equipo(dir);
  await assert.rejects(a.datos.guardar('rubros', null, { nombre: 'X', tipo: 'Ingreso', precio: 12.5 }), /monto inválido/);
  await assert.rejects(a.datos.guardar('proveedores', null, { nombre: '' }), /obligatorio/);
  assert.equal((await a.alm.cola()).length, 0);
  await a.datos.guardar('rubros', null, { nombre: 'Cuota', tipo: 'Ingreso', precio: 1250 });
  assert.equal((await a.datos.lista('rubros'))[0].precio, 1250);
});

test('sesión vencida: se avisa y los cambios locales se conservan', async () => {
  const { dir, equipo } = mundo();
  let aviso = '';
  const a = equipo({ ...dir, token: dir.token + 'x' });
  a.sync.alSesionVencida = (m) => { aviso = m; };
  await a.datos.guardar('proveedores', null, { nombre: 'Pendiente' });
  await a.sync.ejecutar();
  assert.equal(a.sync.estado.fase, 'sesion'); assert.match(aviso, /sesión/i);
  assert.equal((await a.alm.cola()).length, 1);
});

test('módulos anuales: cada año es independiente en el cliente', async () => {
  const { s, dir, equipo } = mundo();
  s.llamar({ accion: 'anios.crear', token: dir.token, anio: dir.anio + 1 });
  const perfil = { ...dir };
  const a = equipo(perfil);
  await a.datos.guardar('periodos', null, { nombre: 'Enero', desde: '2026-01-01', hasta: '2026-01-31' });
  await a.sync.ejecutar();
  assert.equal((await a.datos.lista('periodos')).length, 1);
  perfil.anio = dir.anio + 1;
  assert.equal((await a.datos.lista('periodos')).length, 0);
  await a.sync.ejecutar();
  assert.equal((await a.datos.lista('periodos')).length, 0);
  perfil.anio = dir.anio;
  assert.equal((await a.datos.lista('periodos')).length, 1);
});

test('respaldo JSON: exporta sin secretos y restaura solo lo que falta', async () => {
  const { dir, equipo } = mundo();
  const a = equipo(dir);
  await a.datos.guardar('proveedores', null, { nombre: 'P1' });
  await a.datos.guardar('rubros', null, { nombre: 'Matrícula', tipo: 'Ingreso', precio: 2500 });
  await a.datos.guardar('periodos', null, { nombre: 'Enero', desde: '2026-01-01', hasta: '2026-01-31' });
  await a.sync.ejecutar();
  const resp = await a.datos.exportar(dir);
  const sembradas = resp.total - 3;                              // tipos de permiso y feriados que el servidor siembra solo
  assert.ok(sembradas > 0 && ['tipos_permiso', 'feriados'].every((m) => resp.filas[m].length > 0));
  assert.equal(resp.total, 3 + sembradas); assert.ok(!('usuarios' in resp.filas) && !JSON.stringify(resp).match(/"hash"|"sal"/));

  const nuevo = mundo();                                          // servidor vacío (desastre)
  const b = nuevo.equipo(nuevo.dir);
  const r1 = await b.datos.importar(JSON.parse(JSON.stringify(resp)), nuevo.dir);
  assert.equal(r1.agregadas, 3 + sembradas);
  await b.sync.ejecutar();
  assert.equal((await b.datos.lista('rubros'))[0].precio, 2500);
  const r2 = await b.datos.importar(JSON.parse(JSON.stringify(resp)), nuevo.dir);
  assert.equal(r2.agregadas, 0); assert.equal(r2.existentes, 3 + sembradas);
  await assert.rejects(b.datos.importar({ formato: 'otro' }, nuevo.dir), /no es un respaldo válido/);
  await assert.rejects(b.datos.importar({ ...resp, anio: 1999 }, nuevo.dir), /año/);
  const mala = JSON.parse(JSON.stringify(resp)); mala.filas.rubros[0]._id = 'x'; mala.filas.proveedores[0].nombre = '';
  const otro = mundo();
  const r3 = await otro.equipo(otro.dir).datos.importar(mala, otro.dir);
  assert.deepEqual([r3.agregadas, r3.invalidas], [1 + sembradas, 2], 'las filas inválidas se descartan, el resto se restaura');
});
