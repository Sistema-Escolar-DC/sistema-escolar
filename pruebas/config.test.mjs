// Plantilla de escuela: opciones, validación compartida y reglas del servidor.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { crearServidorSimulado } from './gas-simulado.mjs';
import { uid, puede, fijarPlantilla, formatoDinero, ROLES } from '../fuente/compartido/comun.js';
import { MODULOS } from '../fuente/compartido/esquema.js';
import {
  CONFIG_GRUPOS, CONFIG_CAMPOS, CONFIG_ORDEN, configDefecto, configATextos, configDeTextos, validarConfig, diffConfig, plantillaDe,
  generarPeriodos, generarBloques, rellenarPlantilla, variablesEn, offsetZona, idCarpeta, usosDeFila, filaNueva,
} from '../fuente/compartido/config-escuela.js';

const CLAVE = 'ClaveSegura#1';
const MODS = ['proveedores', 'rubros', 'periodos'];
const ctx = { modulos: MODS, rutas: null, roles: [] };
const valida = (cambios, base = configDefecto()) => validarConfig(base, cambios, ctx);
const msgs = (r) => r.errores.map((e) => e.mensaje).join(' | ');

function preparar() {
  const s = crearServidorSimulado();
  const codigo = s.instalar();
  const dir = s.llamar({ accion: 'setup', codigo, usuario: 'diego', nombre: 'Diego C.', cargo: 'Administrador', clave: CLAVE });
  assert.equal(dir.ok, true, dir.mensaje);
  let token = dir.token;
  const guardar = (config, extra = {}) => s.llamar({ accion: 'config.guardar', token, config, ...extra });
  const usuario = (nombre, rol, clave = CLAVE) => {
    const r = s.llamar({ accion: 'usuarios.guardar', token: dir.token, usuario: nombre, nombre: 'Usuario ' + nombre, rol, clave });
    return r.ok ? s.llamar({ accion: 'login', usuario: nombre, clave }) : r;
  };
  // simula otra fecha (los tokens se firman con la hora, así que se vuelve a entrar)
  const fijarHora = (ms) => { s.ejecutar(`Date.now = function () { return ${ms}; }`); token = s.llamar({ accion: 'login', usuario: 'diego', clave: CLAVE }).token; };
  return { s, dir, guardar, usuario, fijarHora, token: () => token };
}
const bitacora = (s, dir) => s.llamar({ accion: 'bitacora.listar', token: dir.token, tam: 200 }).eventos;

// ---------------------------------------------------------------- esquema y validación
test('esquema: todas las opciones tienen etiqueta, valor por defecto válido y no hay datos de ninguna escuela', () => {
  assert.ok(CONFIG_ORDEN.length >= 120, 'las opciones pedidas están todas');
  assert.equal(new Set(CONFIG_ORDEN).size, CONFIG_ORDEN.length, 'claves sin repetir');
  assert.deepEqual(CONFIG_GRUPOS.map((g) => g.id), ['identidad', 'academico', 'personal', 'dinero', 'inventario', 'seguridad', 'modulos', 'documentos', 'datos']);
  for (const k of CONFIG_ORDEN) assert.ok(CONFIG_CAMPOS[k].et, k);
  const r = valida({});
  assert.deepEqual(r.errores, []);
  const t = configDefecto();
  assert.deepEqual(configDeTextos(configATextos(t)), t, 'ida y vuelta a texto sin pérdidas');
  assert.equal(t.escuela_nombre, 'Centro Escolar'); assert.equal(t.director_nombre, ''); assert.equal(t.escuela_codigo, '');
  assert.equal(t.logo_izq, ''); assert.deepEqual(t.cuotas, []);
  // el repositorio es público: ningún archivo de fuente ni prueba lleva nombres de una escuela real
  for (const dir of ['fuente/compartido', 'fuente/servidor', 'fuente/web/js', 'pruebas', 'docs']) {
    for (const f of readdirSync(new URL('../' + dir + '/', import.meta.url))) {
      if (!/\.(js|gs|mjs|md)$/.test(f)) continue;
      assert.ok(!/Humbert\w+|Romer\w+|CEDHR\w/i.test(readFileSync(new URL(`../${dir}/${f}`, import.meta.url), 'utf8')), `${dir}/${f} sin nombres de escuelas reales`);
    }
  }
});

