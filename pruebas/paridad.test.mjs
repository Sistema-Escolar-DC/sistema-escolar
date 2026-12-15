// Excel propio, importación de docentes, búsqueda global, correo, archivos en Drive y Google Calendar. Todo con datos ficticios.
import test from 'node:test';
import assert from 'node:assert/strict';
import zlib from 'node:zlib';
import { crearServidorSimulado } from './gas-simulado.mjs';
import { uid, normalizarHorario } from '../fuente/compartido/comun.js';
import { buscarGlobal } from '../fuente/compartido/busqueda.js';
import { rutaOculta } from '../fuente/compartido/esquema.js';
import { configPersonal } from '../fuente/compartido/reglas-personal.js';
import { crearXlsx, leerXlsx, leerCsv } from '../sitio/js/xlsx.js';
import { libroPlantilla, filasPlantilla, leerPlantilla, cruzar, COLUMNAS, nipDe, duiDe } from '../sitio/js/docentes-importar.js';
import { construirInforme, informeExpedienteDocente } from '../sitio/js/informes.js';
import { pdfInforme, xlsxInforme } from '../sitio/js/exportar.js';
import { aBase64, llenar } from '../sitio/js/correo.js';

const CFG = configPersonal({});
const CLAVE = 'ClaveSegura#1';

// ---------------------------------------------------------------- Excel
test('excel: la plantilla se crea, se lee de nuevo y conserva ceros, fechas y horas', async () => {
  const filas = [{ nip: '0001234', dui: '012345678', apellidos: 'Prueba Uno', nombres: 'Ana María', turno: 'AMBOS', fpM: 'SB', fpV: 'HC', jM: 5, jV: 4, nombramiento: 'Interino', vigencia: '2026-12-31',
    sustituye: '', cargo: 'Matemática', telefono: '71234567', telefono2: '', correo: 'ana@ejemplo.test', correo2: '', ingreso: '2020-02-03', estado: 'ACTIVO', notas: '' }];
  const bytes = crearXlsx(libroPlantilla({ escuela: 'Centro de prueba', filas, horarios: [], anio: 2026 }));
  const { hojas } = await leerXlsx(bytes);
  assert.deepEqual(hojas.map((h) => h.nombre), ['INSTRUCCIONES', 'DOCENTES', 'HORARIOS']);
  const lect = leerPlantilla(hojas, CFG);
  assert.equal(lect.problemas.filter((p) => p.nivel === 'error').length, 0, JSON.stringify(lect.problemas));
  assert.equal(lect.registros.length, 1);
  const r = lect.registros[0];
  assert.equal(r.nip, '0001234'); assert.equal(r.dui, '01234567-8'); assert.deepEqual(r.turnos.sort(), ['Matutino', 'Vespertino']);
  assert.equal(r.vigencia, '2026-12-31'); assert.equal(r.ingreso, '2020-02-03'); assert.equal(r.fp.Vespertino, 'HC'); assert.equal(r.jornada.Matutino, 5);
});

