// Agenda, calculadora, informes y exportación (Excel y PDF propios). Datos ficticios.
import test from 'node:test';
import assert from 'node:assert/strict';
import zlib from 'node:zlib';
import { crearServidorSimulado } from './gas-simulado.mjs';
import { uid } from '../fuente/compartido/comun.js';
import { reglasEvento, reglasEntregaEstado, avanceEntrega, itemsDelMes, proximos, crearIcs, avisoVigente } from '../fuente/compartido/reglas-agenda.js';
import { configPersonal, TIPOS_PERMISO_BASE } from '../fuente/compartido/reglas-personal.js';
import { evaluar, aniosMesesDias } from '../sitio/js/calculadora.js';
import { crc32, crearZip, xlsxInforme, pdfInforme, htmlInforme, anchoTexto } from '../sitio/js/exportar.js';
import { INFORMES, construirInforme } from '../sitio/js/informes.js';
import { barras, barrasH } from '../sitio/js/graficos.js';

const CLAVE = 'ClaveSegura#1';
const CFG = configPersonal({});

test('calculadora: operaciones, porcentajes, funciones y errores claros', () => {
  assert.equal(evaluar('2 + 3 * 4'), 14);
  assert.equal(evaluar('(2 + 3) * 4'), 20);
  assert.equal(evaluar('2 ^ 3 ^ 2'), 512);
  assert.equal(evaluar('-2 ^ 2'), -4);
  assert.equal(evaluar('7 % 3'), 1);
  assert.equal(evaluar('50%'), 0.5);
  assert.equal(evaluar('200 * 15%'), 30);
  assert.equal(evaluar('1,5 + 1.5'), 3);
  assert.equal(evaluar('raiz(16) + max(1, 5, 3)'), 9);
  assert.equal(evaluar('redondear(2,456; 2)'.replace(';', ',')), 2.46);
  assert.equal(evaluar('(85 + 92 + 78) / 3'), 85);
  assert.equal(evaluar('3 x 4'), 12);
  assert.throws(() => evaluar('1 / 0'), /cero/);
  assert.throws(() => evaluar('2 +'), /incompleta/);
  assert.throws(() => evaluar('(1 + 2'), /Falta/);
  assert.throws(() => evaluar('process.exit()'), /Carácter|conozco/);
  assert.throws(() => evaluar('alert(1)'), /conozco/);
  assert.deepEqual(aniosMesesDias('2020-03-15', '2026-03-14'), { anios: 5, meses: 11, dias: 27 });
});