test('validación: tipos, límites y opciones desconocidas', () => {
  assert.match(msgs(valida({ nada: 1 })), /desconocida/);
  assert.match(msgs(valida({ escuela_nombre: '' })), /obligatorio/);
  assert.match(msgs(valida({ escuela_nombre: 'x'.repeat(151) })), /máximo 150/);
  assert.match(msgs(valida({ escuela_correo: 'no-es-correo' })), /correo inválido/);
  assert.match(msgs(valida({ color_primario: 'rojo' })), /color inválido/);
  assert.match(msgs(valida({ tema: 'Neón' })), /opción no válida/);
  assert.match(msgs(valida({ seg_clave_min: 4 })), /menor que 8/);
  assert.match(msgs(valida({ seg_intentos_max: 2.5 })), /entero/);
  assert.match(msgs(valida({ moneda_codigo: 'usd' })), /mayúsculas/);
  assert.match(msgs(valida({ caja_fondo_chica: 12.5 })), /centavos/);
  assert.match(msgs(valida({ cierre_hora: '25:00' })), /hora inválida/);
  assert.match(msgs(valida({ logo_izq: 'javascript:alert(1)' })), /imagen/);
  assert.match(msgs(valida({ logo_izq: 'data:image/svg+xml;base64,AAAA' })), /imagen/);
  assert.deepEqual(valida({ logo_izq: 'data:image/png;base64,iVBORw0KGgo=' }).errores, []);
  assert.match(msgs(valida({ logo_izq: 'data:image/png;base64,' + 'A'.repeat(41000) })), /demasiado grande/);
  assert.match(msgs(valida({ avisos_destinatarios: ['mal'] })), /correo válido/);
  assert.match(msgs(valida({ modulos_off: ['inventado'] })), /desconocido/);
  assert.deepEqual(valida({ modulos_off: ['rubros'] }).errores, []);
});

test('validación: tablas, referencias y reglas que cruzan opciones', () => {
  const t = configDefecto();
  const fila = (k, extra) => ({ ...filaNueva(CONFIG_CAMPOS[k]), ...extra });
  assert.match(msgs(valida({ niveles: [...t.niveles, { ...t.niveles[0], id: uid() }] })), /ya existe otra fila/);
  assert.match(msgs(valida({ niveles: t.niveles.slice(1) })), /ya no existe/, 'quitar un nivel que usan los grados');
  assert.deepEqual(usosDeFila(t, 'niveles', 'nv2').map((u) => u.tabla), ['grados']);
  assert.match(msgs(valida({ turnos: [{ ...t.turnos[0], entrada: '13:00', salida: '07:00' }] })), /antes de la salida/);
  assert.match(msgs(valida({ cuotas: [fila('cuotas', { nombre: 'Mensualidad', monto: 0 })] })), /menor que 1|mayor que cero/);
  assert.deepEqual(valida({ cuotas: [fila('cuotas', { nombre: 'Mensualidad', monto: 2500, mora: 500 })] }).errores, []);
  assert.match(msgs(valida({ descuentos: [fila('descuentos', { nombre: 'Beca', pct: 0, monto: 0 })] })), /porcentaje o el monto/);
  assert.match(msgs(valida({ descuentos: [fila('descuentos', { nombre: 'Beca', pct: 5000, monto: 100 })] })), /porcentaje o el monto/);
  assert.deepEqual(valida({ descuentos: [fila('descuentos', { nombre: 'Beca', pct: 5000, monto: 0 })] }).errores, []);
  assert.match(msgs(valida({ aprobaciones_egreso: [{ id: 'a1', desde: 0, hasta: 0, aprobador: 'Contador', segundo: '' }, { id: 'a2', desde: 100, hasta: 0, aprobador: 'Director', segundo: '' }] })), /traslapan/);
  assert.match(msgs(valida({ recibo_formato: '{SERIE}-{AAAA}' })), /\{N\}/);
  assert.match(msgs(valida({ recibo_formato: '{X}-{N}' })), /variable desconocida/);
  assert.match(msgs(valida({ plantillas_textos: [{ ...t.plantillas_textos[0], texto: 'Hola {nombre_estudiante}' }] })), /no existe para/);
  assert.match(msgs(valida({ membrete_lineas: '{escuela} {inventada}' })), /variable desconocida/);
  assert.match(msgs(valida({ expediente_campos: t.expediente_campos.slice(1) })), /campos base/);
  assert.match(msgs(valida({ roles_personalizados: [fila('roles_personalizados', { nombre: 'Director', base: 'Consulta' })] })), /ya existe de fábrica/);
  assert.match(msgs(valida({ roles_personalizados: [fila('roles_personalizados', { nombre: 'Secretaría', base: 'Consulta', permisos: { inventado: 'e' } })] })), /desconocido/);
  assert.match(msgs(valida({ periodo_tipo: 'Semestres (2 períodos)' })), /se esperan 2 períodos/);
  assert.match(msgs(valida({ inicio_roles: [{ id: 'x1', rol: 'Fantasma', ruta: 'inicio', widgets: [] }] })), /rol no válido/);
  // un rol propio puede usarse en otras opciones
  const rol = fila('roles_personalizados', { nombre: 'Secretaría', base: 'Contador' });
  assert.deepEqual(valida({ roles_personalizados: [rol], recibo_anula: 'Secretaría' }).errores, []);
  assert.match(msgs(valida({ recibo_anula: 'Secretaría' })), /rol no válido/);
});