test('excel: se leen archivos comprimidos (deflate) como los que guarda Excel y se rechaza lo que no es .xlsx', async () => {
  const enc = new TextEncoder();
  const partes = [['xl/workbook.xml', '<workbook><sheets><sheet name="DOCENTES" sheetId="1" r:id="rId1"/></sheets></workbook>'],
    ['xl/_rels/workbook.xml.rels', '<Relationships><Relationship Id="rId1" Target="worksheets/sheet1.xml"/></Relationships>'],
    ['xl/worksheets/sheet1.xml', '<worksheet><sheetData><row r="1"><c r="A1" t="inlineStr"><is><t>NIP</t></is></c><c r="B1"><v>12</v></c></row></sheetData></worksheet>']];
  const locales = [], centrales = []; let pos = 0;
  const u16 = (v) => [v & 255, v >> 8], u32 = (v) => [v & 255, (v >>> 8) & 255, (v >>> 16) & 255, (v >>> 24) & 255];
  for (const [nombre, texto] of partes) {
    const crudo = Buffer.from(enc.encode(texto)), comp = zlib.deflateRawSync(crudo), nom = Buffer.from(nombre);
    const crc = zlib.crc32 ? zlib.crc32(crudo) : 0;
    const loc = Buffer.from([...u32(0x04034b50), ...u16(20), ...u16(0), ...u16(8), ...u16(0), ...u16(0), ...u32(crc), ...u32(comp.length), ...u32(crudo.length), ...u16(nom.length), ...u16(0), ...nom, ...comp]);
    centrales.push(Buffer.from([...u32(0x02014b50), ...u16(20), ...u16(20), ...u16(0), ...u16(8), ...u16(0), ...u16(0), ...u32(crc), ...u32(comp.length), ...u32(crudo.length), ...u16(nom.length), ...u16(0), ...u16(0), ...u16(0), ...u16(0), ...u32(0), ...u32(pos), ...nom]));
    locales.push(loc); pos += loc.length;
  }
  const cd = Buffer.concat(centrales);
  const fin = Buffer.from([...u32(0x06054b50), ...u16(0), ...u16(0), ...u16(partes.length), ...u16(partes.length), ...u32(cd.length), ...u32(pos), ...u16(0)]);
  const { hojas } = await leerXlsx(new Uint8Array(Buffer.concat([...locales, cd, fin])));
  assert.deepEqual(hojas[0].filas[0], ['NIP', 12]);
  await assert.rejects(() => leerXlsx(new Uint8Array([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20, 21, 22, 23, 24])), /válido/);
  assert.deepEqual(leerCsv('NIP;Nombre\n1;"Ana; M."').hojas[0].filas, [['NIP', 'Nombre'], ['1', 'Ana; M.']]);
});

test('importar: nuevos, actualizaciones, iguales, repetidos y DUI según permiso', () => {
  const sistema = {
    docentes: [{ _id: 'd1', nip: '0001234', nombre: 'Ana María Prueba Uno', estado: 'Activo', nombramiento: 'Interino', correo: '' }],
    plazas: [{ _id: 'p1', docente: 'd1', turno: 'Matutino', forma_pago: 'SB', jornada_min: 300, horario: '', estado: 'Activa' }],
    expedientes: [{ _id: 'e1', docente: 'd1', dui: '11111111-1' }],
  };
  const reg = (o) => ({ fila: 2, nip: '0001234', dui: '', apellidos: 'Prueba Uno', nombres: 'Ana María', turnos: ['Matutino'], fp: {}, jornada: {}, nombramiento: '', vigencia: '', sustituye: '', cargo: '', telefono: '', telefono2: '', correo: '', correo2: '', ingreso: '', inactivo: false, notas: '', ...o });
  const r1 = cruzar({ registros: [reg({}), reg({ fila: 3 })], horarios: [], sistema, cfg: CFG, puedeDui: true });
  assert.equal(r1.items[0].accion, 'igual'); assert.equal(r1.items.length, 1, 'NIP repetido en el archivo se omite');
  assert.ok(r1.problemas.some((p) => /repetido/.test(p.texto)));
  const r2 = cruzar({ registros: [reg({ correo: 'ana@ejemplo.test', turnos: ['Matutino', 'Vespertino'], fp: { Vespertino: 'HC' } }), reg({ fila: 4, nip: '0009999', nombres: 'Beto', apellidos: 'Prueba Dos', dui: '22222222-2', turnos: ['Vespertino'] })], horarios: [], sistema, cfg: CFG, puedeDui: true });
  assert.equal(r2.items[0].accion, 'actualizar'); assert.ok(r2.items[0].cambios.includes('correo')); assert.ok(r2.items[0].plazas.Vespertino);
  assert.equal(r2.items[1].accion, 'nuevo'); assert.equal(r2.items[1].expediente.dui, '22222222-2'); assert.equal(r2.items[1].datos.nombramiento, 'Propietario (planta)');
  const r3 = cruzar({ registros: [reg({ fila: 5, nip: '0009998', nombres: 'Cora', apellidos: 'Prueba Tres', dui: '11111111-1', turnos: ['Matutino'] })], horarios: [], sistema, cfg: CFG, puedeDui: true });
  assert.equal(r3.items[0].expediente, null, 'un DUI de otra persona no se asigna');
  const r4 = cruzar({ registros: [reg({ dui: '33333333-3' })], horarios: [], sistema, cfg: CFG, puedeDui: false });
  assert.equal(r4.items[0].expediente, null);
  assert.equal(nipDe(1234), '0001234'); assert.equal(duiDe('12345678-9'), '12345678-9'); assert.equal(duiDe('abc'), null);
  const f = filasPlantilla({ ...sistema, cfg: CFG });
  assert.equal(f.filas[0].dui, '111111111'); assert.equal(f.filas[0].turno, 'MATUTINO');
  assert.equal(COLUMNAS.length > 15, true);
  assert.equal(typeof normalizarHorario, 'function');
});