test('agenda: eventos, entregas, avisos y calendario', () => {
  assert.deepEqual(reglasEvento({ fila: { fecha: '2026-03-10', hasta: '2026-03-09' }, anio: 2026 }).errores.length, 1);
  assert.equal(reglasEvento({ fila: { fecha: '2026-03-10', inicio: '10:00', fin: '09:00' }, anio: 2026 }).errores.length, 1);
  assert.equal(reglasEvento({ fila: { fecha: '2025-03-10' }, anio: 2026 }).errores.length, 1);
  assert.equal(reglasEvento({ fila: { fecha: '2026-03-10', hasta: '2026-03-12', inicio: '08:00', fin: '09:00' }, anio: 2026 }).errores.length, 0);
  const entrega = { _id: 'e1', nombre: 'Planificación', fecha_limite: '2026-03-10', destino: 'Todos', estado: 'Abierta' };
  const docentes = [{ _id: 'd1', nombre: 'Ana', estado: 'Activo' }, { _id: 'd2', nombre: 'Beto', estado: 'Activo' }];
  const plazas = [{ docente: 'd1', turno: 'Matutino', estado: 'Activa' }, { docente: 'd2', turno: 'Vespertino', estado: 'Activa' }];
  assert.equal(reglasEntregaEstado({ fila: { docente: 'd1', estado: 'Entregado', fecha_entrega: '2026-03-11' }, entrega, docentes }).derivados.estado, 'Tarde');
  assert.equal(reglasEntregaEstado({ fila: { docente: 'd1', estado: 'Tarde', fecha_entrega: '2026-03-09' }, entrega, docentes }).derivados.estado, 'Entregado');
  assert.equal(reglasEntregaEstado({ fila: { docente: 'd1', estado: 'Entregado' }, entrega, docentes }).errores.length, 1, 'entregó pero sin fecha');
  const estados = [{ entrega: 'e1', docente: 'd1', estado: 'Entregado' }];
  const av = avanceEntrega({ entrega, estados, docentes, plazas, hoy: '2026-03-12' });
  assert.deepEqual([av.total, av.entregadas, av.pendientes.length, av.vencida], [2, 1, 1, true]);
  assert.equal(avanceEntrega({ entrega: { ...entrega, destino: 'Matutino' }, estados, docentes, plazas, hoy: '2026-03-01' }).total, 1);
  assert.equal(avisoVigente({ fecha_inicio: '2026-03-01', fecha_fin: '2026-03-05' }, '2026-03-06'), false);
  const items = itemsDelMes({ anio: 2026, mes: 3, feriados: [{ fecha: '2026-03-05', descripcion: 'Feriado de prueba' }], eventos: [{ _id: 'v', titulo: 'Reunión', fecha: '2026-03-02', hasta: '2026-03-04', tipo: 'Reunión' }], entregas: [entrega], permisos: [], docentes, expedientes: [{ docente: 'd1', nacimiento: '1990-03-10' }], avisos: [], estados, plazas, hoy: '2026-03-01' });
  assert.equal(items['2026-03-03'].length, 1, 'el evento cubre varios días');
  assert.ok(items['2026-03-10'].some((x) => x.tipo === 'entrega') && items['2026-03-10'].some((x) => x.tipo === 'cumple'));
  const prox = proximos({ hoy: '2026-03-01', dias: 14, feriados: [{ fecha: '2026-03-05', descripcion: 'F' }], eventos: [], entregas: [entrega], estados, docentes, plazas, expedientes: [] });
  assert.deepEqual(prox.map((x) => x.tipo), ['feriado', 'entrega']);
  const ics = crearIcs({ eventos: [{ _id: 'v1', titulo: 'Reunión, general', fecha: '2026-03-02', inicio: '08:00', fin: '09:00' }, { _id: 'v2', titulo: 'Día', fecha: '2026-03-03' }], feriados: [], entregas: [] });
  assert.match(ics, /^BEGIN:VCALENDAR\r\n/); assert.match(ics, /SUMMARY:Reunión\\, general/); assert.match(ics, /DTSTART:20260302T080000/); assert.match(ics, /DTEND;VALUE=DATE:20260304/);
});

// ---------------------------------------------------------------- exportación
function leerZip(bytes) {   // lector mínimo para comprobar lo que escribe crearZip
  const dv = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength), out = {};
  let fin = bytes.length - 22; while (dv.getUint32(fin, true) !== 0x06054b50) fin--;
  const n = dv.getUint16(fin + 10, true); let p = dv.getUint32(fin + 16, true);
  for (let i = 0; i < n; i++) {
    assert.equal(dv.getUint32(p, true), 0x02014b50);
    const crc = dv.getUint32(p + 16, true), tam = dv.getUint32(p + 24, true), ln = dv.getUint16(p + 28, true), le = dv.getUint16(p + 30, true), lc = dv.getUint16(p + 32, true), off = dv.getUint32(p + 42, true);
    const nombre = new TextDecoder().decode(bytes.subarray(p + 46, p + 46 + ln));
    const lln = dv.getUint16(off + 26, true), lle = dv.getUint16(off + 28, true), ini = off + 30 + lln + lle;
    const datos = bytes.subarray(ini, ini + tam);
    assert.equal(crc32(datos), crc, 'CRC de ' + nombre);
    out[nombre] = Buffer.from(datos).toString('utf8');
    p += 46 + ln + le + lc;
  }
  return out;
}
const modeloPrueba = () => ({
  titulo: 'Informe de prueba', subtitulo: 'Marzo 2026', orientacion: 'h', fecha: '15/12/2026', escuela: { nombre: 'Centro Escolar de Prueba', lineas: ['San Salvador'] },
  bloques: [{ titulo: 'Detalle', columnas: [{ t: 'Docente', ancho: 3 }, { t: 'Minutos', ancho: 1, alin: 'd' }], filas: [['Ana Peña & <Co>', 12], ['José Núñez "X"', 7.5], ...Array.from({ length: 70 }, (_, i) => ['Docente ' + i, i])], total: ['Total', 999] }],
  firmas: [{ cargo: 'Director(a)', nombre: 'Nombre de Prueba' }],
});