test('ayudantes: períodos, bloques, variables, zona y carpeta de Drive', () => {
  assert.deepEqual(generarPeriodos('Trimestres (3 períodos)', 1, 12).map((p) => [p.desde, p.hasta]), [['01-01', '04-30'], ['05-01', '08-31'], ['09-01', '12-31']]);
  assert.deepEqual(generarPeriodos('Semestres (2 períodos)', 2, 11).map((p) => [p.desde, p.hasta]), [['02-01', '06-30'], ['07-01', '11-30']]);
  assert.equal(generarPeriodos('Personalizado', 1, 12).length, 0);
  const b = generarBloques({ id: 'tu1', entrada: '07:00', salida: '12:00' }, 45, 20, 3);
  assert.equal(b[0].inicio, '07:00'); assert.equal(b[3].tipo, 'Recreo'); assert.ok(b.at(-1).fin <= '12:00');
  assert.equal(rellenarPlantilla('Hola {nombre}, {x}', { nombre: 'Ana' }), 'Hola Ana, {x}');
  assert.deepEqual(variablesEn('{a} {b } c'), ['a', 'b']);
  assert.equal(offsetZona('UTC-06:00'), -360); assert.equal(offsetZona('UTC+05:30'), 330);
  assert.equal(idCarpeta('https://drive.google.com/drive/folders/1AbC_def-GHIjkl?usp=sharing'), '1AbC_def-GHIjkl');
  assert.equal(idCarpeta('basura con espacios'), null); assert.equal(idCarpeta(''), '');
  const d = diffConfig(configDefecto(), { ...configDefecto(), escuela_nombre: 'Otra', cuotas: [{}] });
  assert.deepEqual(d.map((x) => x.k), ['escuela_nombre', 'cuotas']);
});

test('formato de dinero y roles propios según la plantilla', () => {
  try {
    assert.equal(formatoDinero(123456), '$1,234.56');
    fijarPlantilla(plantillaDe({ ...configDefecto(), moneda_simbolo: 'Q', moneda_posicion: 'Después del monto', formato_numero: '1.234,50' }));
    assert.equal(formatoDinero(123456), '1.234,56 Q'); assert.equal(formatoDinero(-5), '-0,05 Q');
    fijarPlantilla({ roles: { Secretaría: { b: 'Consulta', m: { proveedores: 'e', rubros: 'n', periodos: 'x' } } }, apagados: { periodos: true } });
    assert.equal(puede(MODULOS.proveedores, 'Secretaría', 'escribir'), true);
    assert.equal(puede(MODULOS.proveedores, 'Secretaría', 'eliminar'), false);
    assert.equal(puede(MODULOS.rubros, 'Secretaría', 'leer'), false, 'sin acceso aunque el rol base lea');
    assert.equal(puede(MODULOS.periodos, 'Secretaría', 'leer'), false, 'módulo apagado');
    assert.equal(puede(MODULOS.periodos, 'Director', 'leer'), false, 'apagado también para el Director');
    assert.equal(puede(MODULOS.rubros, 'Fantasma', 'leer'), false, 'rol que no existe: sin acceso');
    assert.equal(puede(MODULOS.usuarios, 'Secretaría', 'leer'), false);
    assert.equal(puede(MODULOS.rubros, 'Consulta', 'leer'), true);
  } finally { fijarPlantilla(null); }
  assert.equal(formatoDinero(123456), '$1,234.56');
  for (const r of ROLES) assert.equal(puede(MODULOS.proveedores, r, 'leer'), true);
});