// ---------------------------------------------------------------- pantallas y reportes
test('buscador global y módulos ocultos', () => {
  const D = { docentes: [{ _id: 'a', nip: '0001', nombre: 'Ana Prueba', estado: 'Activo' }, { _id: 'b', nip: '0002', nombre: 'Beto Prueba', estado: 'Inactivo' }],
    plazas: [{ _id: 'p', docente: 'a', turno: 'Matutino', estado: 'Activa' }, { _id: 'q', docente: 'b', turno: 'Vespertino', estado: 'Activa' }],
    dui: new Map([['a', '12345678-9']]), pantallas: [{ ruta: 'docentes', titulo: 'Docentes', seccion: 'Personal' }, { ruta: 'permisos', titulo: 'Registrar permisos', seccion: 'Personal' }] };
  assert.equal(buscarGlobal('a', D).length, 0, 'menos de 2 letras no busca');
  const r = buscarGlobal('prueba', D);
  assert.deepEqual(r.filter((x) => x.tipo === 'docente').map((x) => x.titulo), ['Ana Prueba', 'Beto Prueba'], 'activos primero');
  assert.equal(buscarGlobal('123456789', D)[0].titulo, 'Ana Prueba', 'por DUI');
  assert.equal(buscarGlobal('prueba', { ...D, turno: 'Vespertino' }).filter((x) => x.tipo === 'docente').length, 1);
  assert.equal(buscarGlobal('permis', D).at(-1).ruta, 'permisos');
  assert.equal(rutaOculta({ mod_aulas: 'Oculto' }, 'aulas'), true); assert.equal(rutaOculta({ mod_aulas: 'Activo' }, 'aulas'), false); assert.equal(rutaOculta({}, 'docentes'), false);
});

test('nómina y expediente del docente: exportan y no incluyen datos privados', () => {
  const D = { anio: 2026, hoy: '2026-03-16', cfg: CFG, tipos: [], permisos: [], asistencia: [], feriados: [],
    docentes: [{ _id: 'a', nip: '0001', nombre: 'Ana Prueba', estado: 'Activo', nombramiento: 'Interino', cargo: 'Ciencias' }],
    plazas: [{ _id: 'p', docente: 'a', turno: 'Matutino', forma_pago: 'SB', jornada_min: 300, horario: '', estado: 'Activa' }],
    expedientes: [{ _id: 'e', docente: 'a', dui: '12345678-9', direccion: 'Calle inventada 1' }], items: [] };
  const m = construirInforme('nomina_docentes', { turno: '' }, D, {});
  assert.ok(JSON.stringify(m).includes('12345678-9'), 'la nómina muestra el DUI a quien puede leer expedientes');
  const sin = construirInforme('nomina_docentes', { turno: '' }, { ...D, expedientes: [] }, {});
  assert.ok(!JSON.stringify(sin).includes('12345678-9'));
  const e = informeExpedienteDocente(D, 'a', {});
  assert.ok(!JSON.stringify(e).includes('12345678-9') && !JSON.stringify(e).includes('Calle inventada'));
  assert.doesNotThrow(() => { xlsxInforme(m); pdfInforme(e); });
  const pdf = pdfInforme(e);
  assert.equal(String.fromCharCode(...pdf.slice(0, 4)), '%PDF');
  assert.equal(Buffer.from(aBase64(pdf), 'base64').length, pdf.length);
  assert.equal(llenar('Hola {nombre}, {año}', { nombre: 'Ana', 'año': '2026' }), 'Hola Ana, 2026');
});

