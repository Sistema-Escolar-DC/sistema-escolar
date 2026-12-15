import test from 'node:test';
import assert from 'node:assert/strict';
import { crearServidorSimulado } from './gas-simulado.mjs';
import { uid } from '../fuente/compartido/comun.js';

const CLAVE = 'ClaveSegura#1';
const VISTO_TODO = Number.MAX_SAFE_INTEGER;   // base de un cliente que ya tiene la última versión de la fila

// Instala y crea un Director; devuelve helpers para usar el servidor como lo haría la web.
function preparar() {
  const s = crearServidorSimulado();
  const codigo = s.instalar();
  const dir = s.llamar({ accion: 'setup', codigo, usuario: 'diego', nombre: 'Diego C.', cargo: 'Administrador', clave: CLAVE });
  assert.equal(dir.ok, true, dir.mensaje);
  const entrar = (usuario, clave = CLAVE) => s.llamar({ accion: 'login', usuario, clave });
  const crearUsuario = (usuario, rol) => {
    const r = s.llamar({ accion: 'usuarios.guardar', token: dir.token, usuario, nombre: 'Usuario ' + usuario, rol, clave: CLAVE });
    assert.equal(r.ok, true, r.mensaje);
    return entrar(usuario);
  };
  const sync = (sesion, cambios = [], extra = {}) => s.llamar({ accion: 'sync', token: sesion.token, anio: sesion.anio, cambios, ...extra });
  const nuevo = (mod, campos, extra = {}) => ({ opid: uid(), mod, id: uid(), campos, base: 0, ...extra });
  return { s, dir, entrar, crearUsuario, sync, nuevo, codigo };
}

test('instalación y primer usuario Director', () => {
  const s = crearServidorSimulado();
  assert.equal(s.get().instalado, false);
  const codigo = s.instalar();
  assert.match(codigo, /^[0-9A-F]{4}-[0-9A-F]{4}$/);
  assert.deepEqual([s.get().instalado, s.get().configurado], [true, false]);
  assert.equal(s.sim.triggers.length, 1, 'respaldo diario programado');
  assert.equal(s.llamar({ accion: 'setup', codigo: 'AAAA-AAAA', usuario: 'diego', nombre: 'D', clave: CLAVE }).codigo, 'CREDENCIALES');
  assert.equal(s.llamar({ accion: 'setup', codigo, usuario: 'diego', nombre: 'D', clave: 'corta' }).ok, false);
  const ok = s.llamar({ accion: 'setup', codigo, usuario: 'Diego', nombre: 'Diego C.', clave: CLAVE });
  assert.equal(ok.ok, true); assert.equal(ok.usuario.rol, 'Director');
  assert.equal(s.get().configurado, true);
  assert.equal(s.sim.props.CODIGO_INSTALACION, undefined, 'el código se consume');
  assert.equal(s.llamar({ accion: 'setup', codigo, usuario: 'otro', nombre: 'O', clave: CLAVE }).ok, false);
  // reinstalar no destruye nada
  const libro = s.sim.props.ID_GLOBAL; s.instalar(); assert.equal(s.sim.props.ID_GLOBAL, libro);
});