// ---------------------------------------------------------------- servidor
test('solo el Director guarda; queda en la bitácora con valor anterior y nuevo; control de revisión', () => {
  const { s, dir, guardar, usuario } = preparar();
  assert.equal(dir.config.escuela_nombre, 'Centro Escolar');
  assert.equal(dir.config.config_asistente, 'pendiente');
  const cont = usuario('cont', 'Contador');
  assert.equal(s.llamar({ accion: 'config.guardar', token: cont.token, config: { escuela_nombre: 'X' } }).codigo, 'PERMISO');
  assert.equal(s.llamar({ accion: 'config.historial', token: cont.token }).codigo, 'PERMISO');
  assert.equal(s.llamar({ accion: 'config.guardar', config: { escuela_nombre: 'X' } }).codigo, 'SESION');

  const r = guardar({ escuela_nombre: 'Colegio Ejemplo', escuela_siglas: 'CE', color_primario: '#aa2200' }, { rev: Number(dir.config.config_rev) });
  assert.equal(r.ok, true, r.mensaje); assert.equal(r.cambios, 3);
  assert.equal(r.config.escuela_nombre, 'Colegio Ejemplo'); assert.equal(r.config.config_rev, '1');
  assert.equal(s.llamar({ accion: 'sesion', token: dir.token }).config.escuela_siglas, 'CE');
  const ev = bitacora(s, dir).find((e) => e.accion === 'config_guardar');
  assert.equal(ev.modulo, 'config'); assert.equal(ev.usuario, 'diego');
  assert.match(ev.detalle, /Nombre de la escuela: Centro Escolar → Colegio Ejemplo/);
  assert.equal(s.llamar({ accion: 'config.historial', token: dir.token }).eventos.length, 1);

  const igual = guardar({ escuela_nombre: 'Colegio Ejemplo' });
  assert.equal(igual.cambios, 0); assert.equal(bitacora(s, dir).filter((e) => e.accion === 'config_guardar').length, 1, 'sin cambios no se registra');
  const viejo = guardar({ escuela_nombre: 'Otro nombre' }, { rev: 0 });
  assert.equal(viejo.codigo, 'CONFLICTO');
  assert.equal(guardar({ escuela_nombre: '' }).ok, false);
  assert.equal(s.llamar({ accion: 'sesion', token: dir.token }).config.escuela_nombre, 'Colegio Ejemplo', 'una solicitud inválida no cambia nada');
  const asist = guardar({ config_asistente: 'completo', escuela_lema: 'Aprender' }, { origen: 'asistente', nota: 'Asistente inicial' });
  assert.equal(asist.ok, true);
  assert.ok(bitacora(s, dir).some((e) => e.accion === 'config_asistente' && /Asistente inicial/.test(e.detalle)));
  assert.equal(guardar({ config_rev: 99 }).cambios, 0, 'la revisión solo la lleva el servidor');
  assert.equal(guardar({ escuela_lema: 'x' }, { origen: 'inventado' }).ok, false);
  // lo guardado se lee con las mismas reglas
  const guardada = configDeTextos(s.llamar({ accion: 'sesion', token: dir.token }).config);
  assert.equal(guardada.color_primario, '#aa2200');
  assert.deepEqual(validarConfig(guardada, {}, ctx).errores, []);
});