// ---------------------------------------------------------------- servidor
function preparar() {
  const s = crearServidorSimulado();
  const dir = s.llamar({ accion: 'setup', codigo: s.instalar(), usuario: 'diego', nombre: 'Diego C.', cargo: 'Administrador', clave: CLAVE });
  const sync = (ses, cambios) => s.llamar({ accion: 'sync', token: ses.token, anio: ses.anio, cambios });
  const nuevo = (mod, campos, extra = {}) => ({ opid: uid(), mod, id: uid(), campos, base: 0, anio: dir.anio, ...extra });
  const mk = (mod, campos, ses = dir) => { const c = nuevo(mod, campos); const r = sync(ses, [c]).resultados[0]; assert.equal(r.estado, 'ok', mod + ': ' + JSON.stringify(r)); return c.id; };
  const usuario = (u, rol) => { assert.equal(s.llamar({ accion: 'usuarios.guardar', token: dir.token, usuario: u, nombre: 'U ' + u, rol, clave: CLAVE }).ok, true); return s.llamar({ accion: 'login', usuario: u, clave: CLAVE }); };
  return { s, dir, sync, nuevo, mk, usuario };
}
const pdfFalso = () => Buffer.concat([Buffer.from('%PDF-1.4\n'), Buffer.alloc(300, 65)]);

test('correo: solo Director o Contador, usa el correo guardado, valida el PDF y respeta la cuota', () => {
  const { s, dir, mk, usuario } = preparar();
  const con = mk('docentes', { nip: 'D-1', nombre: 'Ana Prueba', estado: 'Activo', nombramiento: 'Interino', correo: 'ana@ejemplo.test' });
  const sin = mk('docentes', { nip: 'D-2', nombre: 'Beto Prueba', estado: 'Activo', nombramiento: 'Interino' });
  const base = { accion: 'expedientes.enviar', token: dir.token, asunto: 'Su expediente', mensaje: 'Hola', archivo: 'exp.pdf', pdf: pdfFalso().toString('base64') };
  assert.equal(s.llamar({ accion: 'correo.cuota', token: dir.token }).cuota, 100);
  const ok = s.llamar({ ...base, docente: con, para: 'otro@malo.test' });
  assert.equal(ok.ok, true, ok.mensaje); assert.equal(ok.para, 'ana@ejemplo.test');
  assert.equal(s.sim.correos.length, 1); assert.equal(s.sim.correos[0].to, 'ana@ejemplo.test'); assert.equal(s.sim.correos[0].attachments[0].getContentType(), 'application/pdf');
  assert.equal(s.llamar({ ...base, docente: sin }).ok, false, 'sin correo guardado');
  assert.equal(s.llamar({ ...base, docente: con, asunto: 'Hola\r\nBcc: x@y.test' }).ok, false, 'asunto con salto de línea');
  assert.equal(s.llamar({ ...base, docente: con, pdf: Buffer.from('no soy un pdf, solo texto de relleno '.repeat(5)).toString('base64') }).ok, false);
  assert.equal(s.llamar({ ...base, docente: 'inexistente123' }).ok, false);
  const digitador = usuario('dig', 'Digitador');
  assert.equal(s.llamar({ ...base, docente: con, token: digitador.token }).codigo, 'PERMISO');
  s.sim.cuota = 0;
  assert.equal(s.llamar({ ...base, docente: con }).ok, false, 'sin cuota');
  assert.equal(s.sim.correos.length, 1);
  const bit = s.llamar({ accion: 'bitacora.listar', token: dir.token, limite: 50 });
  assert.ok(JSON.stringify(bit).includes('correo_expediente'));
});