test('exportar: CRC32 correcto y zip legible', () => {
  assert.equal(crc32(new TextEncoder().encode('123456789')), 0xcbf43926);
  const z = leerZip(crearZip([{ nombre: 'a.txt', datos: new TextEncoder().encode('hola') }, { nombre: 'b/c.txt', datos: new TextEncoder().encode('ñandú') }]));
  assert.deepEqual(z, { 'a.txt': 'hola', 'b/c.txt': 'ñandú' });
});

test('exportar: el .xlsx tiene las partes obligatorias, XML escapado y los números como números', () => {
  const z = leerZip(xlsxInforme(modeloPrueba()));
  for (const n of ['[Content_Types].xml', '_rels/.rels', 'xl/workbook.xml', 'xl/_rels/workbook.xml.rels', 'xl/styles.xml', 'xl/worksheets/sheet1.xml']) assert.ok(z[n], 'falta ' + n);
  const hoja = z['xl/worksheets/sheet1.xml'];
  assert.match(hoja, /Ana Peña &amp; &lt;Co&gt;/);
  assert.match(hoja, /José Núñez &quot;X&quot;/);
  assert.match(hoja, /<c r="B\d+" s="3"><v>12<\/v><\/c>/);
  assert.match(hoja, /orientation="landscape"/);
  for (const k of Object.keys(z)) { const o = (z[k].match(/<[a-zA-Z]/g) || []).length, c = (z[k].match(/<\/[a-zA-Z]|\/>/g) || []).length; assert.ok(o === c || k.endsWith('.rels'), 'XML equilibrado en ' + k + ` (${o}/${c})`); }
});

test('exportar: el PDF es válido (xref, páginas, texto y acentos)', () => {
  const b = pdfInforme(modeloPrueba()), s = Buffer.from(b).toString('latin1');
  assert.ok(s.startsWith('%PDF-1.4')); assert.ok(s.trimEnd().endsWith('%%EOF'));
  const xr = Number(/startxref\n(\d+)/.exec(s)[1]);
  assert.ok(s.slice(xr).startsWith('xref'));
  const tam = Number(/\/Size (\d+)/.exec(s)[1]);
  const offs = [...s.slice(xr).matchAll(/(\d{10}) 00000 n/g)].map((m) => Number(m[1]));
  assert.equal(offs.length, tam - 1);
  offs.forEach((o, i) => assert.ok(s.slice(o).startsWith(`${i + 1} 0 obj`), 'objeto ' + (i + 1)));
  const paginas = Number(/\/Count (\d+)/.exec(s)[1]);
  assert.ok(paginas >= 2, 'la tabla larga se parte en páginas');
  assert.match(s, /Página 1 de \d+/);
  assert.ok(s.includes('Pe\xf1a') && s.includes('Jos\xe9 N\xfa\xf1ez'), 'acentos en WinAnsi');
  assert.ok(s.includes('Centro Escolar de Prueba') && s.includes('Total'));
  // cada flujo declara el largo correcto
  for (const m of s.matchAll(/\/Length (\d+) >>\nstream\n([\s\S]*?)\nendstream/g)) assert.equal(m[2].length, Number(m[1]));
  assert.ok(anchoTexto('WWW', 10, true) > anchoTexto('iii', 10, false));
});

test('exportar: la vista HTML escapa el contenido', () => {
  const h = htmlInforme(modeloPrueba());
  assert.match(h, /Ana Peña &amp; &lt;Co&gt;/); assert.ok(!h.includes('<Co>'));
});