test('tablas completas (niveles, cuotas, plantillas) se guardan y se rechazan sus errores', () => {
  const { s, dir, guardar } = preparar();
  const t = configDeTextos(dir.config);
  const cuotas = [{ ...filaNueva(CONFIG_CAMPOS.cuotas), nombre: 'Mensualidad', monto: 2500, periodicidad: 'Mensual', nivel: 'nv2' }];
  const r = guardar({ cuotas });
  assert.equal(r.ok, true, r.mensaje);
  assert.deepEqual(configDeTextos(r.config).cuotas.map((c) => [c.nombre, c.monto, c.nivel]), [['Mensualidad', 2500, 'nv2']]);
  const mal = guardar({ niveles: t.niveles.slice(1) });
  assert.equal(mal.ok, false); assert.match(mal.mensaje, /ya no existe/);
  const sinId = guardar({ materias: [{ nombre: 'Música' }] });
  assert.equal(sinId.ok, true, 'el servidor asigna el identificador que falte');
  assert.match(configDeTextos(sinId.config).materias[0].id, /^[a-z0-9]{10,32}$/);
  const bitac = bitacora(s, dir).filter((e) => e.accion === 'config_guardar').map((e) => e.detalle).join('\n');
  assert.match(bitac, /Cuotas: 0 filas → 1 fila/);
});

test('roles propios: acceso por módulo, no se pueden quitar con usuarios asignados', () => {
  const { s, dir, guardar, usuario } = preparar();
  const rol = { ...filaNueva(CONFIG_CAMPOS.roles_personalizados), nombre: 'Secretaría', base: 'Consulta', permisos: { proveedores: 'e', rubros: 'n' } };
  assert.equal(usuario('sec', 'Secretaría').ok, false, 'el rol aún no existe');
  assert.equal(guardar({ roles_personalizados: [rol] }).ok, true);
  const sec = usuario('sec', 'Secretaría');
  assert.equal(sec.ok, true, sec.mensaje); assert.equal(sec.usuario.rol, 'Secretaría');
  assert.deepEqual(sec.permisos.proveedores, { leer: true, escribir: true, eliminar: false });
  assert.equal(sec.permisos.rubros.leer, false); assert.equal(sec.permisos.periodos.leer, true, 'lo no indicado lo hereda de Consulta');
  const nuevo = { opid: uid(), mod: 'proveedores', id: uid(), campos: { nombre: 'Papelería X', estado: 'Activo' }, base: 0 };
  assert.equal(s.llamar({ accion: 'sync', token: sec.token, anio: sec.anio, cambios: [nuevo] }).resultados[0].estado, 'ok');
  const elim = s.llamar({ accion: 'sync', token: sec.token, anio: sec.anio, cambios: [{ opid: uid(), mod: 'proveedores', id: nuevo.id, eliminar: true, base: 0 }] }).resultados[0];
  assert.equal(elim.estado, 'rechazado'); assert.equal(elim.codigo, 'PERMISO');
  const rub = s.llamar({ accion: 'sync', token: sec.token, anio: sec.anio, cambios: [{ opid: uid(), mod: 'rubros', id: uid(), campos: { nombre: 'X', tipo: 'Ingreso', estado: 'Activo' }, base: 0 }] });
  assert.equal(rub.resultados[0].codigo, 'PERMISO'); assert.ok(!rub.filas.rubros, 'tampoco lee lo que no puede');
  assert.equal(s.llamar({ accion: 'usuarios.listar', token: sec.token }).codigo, 'PERMISO');
  assert.equal(s.llamar({ accion: 'config.guardar', token: sec.token, config: { escuela_lema: 'x' } }).codigo, 'PERMISO');
  const quitar = guardar({ roles_personalizados: [] });
  assert.equal(quitar.ok, false); assert.match(quitar.mensaje, /asignado a 1 usuario/);
  const u = s.llamar({ accion: 'usuarios.listar', token: dir.token }).usuarios.find((x) => x.usuario === 'sec');
  assert.equal(s.llamar({ accion: 'usuarios.guardar', token: dir.token, id: u.id, usuario: 'sec', nombre: 'Sec', rol: 'Consulta' }).ok, true);
  assert.equal(guardar({ roles_personalizados: [] }).ok, true);
});