test('archivos: se suben a la carpeta privada, se piden con rol y solo si están en el expediente', () => {
  const { s, dir, sync, nuevo, mk, usuario } = preparar();
  const doc = mk('docentes', { nip: 'D-1', nombre: 'Ana Prueba', estado: 'Activo', nombramiento: 'Interino' });
  const pdf = pdfFalso().toString('base64');
  const sub = s.llamar({ accion: 'archivos.subir', token: dir.token, docente: doc, nombre: 'titulo.pdf', datos: pdf });
  assert.equal(sub.ok, true, sub.mensaje); assert.equal(sub.nombre, 'titulo.pdf');
  assert.equal(s.llamar({ accion: 'archivos.subir', token: dir.token, docente: doc, nombre: 'virus.exe', datos: pdf }).ok, false);
  assert.equal(s.llamar({ accion: 'archivos.subir', token: dir.token, docente: doc, nombre: 'falso.pdf', datos: Buffer.from('texto plano que no es pdf').toString('base64') }).ok, false);
  assert.equal(s.llamar({ accion: 'archivos.subir', token: dir.token, docente: doc, nombre: 'grande.pdf', datos: Buffer.concat([Buffer.from('%PDF'), Buffer.alloc(9 * 1024 * 1024)]).toString('base64') }).ok, false, 'más de 8 MB');
  assert.equal(s.llamar({ accion: 'archivos.obtener', token: dir.token, id: sub.id }).ok, false, 'aún no está en ningún registro');
  const item = nuevo('expediente_items', { docente: doc, tipo: 'Título', nombre: 'Bachillerato', archivo_id: sub.id, archivo_nombre: sub.nombre, archivo_tam: sub.tam });
  assert.equal(sync(dir, [item]).resultados[0].estado, 'ok');
  const got = s.llamar({ accion: 'archivos.obtener', token: dir.token, id: sub.id });
  assert.equal(got.ok, true); assert.equal(Buffer.from(got.datos, 'base64').length, sub.tam); assert.equal(got.mime, 'application/pdf');
  assert.equal(s.llamar({ accion: 'archivos.obtener', token: usuario('tes', 'Tesorero').token, id: sub.id }).codigo, 'PERMISO');
  assert.equal(s.llamar({ accion: 'archivos.eliminar', token: dir.token, id: sub.id }).ok, false, 'en uso');
  // un id que no está en la carpeta del sistema se rechaza al guardar el registro
  const ajeno = [...s.sim.archivos.keys()].find((k) => k.startsWith('libro'));
  assert.equal(sync(dir, [nuevo('expediente_items', { docente: doc, tipo: 'Documento', nombre: 'Ajeno', archivo_id: ajeno })]).resultados[0].estado, 'rechazado');
  // al eliminar el registro el archivo va a la papelera
  assert.equal(sync(dir, [{ opid: uid(), mod: 'expediente_items', id: item.id, eliminar: true, anio: dir.anio, base: Number.MAX_SAFE_INTEGER }]).resultados[0].estado, 'ok');
  assert.equal(s.sim.archivos.get(sub.id).papelera, true);
  // las solicitudes grandes solo se admiten al subir archivos
  const enorme = s.llamar({ accion: 'sync', token: dir.token, anio: dir.anio, cambios: [], relleno: 'x'.repeat(1600000) });
  assert.equal(enorme.ok, false);
});