test('gráficos: SVG con marcas, títulos y sin valores raros', () => {
  const g = barras({ etiquetas: ['Ene', 'Feb'], series: [{ nombre: 'A', color: '#257de0', valores: [3, 0] }, { nombre: 'B', color: '#f47230', valores: [2, 5] }] });
  assert.match(g, /^<svg/); assert.ok(!/NaN|undefined/.test(g)); assert.equal((g.match(/<path/g) || []).length, 3);
  const h = barrasH({ items: [{ etiqueta: 'Docente <X>', valor: 10 }, { etiqueta: 'Otro', valor: 0 }] });
  assert.ok(!h.includes('<X>') && !/NaN/.test(h));
  assert.ok(!/NaN/.test(barras({ etiquetas: ['a'], series: [{ nombre: 'A', color: '#000', valores: [0] }] })), 'sin datos tampoco rompe');
});

// ---------------------------------------------------------------- informes
function datosInforme() {
  const tipos = TIPOS_PERMISO_BASE.map((t) => ({ _id: 't' + t.codigo, ...t, estado: 'Activo' }));
  const docentes = [{ _id: 'd1', nombre: 'Ana Prueba', nip: 'D-1', estado: 'Activo', nombramiento: 'Interino' }, { _id: 'd2', nombre: 'Beto Prueba', nip: 'D-2', estado: 'Activo', nombramiento: 'Propietario (planta)' }];
  const plazas = [{ _id: 'p1', docente: 'd1', turno: 'Matutino', forma_pago: 'SB', jornada_min: 300, estado: 'Activa', horario: '' }, { _id: 'p2', docente: 'd2', turno: 'Vespertino', forma_pago: 'HC', jornada_min: 300, estado: 'Activa', horario: '' }];
  return {
    docentes, plazas, tipos, feriados: [], feriadosSet: new Set(), cfg: CFG, hoy: '2026-03-20', anio: 2026,
    permisos: [{ _id: 'p', docente: 'd1', turno: 'Matutino', tipo: 'tPER', inicio: '2026-03-02', fin: '2026-03-03', dias: 2, horas: 0, minutos: 0, jornada_min: 300, partida: 'SB', id_permiso: '12' }],
    asistencia: [{ _id: 'a', docente: 'd1', turno: 'Matutino', fecha: '2026-03-04', tipo: 'Llegada tardía', hora: '07:20', minutos: 20, justificada: false }, { _id: 'b', docente: 'd2', turno: 'Vespertino', fecha: '2026-03-05', tipo: 'Inasistencia', justificada: false }],
    expedientes: [], items: [], carga: [{ _id: 'c', docente: 'd1', seccion: 's', materia: 'm', horas: 4 }], secciones: [{ _id: 's', grado: '7.º', seccion: 'A', turno: 'Matutino' }], materias: [{ _id: 'm', nombre: 'Matemática' }],
  };
}
test('informes: cada informe se construye y respeta los datos', () => {
  const D = datosInforme(), conf = { escuela_nombre: 'Centro de Prueba', director_nombre: 'Persona Ficticia' };
  for (const inf of INFORMES) {
    const m = construirInforme(inf.clave, { mes: '2026-03', fecha: '2026-03-16', turno: inf.clave === 'control' ? 'Matutino' : '' }, D, conf);
    assert.ok(m.titulo && m.bloques.length, inf.clave);
    assert.doesNotThrow(() => { xlsxInforme(m); pdfInforme(m); htmlInforme(m); }, 'exporta ' + inf.clave);
    for (const b of m.bloques) for (const f of b.filas) assert.ok(f.length <= b.columnas.length, inf.clave + ': fila más ancha que las columnas');
  }
  const g = construirInforme('gestion', {}, D, conf);
  assert.equal(g.bloques[0].filas.length, 1); assert.equal(g.bloques[0].filas[0][5], '2d');
  const t = construirInforme('tardias', { mes: '2026-03' }, D, conf);
  assert.equal(t.bloques[0].total[5], 20);
  const n = construirInforme('nomina', { mes: '2026-03' }, D, conf);
  assert.deepEqual(n.bloques[0].filas.map((f) => [f[0], f[5], f[6], f[7], f[8]]), [['Ana Prueba', 2, 1, 20, ''], ['Beto Prueba', '', '', '', 1]]);
  const s = construirInforme('saldos', { turno: 'Vespertino' }, D, conf);
  assert.equal(s.bloques[0].filas.length, 1);
  assert.equal(construirInforme('control', { fecha: '2026-03-02', turno: 'Matutino' }, D, conf).bloques[0].filas[0][7], 'Permiso: Motivos personales');
});