test('módulos desactivados: nadie los lee ni los escribe; los datos se conservan', () => {
  const { s, dir, guardar } = preparar();
  const prov = { opid: uid(), mod: 'proveedores', id: uid(), campos: { nombre: 'Librería', estado: 'Activo' }, base: 0 };
  assert.equal(s.llamar({ accion: 'sync', token: dir.token, anio: dir.anio, cambios: [prov] }).resultados[0].estado, 'ok');
  assert.equal(guardar({ modulos_off: ['proveedores'] }).ok, true);
  const ses = s.llamar({ accion: 'sesion', token: dir.token });
  assert.equal(ses.permisos.proveedores.leer, false); assert.equal(ses.permisos.rubros.leer, true);
  const r = s.llamar({ accion: 'sync', token: dir.token, anio: dir.anio, cambios: [{ ...prov, id: uid() }] });
  assert.equal(r.resultados[0].estado, 'rechazado'); assert.ok(!r.filas.proveedores);
  assert.equal(guardar({ modulos_off: [] }).ok, true);
  const otra = s.llamar({ accion: 'sync', token: dir.token, anio: dir.anio, cambios: [], desde: {} });
  assert.equal(otra.filas.proveedores.length, 1, 'los datos siguen ahí');
});

test('seguridad configurable: contraseña mínima, intentos, bloqueo y duración de sesión', () => {
  const { s, dir, guardar, usuario } = preparar();
  assert.equal(guardar({ seg_clave_min: 12, seg_intentos_max: 3, seg_bloqueo_min: 5, seg_sesion_dias: 2 }).ok, true);
  const corta = usuario('ana', 'Consulta', 'DiezCaract');
  assert.equal(corta.ok, false); assert.match(corta.mensaje, /al menos 12/);
  assert.equal(usuario('ana', 'Consulta', 'DoceCaracteres').ok, true);
  for (let i = 0; i < 2; i++) s.llamar({ accion: 'login', usuario: 'ana', clave: 'mala' });
  assert.equal(s.llamar({ accion: 'login', usuario: 'ana', clave: 'DoceCaracteres' }).ok, true, 'con 2 fallos aún entra');
  for (let i = 0; i < 3; i++) s.llamar({ accion: 'login', usuario: 'ana', clave: 'mala' });
  const b = s.llamar({ accion: 'login', usuario: 'ana', clave: 'DoceCaracteres' });
  assert.equal(b.codigo, 'BLOQUEO'); assert.match(b.mensaje, /5 minutos/);
  const ttl = Number(s.llamar({ accion: 'login', usuario: 'diego', clave: CLAVE }).token.split('.')[1]) - Date.now();
  assert.ok(Math.abs(ttl - 2 * 86400000) < 60000, 'el token dura 2 días');
});

test('zona horaria y año fiscal configurables', () => {
  const { s, guardar, fijarHora } = preparar();
  const ms = Date.UTC(2027, 1, 10, 15, 30, 0);   // 10 feb 2027, 15:30 UTC
  fijarHora(ms);
  assert.equal(s.ejecutar('ahoraLocal_()'), '2027-02-10 09:30:00', 'UTC-06 por defecto');
  assert.equal(s.ejecutar('anioActual_()'), 2027);
  assert.equal(guardar({ zona_horaria: 'UTC-03:00', fiscal_mes_inicio: 'Julio' }).ok, true);
  assert.equal(s.ejecutar('ahoraLocal_()'), '2027-02-10 12:30:00');
  assert.equal(s.ejecutar('anioActual_()'), 2026, 'el año fiscal que empezó en julio de 2026 sigue vigente en febrero');
  fijarHora(Date.UTC(2026, 6, 2, 12));
  assert.equal(s.ejecutar('anioActual_()'), 2026);
  assert.equal(guardar({ fiscal_mes_inicio: 'Enero' }).ok, true);
  assert.equal(s.ejecutar('anioActual_()'), 2026);
});