test('secretos y contraseñas: nada en claro en las hojas ni en las respuestas', () => {
  const { s, dir } = preparar();
  const hoja = s.hoja(s.sim.props.ID_GLOBAL, 'usuarios');
  const volcado = JSON.stringify(hoja.datos);
  assert.ok(!volcado.includes(CLAVE));
  assert.ok(!volcado.includes(s.sim.props.PIMIENTA));
  const lista = s.llamar({ accion: 'usuarios.listar', token: dir.token });
  assert.ok(!JSON.stringify(lista).match(/hash|sal"/));
  assert.ok(!JSON.stringify(dir).includes('hash'));
});

test('login: errores genéricos y bloqueo tras 5 intentos', () => {
  const { s, entrar } = preparar();
  assert.equal(entrar('diego', 'mala').mensaje, 'Usuario o contraseña incorrectos.');
  assert.equal(entrar('noexiste').mensaje, 'Usuario o contraseña incorrectos.');
  for (let i = 0; i < 4; i++) entrar('diego', 'mala');
  assert.equal(entrar('diego').codigo, 'BLOQUEO', 'bloqueado aunque la clave sea correcta');
});

test('tokens: sin token, alterado, y revocación al cambiar rol o clave', () => {
  const { s, dir, crearUsuario, sync } = preparar();
  assert.equal(s.llamar({ accion: 'sync' }).codigo, 'SESION');
  assert.equal(s.llamar({ accion: 'sync', token: dir.token + 'x' }).codigo, 'SESION');
  const partes = dir.token.split('.'); partes[1] = String(Number(partes[1]) + 1e9);
  assert.equal(s.llamar({ accion: 'sync', token: partes.join('.') }).codigo, 'SESION');
  const ana = crearUsuario('ana', 'Tesorero');
  assert.equal(sync(ana).ok, true);
  s.llamar({ accion: 'usuarios.guardar', token: dir.token, id: ana.usuario.id, usuario: 'ana', nombre: 'Ana', rol: 'Consulta', activo: true });
  assert.equal(sync(ana).codigo, 'SESION', 'cambio de rol cierra sesiones abiertas');
  const ana2 = s.llamar({ accion: 'login', usuario: 'ana', clave: CLAVE });
  const c = s.llamar({ accion: 'cuenta.cambiarClave', token: ana2.token, actual: CLAVE, nueva: 'OtraClave#22' });
  assert.equal(c.ok, true);
  assert.equal(sync(ana2).codigo, 'SESION');
  assert.equal(sync(c).ok, true, 'el token nuevo sí sirve');
  assert.equal(s.llamar({ accion: 'login', usuario: 'ana', clave: CLAVE }).ok, false);
});

test('roles: Director administra usuarios; los demás no', () => {
  const { s, dir, crearUsuario } = preparar();
  for (const rol of ['Contador', 'Tesorero', 'Digitador', 'Consulta']) {
    const u = crearUsuario('u_' + rol.toLowerCase(), rol);
    assert.equal(u.usuario.rol, rol);
    assert.equal(s.llamar({ accion: 'usuarios.listar', token: u.token }).codigo, 'PERMISO');
    assert.equal(s.llamar({ accion: 'respaldo.crear', token: u.token }).codigo, 'PERMISO');
  }
  const yo = s.llamar({ accion: 'usuarios.listar', token: dir.token }).usuarios.find((u) => u.usuario === 'diego');
  const r = s.llamar({ accion: 'usuarios.guardar', token: dir.token, id: yo.id, usuario: 'diego', nombre: 'D', rol: 'Consulta', activo: true });
  assert.equal(r.ok, false, 'el Director no puede quitarse su propio rol');
  assert.equal(s.llamar({ accion: 'usuarios.guardar', token: dir.token, usuario: 'diego', nombre: 'Otro', rol: 'Consulta', clave: CLAVE }).ok, false, 'usuario duplicado');
});

test('permisos por módulo en sincronización', () => {
  const { s, crearUsuario, sync, nuevo } = preparar();
  const cons = crearUsuario('lectora', 'Consulta');
  const tes = crearUsuario('tesorero', 'Tesorero');
  const con = crearUsuario('contadora', 'Contador');
  const dig = crearUsuario('digitador', 'Digitador');
  const prov = nuevo('proveedores', { nombre: 'Librería Central' });
  assert.equal(sync(cons, [prov]).resultados[0].estado, 'rechazado');
  assert.equal(sync(cons, [prov]).resultados[0].codigo, 'PERMISO');
  assert.equal(sync(dig, [prov]).resultados[0].estado, 'rechazado');
  assert.equal(sync(tes, [prov]).resultados[0].estado, 'ok');
  const del = { opid: uid(), mod: 'proveedores', id: prov.id, eliminar: true, base: 0 };
  assert.equal(sync(tes, [del]).resultados[0].codigo, 'PERMISO', 'Tesorero no elimina');
  assert.equal(sync(tes, [nuevo('rubros', { nombre: 'X', tipo: 'Ingreso' })]).resultados[0].codigo, 'PERMISO');
  assert.equal(sync(con, [nuevo('rubros', { nombre: 'Matrícula', tipo: 'Ingreso', precio: 2500 })]).resultados[0].estado, 'ok');
  assert.equal(sync(con, [del]).resultados[0].estado, 'ok', 'Contador sí elimina proveedores');
  // la lectora ve los catálogos pero no los usuarios
  const filas = sync(cons).filas;
  assert.equal(filas.rubros.length, 1);
  assert.ok(!('usuarios' in filas) && !('bitacora' in filas));
  s.llamar({ accion: 'bitacora.listar', token: cons.token }).codigo === 'PERMISO' || assert.fail('bitácora solo Director/Contador');
});

test('validación en el servidor: obligatorios, tipos, montos en centavos enteros, campos extra', () => {
  const { sync, nuevo, dir } = preparar();
  const r = (campos, mod = 'rubros') => sync(dir, [nuevo(mod, campos)]).resultados[0];
  assert.equal(r({ nombre: 'Cuota', tipo: 'Ingreso', precio: 1250 }).estado, 'ok');
  assert.equal(r({ nombre: 'Cuota', tipo: 'Ingreso', precio: 12.5 }).estado, 'rechazado');
  assert.equal(r({ nombre: 'Cuota', tipo: 'Ingreso', precio: '12.50' }).estado, 'rechazado');
  assert.equal(r({ nombre: 'Cuota', tipo: 'Ingreso', precio: -5 }).estado, 'rechazado');
  assert.equal(r({ nombre: '', tipo: 'Ingreso' }).estado, 'rechazado');
  assert.equal(r({ nombre: 'A', tipo: 'Raro' }).estado, 'rechazado');
  assert.equal(r({ nombre: 'A', tipo: 'Ingreso', hack: 1 }).estado, 'rechazado');
  assert.equal(r({ nombre: 'P', correo: 'no-es-correo' }, 'proveedores').estado, 'rechazado');
  assert.equal(sync(dir, [{ opid: 'x', mod: 'usuarios', id: uid(), campos: {} }]).resultados[0].estado, 'rechazado', 'usuarios no se toca por sync');
  assert.equal(sync(dir, [{ opid: 'x', mod: 'rubros', id: 'no-valido!', campos: {} }]).resultados[0].estado, 'rechazado');
});

test('conflictos por campo con reloj del servidor', () => {
  const { s, sync, nuevo, dir, crearUsuario } = preparar();
  const ana = crearUsuario('ana', 'Contador');
  const c = nuevo('proveedores', { nombre: 'Ferretería', telefono: '2222-0000', nit: '' });
  sync(dir, [c]);
  const base = sync(ana).filas.proveedores[0]._upd_srv;             // ambos parten de la misma versión
  const edit = (campos, b = base) => ({ opid: uid(), mod: 'proveedores', id: c.id, campos, base: b });
  assert.equal(sync(dir, [edit({ telefono: '7777-1111' })]).resultados[0].estado, 'ok');
  const r = sync(ana, [edit({ telefono: '6666-2222', nit: '0614-1' })]).resultados[0];
  assert.equal(r.estado, 'conflicto'); assert.deepEqual(r.conflictos, ['telefono']); assert.deepEqual(r.aplicados, ['nit']);
  const fila = sync(ana, [], { desde: { g: base } }).filas.proveedores[0];
  assert.equal(fila.telefono, '7777-1111', 'gana el servidor en el campo en conflicto');
  assert.equal(fila.nit, '0614-1', 'el otro campo sí se aplicó');
  assert.equal(sync(ana, [edit({ nombre: 'Ferretería El Sol' })]).resultados[0].estado, 'ok', 'campos distintos no chocan');
  const b = s.llamar({ accion: 'bitacora.listar', token: dir.token }).eventos.filter((e) => e.accion === 'conflicto');
  assert.equal(b.length, 1);
  assert.match(b[0].detalle, /7777-1111/);
});

test('eliminación lógica, idempotencia y reintentos', () => {
  const { sync, nuevo, dir } = preparar();
  const c = nuevo('proveedores', { nombre: 'Papelería' });
  assert.equal(sync(dir, [c]).resultados[0].estado, 'ok');
  assert.equal(sync(dir, [c]).resultados[0].estado, 'ok', 'reintento por respuesta perdida');
  assert.equal(sync(dir).filas.proveedores.length, 1, 'no se duplicó');
  const del = { opid: uid(), mod: 'proveedores', id: c.id, eliminar: true, base: 0 };
  assert.equal(sync(dir, [del]).resultados[0].estado, 'ok');
  assert.equal(sync(dir, [del]).resultados[0].estado, 'ok');
  const f = sync(dir).filas.proveedores[0];
  assert.equal(f._del, 1, 'se conserva la fila marcada como borrada');
  const edit = sync(dir, [{ opid: uid(), mod: 'proveedores', id: c.id, campos: { nombre: 'Zombi' }, base: 0 }]).resultados[0];
  assert.equal(edit.estado, 'rechazado');
});

test('sincronización incremental, relojes del servidor y paginación', () => {
  const { sync, nuevo, dir } = preparar();
  const ids = [];
  for (let b = 0; b < 5; b++) {          // cada sincronización comparte una marca de tiempo: 5 lotes de 5
    const lote = [];
    for (let i = 0; i < 5; i++) { const c = nuevo('proveedores', { nombre: 'Prov ' + b + i }); ids.push(c.id); lote.push(c); }
    sync(dir, lote);
  }
  let desde = 0, total = 0, vueltas = 0, r;
  do {
    r = sync(dir, [], { desde: { g: desde }, limite: 10 });
    total += (r.filas.proveedores || []).length; desde = r.reloj.g; vueltas++;
  } while (r.hayMas && vueltas < 10);
  assert.equal(total, 25); assert.equal(vueltas, 3);   // 10 + 10 + 5
  const vacio = sync(dir, [], { desde: { g: desde } });
  assert.deepEqual(vacio.filas, {}, 'sin cambios no baja nada');
  assert.equal(vacio.reloj.g, desde);
  sync(dir, [{ opid: uid(), mod: 'proveedores', id: ids[3], campos: { telefono: '1234' }, base: VISTO_TODO }]);
  const inc = sync(dir, [], { desde: { g: desde } });
  assert.equal(inc.filas.proveedores.length, 1); assert.equal(inc.filas.proveedores[0]._id, ids[3]);
  assert.ok(inc.reloj.g > desde);
  assert.ok(!('_cv' in inc.filas.proveedores[0]) && !('_fila' in inc.filas.proveedores[0]));
});

test('el reloj del servidor es creciente aunque el reloj de la máquina retroceda', () => {
  const { s, sync, nuevo, dir } = preparar();
  sync(dir, [nuevo('proveedores', { nombre: 'A' })]);
  const mx = Number(s.sim.props['rev:max']);
  s.sim.props['rev:max'] = String(mx + 10 * 60000);               // simula que el servidor "vio" el futuro
  sync(dir, [nuevo('proveedores', { nombre: 'B' })]);
  assert.ok(Number(s.sim.props['rev:max']) > mx + 10 * 60000);
});

test('archivos anuales: módulo anual, año inexistente y creación de año', () => {
  const { s, sync, nuevo, dir } = preparar();
  const anio = dir.anio;
  assert.deepEqual(dir.anios, [anio]);
  const p = nuevo('periodos', { nombre: 'Enero', desde: '2026-01-01', hasta: '2026-01-31' }, { anio });
  assert.equal(sync(dir, [p]).resultados[0].estado, 'ok');
  assert.equal(sync(dir, [nuevo('periodos', { nombre: 'X', desde: '2026-02-30', hasta: '2026-03-01' }, { anio })]).resultados[0].estado, 'rechazado');
  assert.equal(sync(dir, [nuevo('periodos', { nombre: 'Y', desde: '2030-01-01', hasta: '2030-01-31' }, { anio: 2030 })]).resultados[0].estado, 'rechazado');
  const r = sync(dir, [], { desde: { g: 0, a: 0 } });
  assert.equal(r.filas.periodos.length, 1); assert.ok(r.reloj.a > 0);
  assert.equal(s.llamar({ accion: 'anios.crear', token: dir.token, anio: anio + 1 }).anios.length, 2);
  assert.equal(s.llamar({ accion: 'anios.crear', token: dir.token, anio: anio + 1 }).ok, false);
  const otro = sync(dir, [], { anio: anio + 1, desde: { g: 0, a: 0 } });
  assert.equal(otro.filas.periodos, undefined, 'cada año tiene su propio archivo');
  assert.equal(sync({ ...dir, anio: anio + 1 }, [nuevo('periodos', { nombre: 'Enero', desde: '2027-01-01', hasta: '2027-01-31' }, { anio: anio + 1 })]).resultados[0].estado, 'ok');
});

test('relaciones por id: la referencia debe existir y no estar borrada', () => {
  const { s, sync, nuevo, dir } = preparar();
  s.ejecutar(`MODULOS.compras_prueba = { clave:'compras_prueba', titulo:'Compras', ambito:'g', permisos:{leer:'*',escribir:['Director'],eliminar:['Director']},
    campos:[{k:'proveedor_id',et:'Proveedor',t:'ref',ref:'proveedores',req:true},{k:'total',et:'Total',t:'dinero',req:true}] }`);
  const prov = nuevo('proveedores', { nombre: 'Distribuidora' });
  sync(dir, [prov]);
  assert.equal(sync(dir, [nuevo('compras_prueba', { proveedor_id: uid(), total: 100 })]).resultados[0].estado, 'rechazado');
  assert.equal(sync(dir, [nuevo('compras_prueba', { proveedor_id: prov.id, total: 100 })]).resultados[0].estado, 'ok');
  sync(dir, [{ opid: uid(), mod: 'proveedores', id: prov.id, eliminar: true, base: 0 }]);
  assert.equal(sync(dir, [nuevo('compras_prueba', { proveedor_id: prov.id, total: 100 })]).resultados[0].estado, 'rechazado');
});

test('hojas: columnas de sistema, texto sin conversión y migración de columnas nuevas', () => {
  const { s, sync, nuevo, dir } = preparar();
  sync(dir, [nuevo('proveedores', { nombre: '=SUMA(1)', telefono: '0012-3456' })]);
  const h = s.hoja(s.sim.props.ID_GLOBAL, 'proveedores');
  assert.deepEqual(h.datos[0].slice(0, 6), ['_id', '_creado', '_upd_srv', '_por', '_del', '_cv']);
  const fila = h.datos[1];
  assert.equal(fila[h.datos[0].indexOf('nombre')], '=SUMA(1)');
  assert.equal(h.formatos[h.datos[0].indexOf('nombre') + 1], '@', 'formato texto: Sheets no lo toma como fórmula');
  assert.equal(typeof fila[2], 'number'); assert.equal(fila[4], 0);
  // el esquema crece: la columna nueva se agrega sola al final
  s.ejecutar(`MODULOS.proveedores.campos.push({k:'sitio',et:'Sitio',t:'texto'})`);
  sync(dir, [{ opid: uid(), mod: 'proveedores', id: fila[0], campos: { sitio: 'ejemplo.sv' }, base: 0 }]);
  assert.equal(h.datos[0].at(-1), 'sitio'); assert.equal(h.datos[1].at(-1), 'ejemplo.sv');
});

test('bitácora: registra quién, qué y cuándo; solo Director y Contador la leen', () => {
  const { s, sync, nuevo, dir, crearUsuario } = preparar();
  const ana = crearUsuario('ana', 'Contador');
  const p = nuevo('proveedores', { nombre: 'Agua Pura' });
  sync(ana, [p]);
  sync(ana, [{ opid: uid(), mod: 'proveedores', id: p.id, campos: { nombre: 'Agua Pura S.A.' }, base: VISTO_TODO }]);
  sync(crearUsuario('lec', 'Consulta'), [nuevo('proveedores', { nombre: 'Intruso' })]);
  s.llamar({ accion: 'login', usuario: 'ana', clave: 'mala' });
  const ev = s.llamar({ accion: 'bitacora.listar', token: ana.token }).eventos;
  const acciones = ev.map((e) => e.accion);
  for (const a of ['setup', 'usuario_crear', 'login', 'crear', 'editar', 'permiso_denegado', 'login_fallido']) assert.ok(acciones.includes(a), 'falta ' + a);
  const ed = ev.find((e) => e.accion === 'editar');
  assert.equal(ed.usuario, 'ana'); assert.equal(ed.rol, 'Contador'); assert.equal(ed.modulo, 'proveedores'); assert.equal(ed.registro, p.id);
  assert.deepEqual(JSON.parse(ed.detalle), { nombre: ['Agua Pura', 'Agua Pura S.A.'] });
  assert.match(ev[0].fecha, /^\d{4}-\d\d-\d\d \d\d:\d\d:\d\d$/);
  assert.ok(!JSON.stringify(ev).includes(CLAVE), 'la bitácora no guarda contraseñas');
  assert.equal(s.llamar({ accion: 'bitacora.listar', token: crearUsuario('tes', 'Tesorero').token }).codigo, 'PERMISO');
  const pag = s.llamar({ accion: 'bitacora.listar', token: dir.token, tam: 3 });
  assert.equal(pag.eventos.length, 3); assert.equal(pag.hayMas, true);
  assert.notDeepEqual(s.llamar({ accion: 'bitacora.listar', token: dir.token, tam: 3, pagina: 1 }).eventos, pag.eventos);
});

test('respaldo en Drive: copia todos los archivos y conserva solo los últimos 30', () => {
  const { s, dir } = preparar();
  const r = s.llamar({ accion: 'respaldo.crear', token: dir.token });
  assert.equal(r.ok, true); assert.equal(r.respaldos.length, 1);
  const copias = [...s.sim.libros.values()].filter((l) => l.id.startsWith('copia'));
  assert.equal(copias.length, 2, 'configuración + año actual');
  assert.match(copias[0].nombre, /^ESCUELA - CONFIGURACION \(\d{8}_\d{4}\)$/);
  // 35 respaldos más (nombres distintos)
  const carpeta = [...s.sim.carpetas.values()].find((c) => c.nombre === 'Respaldos');
  for (let i = 0; i < 35; i++) carpeta.createFolder('20200101_' + String(i).padStart(4, '0'));
  s.llamar({ accion: 'respaldo.crear', token: dir.token });
  const lista = s.llamar({ accion: 'respaldo.listar', token: dir.token }).respaldos;
  assert.equal(lista.length, 30);
  assert.ok(!lista.includes('20200101_0000'), 'los más viejos se descartan');
  s.ejecutar('respaldoDiario()');
  assert.ok(s.llamar({ accion: 'bitacora.listar', token: dir.token }).eventos.some((e) => e.accion === 'respaldo_automatico'));
});

test('configuración de la escuela y perfil de sesión', () => {
  const { s, dir, crearUsuario } = preparar();
  assert.equal(dir.config.escuela_nombre, 'Centro Escolar');
  assert.equal(s.llamar({ accion: 'config.guardar', token: crearUsuario('xavier', 'Contador').token, config: {} }).codigo, 'PERMISO');
  const mala = s.llamar({ accion: 'config.guardar', token: dir.token, config: { escuela_nombre: 'Colegio Ejemplo', hack: 'x' } });
  assert.equal(mala.ok, false, 'las opciones desconocidas se rechazan'); assert.match(mala.mensaje, /desconocida/);
  const r = s.llamar({ accion: 'config.guardar', token: dir.token, config: { escuela_nombre: 'Colegio Ejemplo' } });
  assert.equal(r.config.escuela_nombre, 'Colegio Ejemplo'); assert.ok(!('hack' in r.config));
  const ses = s.llamar({ accion: 'sesion', token: dir.token });
  assert.equal(ses.config.escuela_nombre, 'Colegio Ejemplo');
  assert.equal(ses.permisos.rubros.eliminar, true); assert.ok(!('usuarios' in ses.permisos));
});

test('entradas inválidas no filtran detalles internos', () => {
  const { s } = preparar();
  assert.equal(s.llamar({ accion: 'no_existe' }).ok, false);
  const out = s.ejecutar('doPost')({ postData: { contents: '{no es json' } });
  const r = JSON.parse(out.contenido);
  assert.equal(r.ok, false); assert.equal(r.codigo, 'ERROR'); assert.ok(!/SyntaxError|at /.test(r.mensaje));
});

test('recuperación: el dueño del script restablece una contraseña olvidada', () => {
  const { s, dir, entrar } = preparar();
  s.sim.props.RESET_USUARIO = 'diego'; s.sim.props.RESET_CLAVE = 'NuevaClave#99';
  s.ejecutar('restablecerClave()');
  assert.equal(s.sim.props.RESET_CLAVE, undefined, 'la clave temporal se borra');
  assert.equal(entrar('diego').ok, false);
  assert.equal(entrar('diego', 'NuevaClave#99').ok, true);
  assert.equal(s.llamar({ accion: 'sync', token: dir.token }).codigo, 'SESION', 'las sesiones viejas se cierran');
  const nuevo = entrar('diego', 'NuevaClave#99');
  assert.ok(s.llamar({ accion: 'bitacora.listar', token: nuevo.token }).eventos.some((e) => e.accion === 'clave_restablecida'));
});

// ---------- recuperación de contraseña por correo ----------
function conCorreo(usuario = 'ana', correo = 'ana@escuela.test') {
  const t = preparar();
  const r = t.s.llamar({ accion: 'usuarios.guardar', token: t.dir.token, usuario, nombre: 'Ana López', rol: 'Tesorero', clave: CLAVE, correo });
  assert.equal(r.ok, true, r.mensaje);
  const codigoDe = () => /\n\s+(\d{8})\n/.exec(t.s.sim.correos.at(-1).body)[1];
  return { ...t, codigoDe, pedir: (u = usuario) => t.s.llamar({ accion: 'clave.recuperar', usuario: u }) };
}
const acciones = (s) => {
  const h = s.hoja(s.sim.props.ID_GLOBAL, 'bitacora');
  return h.datos.slice(1).map((f) => f[h.datos[0].indexOf('accion')]);
};

test('recuperar: envía un código de 8 dígitos, guarda solo su hash y cambia la contraseña una sola vez', () => {
  const { s, entrar, pedir, codigoDe } = conCorreo();
  const antes = s.sim.correos.length;
  const r = pedir();
  assert.equal(r.ok, true);
  assert.equal(s.sim.correos.length, antes + 1);
  const mail = s.sim.correos.at(-1);
  assert.equal(mail.to, 'ana@escuela.test');
  const codigo = codigoDe();
  assert.match(codigo, /^\d{8}$/);
  assert.ok(![...s.sim.cache.values()].some((v) => v.includes(codigo)), 'el código no se guarda en claro');
  assert.ok(!JSON.stringify(s.hoja(s.sim.props.ID_GLOBAL, 'usuarios').datos).includes(codigo));
  // código equivocado
  const mal = s.llamar({ accion: 'clave.restablecer', usuario: 'ana', codigo: '00000000', nueva: 'NuevaClave#9' });
  assert.equal(mal.ok, false); assert.equal(mal.codigo, 'CODIGO');
  // política de contraseña
  assert.equal(s.llamar({ accion: 'clave.restablecer', usuario: 'ana', codigo, nueva: 'corta' }).codigo, 'DATOS');
  const sesionVieja = entrar('ana');
  const ok = s.llamar({ accion: 'clave.restablecer', usuario: 'ana', codigo, nueva: 'NuevaClave#9' });
  assert.equal(ok.ok, true); assert.equal(ok.restablecida, true); assert.ok(!('token' in ok));
  assert.equal(entrar('ana', 'NuevaClave#9').ok, true);
  assert.equal(entrar('ana', CLAVE).ok, false, 'la contraseña vieja ya no sirve');
  assert.equal(s.llamar({ accion: 'sesion', token: sesionVieja.token }).codigo, 'SESION', 'cierra las sesiones abiertas');
  // un solo uso
  assert.equal(s.llamar({ accion: 'clave.restablecer', usuario: 'ana', codigo, nueva: 'OtraClave#77' }).codigo, 'CODIGO');
  assert.equal(s.sim.correos.at(-1).subject, 'Su contraseña fue cambiada', 'avisa el cambio por correo');
  const a = acciones(s);
  for (const x of ['clave_recuperar_enviado', 'clave_recuperar_fallido', 'clave_recuperada']) assert.ok(a.includes(x), 'falta ' + x);
});

test('recuperar: no revela si el usuario existe y no envía correo a quien no corresponde', () => {
  const { s, pedir, crearUsuario } = conCorreo();
  crearUsuario('sincorreo', 'Consulta');
  const antes = s.sim.correos.length;
  const real = pedir('ana'), falso = pedir('fantasma'), sin = pedir('sincorreo');
  assert.deepEqual(falso, real);
  assert.deepEqual(sin, real);
  assert.equal(s.sim.correos.length, antes + 1, 'solo el usuario con correo recibe el código');
  const m1 = s.llamar({ accion: 'clave.restablecer', usuario: 'fantasma', codigo: '12345678', nueva: 'NuevaClave#9' });
  const m2 = s.llamar({ accion: 'clave.restablecer', usuario: 'ana', codigo: '12345678', nueva: 'NuevaClave#9' });
  assert.equal(m1.mensaje, m2.mensaje, 'mismo mensaje exista o no el usuario');
  assert.equal(s.llamar({ accion: 'clave.recuperar', usuario: '' }).codigo, 'DATOS');
});

test('recuperar: acepta el correo si identifica a una sola persona', () => {
  const { s, pedir, codigoDe } = conCorreo();
  pedir('ANA@escuela.test');
  assert.equal(s.llamar({ accion: 'clave.restablecer', usuario: 'ana@escuela.test', codigo: codigoDe(), nueva: 'NuevaClave#9' }).ok, true);
});

test('recuperar: límites de pedidos y de intentos, y vencimiento', () => {
  const { s, pedir, codigoDe } = conCorreo();
  pedir();
  const n = s.sim.correos.length;
  pedir();   // dentro del minuto de espera
  assert.equal(s.sim.correos.length, n, 'el mismo usuario no puede pedir otro código al instante');
  // intentos: tras 5 fallos el código muere aunque después se acierte
  const codigo = codigoDe();
  for (let i = 0; i < 5; i++) assert.equal(s.llamar({ accion: 'clave.restablecer', usuario: 'ana', codigo: '11111111', nueva: 'NuevaClave#9' }).codigo, 'CODIGO');
  assert.equal(s.llamar({ accion: 'clave.restablecer', usuario: 'ana', codigo, nueva: 'NuevaClave#9' }).codigo, 'CODIGO', 'código agotado');
  // por hora: máximo 3 por usuario (se salta la espera de 1 minuto limpiando su marca)
  const pedirSinEspera = () => { s.sim.cache.delete('recesp:ana'); s.llamar({ accion: 'clave.recuperar', usuario: 'ana' }); };
  const antes = s.sim.correos.length;
  for (let i = 0; i < 6; i++) pedirSinEspera();
  assert.equal(s.sim.correos.length - antes, 2, 'tope de 3 pedidos por hora (ya había 1)');
  // vencimiento
  const t = conCorreo('luis', 'luis@escuela.test');
  t.pedir();
  const codigoLuis = t.codigoDe();
  t.s.ejecutar('Date.now = (function (f) { return function () { return f() + 16 * 60000; }; })(Date.now)');   // el reloj del servidor avanza 16 minutos
  assert.equal(t.s.llamar({ accion: 'clave.restablecer', usuario: 'luis', codigo: codigoLuis, nueva: 'NuevaClave#9' }).codigo, 'CODIGO');
});

test('recuperar: no gasta la reserva de cuota de correos de la escuela', () => {
  const { s, pedir } = conCorreo();
  s.sim.cuota = 20;
  const antes = s.sim.correos.length;
  pedir();
  assert.equal(s.sim.correos.length, antes, 'no usa la reserva de cuota');
});

test('recuperar: levanta el bloqueo por intentos fallidos', () => {
  const { s, entrar, pedir, codigoDe } = conCorreo();
  for (let i = 0; i < 5; i++) entrar('ana', 'mala');
  assert.equal(entrar('ana').codigo, 'BLOQUEO');
  pedir();
  assert.equal(s.llamar({ accion: 'clave.restablecer', usuario: 'ana', codigo: codigoDe(), nueva: 'NuevaClave#9' }).ok, true);
  assert.equal(entrar('ana', 'NuevaClave#9').ok, true);
});

test('Director: guarda el correo, envía código, desbloquea y puede fijar contraseña', () => {
  const { s, dir, entrar, crearUsuario, codigoDe } = conCorreo();
  const ana = entrar('ana');
  const lista = s.llamar({ accion: 'usuarios.listar', token: dir.token }).usuarios;
  const idAna = lista.find((u) => u.usuario === 'ana').id;
  assert.equal(lista.find((u) => u.usuario === 'ana').correo, 'ana@escuela.test');
  assert.equal(s.llamar({ accion: 'usuarios.guardar', token: dir.token, id: idAna, usuario: 'ana', nombre: 'Ana', rol: 'Tesorero', activo: true, correo: 'no-es-correo' }).ok, false);
  // otros roles no pueden
  assert.equal(s.llamar({ accion: 'usuarios.restablecerClave', token: ana.token, id: idAna }).codigo, 'PERMISO');
  for (let i = 0; i < 5; i++) entrar('ana', 'mala');
  assert.equal(entrar('ana').codigo, 'BLOQUEO');
  const r = s.llamar({ accion: 'usuarios.restablecerClave', token: dir.token, id: idAna });
  assert.equal(r.ok, true); assert.equal(r.enviado, true); assert.equal(r.para, 'a***@escuela.test');
  assert.equal(entrar('ana').ok, true, 'ya no está bloqueada');
  assert.equal(s.llamar({ accion: 'clave.restablecer', usuario: 'ana', codigo: codigoDe(), nueva: 'NuevaClave#9' }).ok, true);
  // sin correo: solo desbloquea
  const sin = crearUsuario('beto', 'Consulta');
  const r2 = s.llamar({ accion: 'usuarios.restablecerClave', token: dir.token, id: sin.usuario.id });
  assert.equal(r2.ok, true); assert.equal(r2.enviado, false);
  // contraseña nueva escrita por el Director también levanta el bloqueo
  for (let i = 0; i < 5; i++) entrar('beto', 'mala');
  assert.equal(entrar('beto').codigo, 'BLOQUEO');
  s.llamar({ accion: 'usuarios.guardar', token: dir.token, id: sin.usuario.id, usuario: 'beto', nombre: 'Beto', rol: 'Consulta', activo: true, clave: 'Otra#Clave88' });
  assert.equal(entrar('beto', 'Otra#Clave88').ok, true);
  assert.ok(acciones(s).includes('usuario_desbloquear'));
  assert.ok(!JSON.stringify(s.hoja(s.sim.props.ID_GLOBAL, 'bitacora').datos).includes('ana@escuela.test'), 'la bitácora solo guarda el correo enmascarado');
});

test('editor de Apps Script: restablecerClave levanta el bloqueo y puede fijar el correo', () => {
  const { s, entrar } = preparar();
  for (let i = 0; i < 5; i++) entrar('diego', 'mala');
  assert.equal(entrar('diego').codigo, 'BLOQUEO');
  Object.assign(s.sim.props, { RESET_USUARIO: 'diego', RESET_CLAVE: 'Reinicio#2026', RESET_CORREO: 'Diego@Escuela.test' });
  s.ejecutar('restablecerClave()');
  assert.equal(entrar('diego', 'Reinicio#2026').ok, true);
  assert.equal(s.sim.props.RESET_CORREO, undefined);
  s.llamar({ accion: 'clave.recuperar', usuario: 'diego' });
  assert.equal(s.sim.correos.at(-1).to, 'diego@escuela.test');
});

test('setup: el correo del Director es opcional pero debe ser válido', () => {
  const s = crearServidorSimulado();
  const codigo = s.instalar();
  assert.equal(s.llamar({ accion: 'setup', codigo, usuario: 'diego', nombre: 'D', clave: CLAVE, correo: 'mal' }).ok, false);
  assert.equal(s.llamar({ accion: 'setup', codigo, usuario: 'diego', nombre: 'D', clave: CLAVE, correo: 'd@escuela.test' }).ok, true);
});