test('google calendar: publicar es repetible, actualiza, quita y respeta el interruptor y los roles', () => {
  const { s, dir, mk, usuario } = preparar();
  const y = dir.anio;
  assert.equal(s.llamar({ accion: 'calendar.publicar', token: dir.token, anio: y }).ok, false, 'desactivado por defecto');
  assert.equal(s.llamar({ accion: 'config.guardar', token: dir.token, config: { calendar_activo: 'Sí', calendar_nombre: 'Agenda de prueba', calendar_recordatorio_min: '15' } }).ok, true);
  const ev = mk('eventos', { titulo: 'Reunión de padres', tipo: 'Reunión', fecha: `${y}-03-10`, inicio: '08:00', fin: '09:30', turno: 'Todos', lugar: 'Patio' });
  mk('eventos', { titulo: 'Semana cívica', tipo: 'Acto cívico', fecha: `${y}-09-10`, hasta: `${y}-09-14`, turno: 'Matutino' });
  mk('entregas', { nombre: 'Planificación', fecha_limite: `${y}-04-05`, destino: 'Todos' });
  mk('docentes', { nip: 'D-1', nombre: 'Ana Prueba', estado: 'Activo', nombramiento: 'Interino', correo: 'ana@ejemplo.test' });
  const est0 = s.llamar({ accion: 'calendar.estado', token: dir.token, anio: y });
  assert.equal(est0.pendientes, 3);
  const r1 = s.llamar({ accion: 'calendar.publicar', token: dir.token, anio: y });
  assert.equal(r1.ok, true, r1.mensaje); assert.deepEqual([r1.creados, r1.actualizados, r1.quitados, r1.errores], [3, 0, 0, 0]);
  const cal = s.sim.calendarios[0];
  assert.equal(cal.nombre, 'Agenda de prueba'); assert.equal(cal.eventos.length, 3);
  assert.deepEqual(cal.eventos[0].recordatorios, [15]);
  assert.ok(cal.eventos.some((e) => e.titulo === 'Entrega: Planificación' && e.todoDia));
  assert.equal(cal.eventos.find((e) => e.titulo.startsWith('Semana')).fin.getDate(), 15, 'el último día cuenta completo');
  const r2 = s.llamar({ accion: 'calendar.publicar', token: dir.token, anio: y });
  assert.deepEqual([r2.creados, r2.actualizados, r2.quitados], [0, 0, 0], 'sin cambios no toca nada');
  // cambia un evento y se elimina otro
  const sync = (cambios) => s.llamar({ accion: 'sync', token: dir.token, anio: y, cambios });
  assert.equal(sync([{ opid: uid(), mod: 'eventos', id: ev, campos: { titulo: 'Reunión general' }, base: Number.MAX_SAFE_INTEGER, anio: y }]).resultados[0].estado, 'ok');
  const r3 = s.llamar({ accion: 'calendar.publicar', token: dir.token, anio: y });
  assert.deepEqual([r3.creados, r3.actualizados], [0, 1]);
  assert.equal(cal.eventos.find((e) => e.titulo === 'Reunión general').op.location, 'Patio');
  assert.equal(sync([{ opid: uid(), mod: 'eventos', id: ev, eliminar: true, anio: y, base: Number.MAX_SAFE_INTEGER }]).resultados[0].estado, 'ok');
  const r4 = s.llamar({ accion: 'calendar.publicar', token: dir.token, anio: y });
  assert.equal(r4.quitados, 1); assert.equal(cal.eventos.filter((e) => !e.borrado).length, 2);
  // invitados solo si se pide
  mk('eventos', { titulo: 'Taller', tipo: 'Capacitación', fecha: `${y}-05-05`, turno: 'Todos' });
  s.llamar({ accion: 'calendar.publicar', token: dir.token, anio: y });
  assert.equal(cal.eventos.find((e) => e.titulo === 'Taller').op.guests, undefined);
  mk('eventos', { titulo: 'Taller 2', tipo: 'Capacitación', fecha: `${y}-05-06`, turno: 'Todos' });
  mk('plazas', { docente: [...Object.values(s.llamar({ accion: 'sync', token: dir.token, anio: y, cambios: [] }).filas.docentes)][0]._id, turno: 'Matutino', forma_pago: 'SB', jornada_min: 300, estado: 'Activa' });
  s.llamar({ accion: 'calendar.publicar', token: dir.token, anio: y, invitar: true });
  assert.equal(cal.eventos.find((e) => e.titulo === 'Taller 2').op.guests, 'ana@ejemplo.test');
  // roles
  assert.equal(s.llamar({ accion: 'calendar.publicar', token: usuario('dig', 'Digitador').token, anio: y }).codigo, 'PERMISO');
  assert.equal(s.llamar({ accion: 'calendar.quitar', token: usuario('con', 'Contador').token, anio: y }).codigo, 'PERMISO', 'quitar es solo del Director');
  const q = s.llamar({ accion: 'calendar.quitar', token: dir.token, anio: y });
  assert.equal(q.ok, true); assert.ok(q.quitados >= 4); assert.equal(cal.eventos.filter((e) => !e.borrado).length, 0);
  assert.equal(s.llamar({ accion: 'calendar.estado', token: dir.token, anio: y }).publicados, 0);
});