test('respaldos: frecuencia, hora, copias, carpeta propia (sin tocar otras carpetas) y avisos por correo', () => {
  const { s, guardar, fijarHora, token } = preparar();
  const nombres = () => s.llamar({ accion: 'respaldo.listar', token: token() }).respaldos;
  // copias a conservar
  assert.equal(guardar({ resp_copias: 3 }).ok, true);
  for (let i = 0; i < 5; i++) { fijarHora(Date.UTC(2027, 0, 5 + i, 12)); s.ejecutar('respaldoDiario()'); }
  assert.equal(nombres().length, 3);
  // frecuencia semanal: solo los lunes (10 y 17 de enero de 2027 son domingo y lunes)
  assert.equal(guardar({ resp_frecuencia: 'Semanal (lunes)' }).ok, true);
  fijarHora(Date.UTC(2027, 0, 10, 12)); s.ejecutar('respaldoDiario()');
  assert.ok(!nombres().includes('20270110_0600'), 'domingo: no respalda');
  fijarHora(Date.UTC(2027, 0, 11, 12)); s.ejecutar('respaldoDiario()');
  assert.ok(nombres().includes('20270111_0600'), 'lunes: respalda');
  // hora del disparador
  assert.equal(guardar({ resp_hora: 4 }).ok, true);
  assert.equal(s.sim.triggers.at(-1).hora, 4); assert.equal(s.sim.triggers.length, 1);
  // carpeta propia: se usa, y las carpetas ajenas dentro de ella no se tocan ni se borran
  const malaCarpeta = guardar({ resp_carpeta: 'carpetaInexistente123' });
  assert.equal(malaCarpeta.ok, false); assert.match(malaCarpeta.mensaje, /No se pudo abrir la carpeta/);
  assert.equal(guardar({ resp_carpeta: 'no es un enlace' }).ok, false);
  const id = s.ejecutar("(function () { var c = DriveApp.createFolder('Mis copias'); c.createFolder('Fotos de la escuela'); c.createFolder('Contratos'); return c.getId(); })()");
  assert.equal(guardar({ resp_carpeta: `https://drive.google.com/drive/folders/${id}?usp=sharing`, resp_copias: 3, resp_frecuencia: 'Diaria' }).ok, true);
  for (let i = 0; i < 4; i++) { fijarHora(Date.UTC(2027, 1, 1 + i, 12)); s.ejecutar('respaldoDiario()'); }
  const enCarpeta = s.ejecutar(`(function () { var it = DriveApp.getFolderById('${id}').getFolders(), n = []; while (it.hasNext()) n.push(it.next().getName()); return n.sort().join(','); })()`);
  assert.equal(enCarpeta, '20270202_0600,20270203_0600,20270204_0600,Contratos,Fotos de la escuela', 'conserva 3 copias y no toca las carpetas ajenas');
  assert.equal(nombres().length, 3);
  // avisos por correo
  assert.equal(s.sim.correos.length, 0, 'apagados por defecto');
  assert.equal(guardar({ avisos_activo: true, avisos_destinatarios: ['director@ejemplo.org'], avisos_eventos: ['Respaldo automático (hecho o fallido)', 'Cambios en la configuración'] }).ok, true);
  assert.equal(s.sim.correos.length, 1, 'avisa del cambio de configuración');
  assert.match(s.sim.correos[0].cuerpo, /Diego C\./); assert.ok(!/director@ejemplo/.test(s.sim.correos[0].cuerpo));
  fijarHora(Date.UTC(2027, 1, 5, 12)); s.ejecutar('respaldoDiario()');
  assert.equal(s.sim.correos.length, 2); assert.equal(s.sim.correos[1].para, 'director@ejemplo.org'); assert.match(s.sim.correos[1].asunto, /Respaldo automático creado/);
  assert.equal(guardar({ avisos_eventos: [] }).ok, true);
  const antes = s.sim.correos.length;
  fijarHora(Date.UTC(2027, 1, 6, 12)); s.ejecutar('respaldoDiario()');
  assert.equal(s.sim.correos.length, antes, 'evento no elegido: no se envía');
});

test('la configuración vieja (5 filas de fase 1) se completa con los valores de fábrica', () => {
  const { s, dir, guardar } = preparar();
  const hoja = s.hoja(s.sim.props.ID_GLOBAL, 'CONFIG');
  hoja.datos.length = 0;
  hoja.datos.push(['escuela_nombre', 'Colegio Viejo'], ['escuela_codigo', '123'], ['director_nombre', 'Ana']);
  const ses = s.llamar({ accion: 'sesion', token: dir.token });
  assert.equal(ses.config.escuela_nombre, 'Colegio Viejo'); assert.equal(ses.config.tema, 'Claro'); assert.equal(ses.config.config_rev, '0');
  assert.equal(guardar({ escuela_lema: 'Hola' }).ok, true);
  const t = configDeTextos(s.llamar({ accion: 'sesion', token: dir.token }).config);
  assert.equal(t.escuela_nombre, 'Colegio Viejo'); assert.equal(t.escuela_lema, 'Hola'); assert.equal(t.niveles.length, 3);
  assert.equal(hoja.datos.filter((f) => f[0]).length, CONFIG_ORDEN.length);
});