// ---------------------------------------------------------------- servidor
function preparar() {
  const s = crearServidorSimulado();
  const dir = s.llamar({ accion: 'setup', codigo: s.instalar(), usuario: 'diego', nombre: 'Diego C.', cargo: 'Administrador', clave: CLAVE });
  const sync = (ses, cambios) => s.llamar({ accion: 'sync', token: ses.token, anio: ses.anio, cambios });
  const nuevo = (mod, campos, extra = {}) => ({ opid: uid(), mod, id: uid(), campos, base: 0, anio: dir.anio, ...extra });
  const uno = (c, ses = dir) => sync(ses, [c]).resultados[0];
  const mk = (mod, campos) => { const c = nuevo(mod, campos); const r = uno(c); assert.equal(r.estado, 'ok', mod + ': ' + JSON.stringify(r)); return c.id; };
  return { s, dir, sync, nuevo, uno, mk, filas: (m) => sync(dir, []).filas[m] || [] };
}
test('servidor: eventos con fechas válidas y entregas con estado calculado', () => {
  const { uno, nuevo, mk, filas } = preparar();
  assert.equal(uno(nuevo('eventos', { titulo: 'Reunión', tipo: 'Reunión', fecha: '2026-03-10', hasta: '2026-03-09', turno: 'Todos' })).estado, 'rechazado');
  assert.equal(uno(nuevo('eventos', { titulo: 'Reunión', tipo: 'Reunión', fecha: '2026-03-10', turno: 'Todos' })).estado, 'ok');
  const doc = mk('docentes', { nip: 'D-1', nombre: 'Ana Prueba', estado: 'Activo', nombramiento: 'Interino' });
  const ent = mk('entregas', { nombre: 'Planificación', fecha_limite: '2026-03-10', destino: 'Todos', estado: 'Abierta' });
  const tarde = nuevo('entregas_estado', { entrega: ent, docente: doc, estado: 'Entregado', fecha_entrega: '2026-03-12' });
  assert.equal(uno(tarde).estado, 'ok');
  assert.equal(filas('entregas_estado').find((x) => x._id === tarde.id).estado, 'Tarde', 'el servidor calcula el estado');
  assert.equal(uno(nuevo('entregas_estado', { entrega: ent, docente: doc, estado: 'Pendiente' })).estado, 'rechazado', 'un registro por docente y entrega');
  assert.equal(uno(nuevo('entregas_estado', { entrega: ent, docente: doc, estado: 'Entregado' })).estado, 'rechazado');
  const del = uno({ opid: uid(), mod: 'entregas', id: ent, eliminar: true, base: Number.MAX_SAFE_INTEGER, anio: 2026, motivo: 'prueba' });
  assert.equal(del.estado, 'rechazado', 'una entrega con registros no se borra');
});
test('servidor: avisos y enterados', () => {
  const { uno, nuevo, mk } = preparar();
  assert.equal(uno(nuevo('avisos', { titulo: 'Reunión', mensaje: 'x', fecha_inicio: '2026-03-10', fecha_fin: '2026-03-01', destino: 'Todos', importancia: 'Normal' })).estado, 'rechazado');
  const av = mk('avisos', { titulo: 'Reunión', mensaje: 'Texto', fecha_inicio: '2026-03-10', destino: 'Todos', importancia: 'Urgente' });
  const doc = mk('docentes', { nip: 'D-1', nombre: 'Ana Prueba', estado: 'Activo', nombramiento: 'Interino' });
  mk('avisos_leidos', { aviso: av, docente: doc, fecha: '2026-03-10' });
  assert.equal(uno(nuevo('avisos_leidos', { aviso: av, docente: doc, fecha: '2026-03-11' })).estado, 'rechazado');
});
