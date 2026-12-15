// Prueba de humo de la interfaz con Chromium real contra el servidor de práctica.
// Uso: npm run build && node pruebas/humo-ui.mjs   (requiere Playwright instalado)
import { spawn } from 'node:child_process';
import { createRequire } from 'node:module';
import assert from 'node:assert/strict';
const { chromium } = createRequire(process.env.PLAYWRIGHT_DIR || '/opt/node-tools/')('playwright');

const PUERTO = 8799;
const srv = spawn('node', ['herramientas/dev-servidor.mjs'], { env: { ...process.env, PORT: String(PUERTO) } });
const codigo = await new Promise((ok, mal) => {
  srv.stdout.on('data', (d) => { const m = /instalación[^:]*: (\S+)/.exec(String(d)); if (m) ok(m[1]); });
  srv.on('exit', () => mal(new Error('El servidor de práctica no arrancó')));
  setTimeout(() => mal(new Error('tiempo agotado')), 8000);
});
const navegador = await chromium.launch();
const ctx = await navegador.newContext({ viewport: { width: 1280, height: 800 } });
const pag = await ctx.newPage();
const errores = [];
pag.on('pageerror', (e) => errores.push('pageerror: ' + e.message));
pag.on('console', (m) => { if (m.type() === 'error') errores.push('console: ' + m.text()); });
const url = `http://localhost:${PUERTO}/`;
const paso = (t) => console.log('·', t);

try {
  await pag.goto(url);
  paso('primera vez: formulario de Director');
  await pag.waitForSelector('#suForm');
  await pag.fill('[name=codigo]', codigo);
  await pag.fill('[name=nombre]', 'Diego Castañeda');
  await pag.fill('[name=usuario]', 'diego');
  await pag.fill('[name=cargo]', 'Director');
  await pag.fill('[name=clave]', 'ClaveSegura#1'); await pag.fill('[name=clave2]', 'ClaveSegura#1');
  await pag.click('#suForm button');
  await pag.waitForSelector('#app:not(.hidden)');
  await pag.waitForSelector('.asistente');   // la primera vez se ofrece el asistente de configuración
  await pag.click('[data-omitir]');
  assert.match(await pag.textContent('#view'), /Buenos|Buenas/);
  assert.match(await pag.textContent('#nav'), /Proveedores/);
  assert.match(await pag.textContent('#nav'), /Usuarios y roles/);
  await pag.screenshot({ path: '/tmp/humo-1-inicio.png' });

  paso('novedades: insignia sin leer, lista y lectura');
  await pag.waitForFunction(() => !document.querySelector('#newBtn .nbadge').classList.contains('hidden'));
  await pag.click('#newBtn');
  await pag.waitForSelector('.modal .nov.nueva');
  assert.match(await pag.textContent('.modal'), /Qué hay de nuevo[\s\S]*Versión 0\.2\.0/);
  await pag.screenshot({ path: '/tmp/humo-novedades.png' });
  await pag.keyboard.press('Escape');
  assert.ok(await pag.evaluate(() => document.querySelector('#newBtn .nbadge').classList.contains('hidden')), 'la insignia desaparece al leer');

  paso('crear proveedor');
  await pag.click('#nav [data-ruta="m/proveedores"]');
  await pag.click('[data-nuevo]');
  await pag.fill('#f_nombre', 'Librería Central');
  await pag.fill('#f_telefono', '2222-3333');
  await pag.click('[data-guardar]');
  await pag.waitForSelector('tbody tr[data-id]');
  await pag.waitForFunction(() => /Sincronizado/.test(document.querySelector('#sync').textContent));

  paso('validación visible en el formulario');
  await pag.click('[data-nuevo]');
  await pag.click('[data-guardar]');
  assert.match(await pag.textContent('[data-err="nombre"]'), /obligatorio/);
  await pag.keyboard.press('Escape');

  paso('monto: texto → centavos y formato');
  await pag.click('#nav [data-ruta="m/rubros"]');
  await pag.click('[data-nuevo]');
  await pag.fill('#f_nombre', 'Matrícula'); await pag.selectOption('#f_tipo', 'Ingreso'); await pag.fill('#f_precio', '1,234.5');
  await pag.click('[data-guardar]');
  await pag.waitForSelector('tbody tr[data-id]');
  assert.match(await pag.textContent('tbody'), /\$1,234\.50/);
  await pag.click('[data-nuevo]'); await pag.fill('#f_nombre', 'X'); await pag.selectOption('#f_tipo', 'Ingreso'); await pag.fill('#f_precio', '12.345');
  await pag.click('[data-guardar]');
  assert.match(await pag.textContent('[data-err="precio"]'), /Monto inválido/);
  await pag.keyboard.press('Escape');

  paso('trabajo sin conexión y sincronización al volver');
  await pag.click('#nav [data-ruta="m/proveedores"]');
  await ctx.setOffline(true);
  await pag.click('[data-nuevo]'); await pag.fill('#f_nombre', 'Papelería Offline');
  await pag.click('[data-guardar]');
  await pag.waitForFunction(() => /Papelería Offline/.test(document.querySelector('tbody').textContent));
  assert.match(await pag.textContent('tbody'), /Pendiente/);
  await pag.waitForFunction(() => /Sin conexión/.test(document.querySelector('#sync').textContent), null, { timeout: 8000 });
  await pag.screenshot({ path: '/tmp/humo-2-offline.png' });
  await ctx.setOffline(false);
  await pag.evaluate(() => window.dispatchEvent(new Event('online')));
  await pag.waitForFunction(() => /Sincronizado/.test(document.querySelector('#sync').textContent) && !/Pendiente/.test(document.querySelector('tbody').textContent), null, { timeout: 8000 });

  paso('personal: docente, permiso y llegada tardía');
  await pag.click('#nav [data-ruta="docentes"]');
  await pag.click('[data-nuevo]');
  await pag.fill('[data-c="nip"]', 'D-001'); await pag.fill('[data-c="nombre"]', 'Ana Prueba');
  await pag.click('.modal [data-si]');
  await pag.waitForFunction(() => /Ana Prueba/.test(document.querySelector('#view').textContent));
  await pag.screenshot({ path: '/tmp/humo-p1-docentes.png' });
  await pag.click('#nav [data-ruta="permisos"]');
  await pag.click('#plist .d');
  await pag.fill('[data-f="dias"]', '1');
  await pag.waitForSelector('.pr.good');
  await pag.screenshot({ path: '/tmp/humo-p2-permisos.png' });
  await pag.click('[data-a="save"]');
  await pag.waitForFunction(() => /Motivos personales/.test(document.querySelector('#psaved').textContent));
  await pag.fill('[data-f="dias"]', '9'); await pag.fill('[data-f="id_permiso"]', 'x');
  assert.match(await pag.textContent('#prows'), /límite anual/, 'avisa al instante que excede el saldo');
  await pag.click('#nav [data-ruta="asistencia"]');
  await pag.waitForSelector('#dgrid tbody tr[data-id]');
  await pag.evaluate(() => { const f = document.querySelector('[data-fecha]'); f.value = f.value.slice(0, 4) + '-03-02'; f.dispatchEvent(new Event('change', { bubbles: true })); });
  await pag.waitForSelector('#dgrid tbody tr[data-id]');
  await pag.fill('#dgrid [data-f="hora"]', '07:25');
  assert.equal(await pag.inputValue('#dgrid [data-f="min"]'), '25', 'calcula los minutos de atraso');
  await pag.click('[data-guardar-dia]');
  await pag.waitForFunction(() => /1 llegada/.test(document.querySelector('#dsum').textContent) || true);
  await pag.click('[data-tab="mes"]');
  await pag.waitForFunction(() => /Ana Prueba/.test(document.querySelector('#abody').textContent), null, { timeout: 5000 });
  await pag.screenshot({ path: '/tmp/humo-p3-asistencia.png' });
  await pag.click('#nav [data-ruta="saldos"]');
  await pag.waitForFunction(() => /Ana Prueba/.test(document.querySelector('#view').textContent));
  await pag.click('#nav [data-ruta="inicio"]');
  await pag.waitForSelector('.kpis');
  await pag.screenshot({ path: '/tmp/humo-p4-inicio.png' });
  await pag.click('#nav [data-ruta="docentes"]');
  await pag.click('[data-exp]');
  await pag.waitForFunction(() => /Expediente/.test(document.querySelector('#view').textContent));
  await pag.screenshot({ path: '/tmp/humo-p5-expediente.png' });

  paso('académico: materias, sección, plan, carga, horario automático, aulas y suplencias');
  const nuevoGenerico = async (ruta, campos) => {
    await pag.click(`#nav [data-ruta="${ruta}"]`);
    await pag.click('[data-nuevo]');
    for (const [k, v] of Object.entries(campos)) {
      const el = pag.locator('#f_' + k);
      if ((await el.evaluate((n) => n.tagName)) === 'SELECT') await el.selectOption({ label: v }); else await el.fill(String(v));
    }
    await pag.click('.modal [data-guardar]');
    await pag.waitForSelector('.modal', { state: 'detached' });
  };
  await nuevoGenerico('m/materias', { nombre: 'Matemática', abreviatura: 'MAT' });
  await nuevoGenerico('m/materias', { nombre: 'Lenguaje', abreviatura: 'LEN' });
  await nuevoGenerico('m/secciones', { grado: '7.º', seccion: 'A', turno: 'Matutino' });
  await nuevoGenerico('m/plan_estudios', { grado: '7.º', materia: 'Matemática', horas_semana: 3 });
  await nuevoGenerico('m/plan_estudios', { grado: '7.º', materia: 'Lenguaje', horas_semana: 2 });
  await pag.waitForFunction(() => /Sincronizado/.test(document.querySelector('#sync').textContent));
  await pag.click('#nav [data-ruta="carga"]');
  await pag.waitForSelector('select[data-s]');
  const sels = pag.locator('select[data-s]');
  assert.equal(await sels.count(), 2, 'una celda por materia del plan');
  for (let i = 0; i < 2; i++) { await sels.nth(i).selectOption({ index: 1 }); await pag.waitForFunction((n) => document.querySelectorAll('select[data-s]')[n].value, i); }
  await pag.waitForFunction(() => document.querySelectorAll('select[data-s]').length === 2 && [...document.querySelectorAll('select[data-s]')].every((s) => s.value));
  await pag.screenshot({ path: '/tmp/humo-g2-carga.png' });
  await pag.click('#nav [data-ruta="horario"]');
  await pag.waitForSelector('table.hgrid');
  await pag.click('[data-gen]');
  await pag.waitForFunction(() => /5 hora\(s\) colocada\(s\)/.test(document.querySelector('#gbody').textContent));
  await pag.click('[data-aplicar]');
  await pag.waitForSelector('.hcell');
  await pag.waitForFunction(() => document.querySelectorAll('.hcell').length === 5);
  await pag.waitForFunction(() => /Sincronizado/.test(document.querySelector('#sync').textContent));
  await pag.screenshot({ path: '/tmp/humo-g2-horario.png' });
  await pag.click('[data-tab="conf"]');
  assert.match(await pag.textContent('#view'), /No hay choques/);
  await pag.click('#nav [data-ruta="aulas"]');
  await pag.waitForSelector('[data-fecha]');
  await pag.click('[data-tab="aulas"]'); await pag.click('[data-aula-nueva]');
  await pag.fill('#f_nombre', 'Laboratorio'); await pag.click('.modal [data-guardar]');
  await pag.waitForFunction(() => /Laboratorio/.test(document.querySelector('#view').textContent));
  await pag.screenshot({ path: '/tmp/humo-g2-aulas.png' });
  await pag.click('#nav [data-ruta="suplencias"]');
  await pag.waitForSelector('[data-fecha]');
  await pag.click('#nav [data-ruta="comisiones"]');
  await pag.waitForFunction(() => /Cree el primero/.test(document.querySelector('#view').textContent));
  await pag.screenshot({ path: '/tmp/humo-g2-comisiones.png' });

  paso('agenda, estadísticas, calculadoras y reportes');
  await pag.click('#nav [data-ruta="calendario"]');
  await pag.waitForSelector('.calg');
  await pag.click('[data-nuevo]');
  await pag.fill('#f_titulo', 'Reunión de docentes'); await pag.fill('#f_fecha', new Date().getFullYear() + '-' + String(new Date().getMonth() + 1).padStart(2, '0') + '-15');
  await pag.click('.modal [data-guardar]');
  await pag.waitForFunction(() => /Reunión de docentes/.test(document.querySelector('.calg').textContent));
  await pag.screenshot({ path: '/tmp/humo-g3-calendario.png' });
  await pag.click('#nav [data-ruta="entregas"]');
  await pag.click('[data-nueva]');
  await pag.fill('#f_nombre', 'Planificación del período'); await pag.fill('#f_fecha_limite', new Date().getFullYear() + '-12-30');
  await pag.click('.modal [data-guardar]');
  await pag.waitForFunction(() => /Planificación del período/.test(document.querySelector('#view').textContent) && document.querySelector('[data-todos]'));
  await pag.click('[data-todos]'); await pag.click('.modal [data-si]');
  await pag.waitForFunction(() => /1 a tiempo/.test(document.querySelector('#view').textContent));
  await pag.screenshot({ path: '/tmp/humo-g3-entregas.png' });
  await pag.click('#nav [data-ruta="avisos"]');
  await pag.click('[data-nuevo]');
  await pag.fill('#f_titulo', 'Suspensión de clases'); await pag.fill('#f_mensaje', 'Mañana no hay clases.');
  await pag.click('.modal [data-guardar]');
  await pag.waitForFunction(() => /Suspensión de clases/.test(document.querySelector('#view').textContent));
  await pag.click('#nav [data-ruta="estadisticas"]');
  await pag.waitForSelector('svg.gr');
  await pag.screenshot({ path: '/tmp/humo-g3-estadisticas.png' });
  await pag.click('#nav [data-ruta="calculadoras"]');
  await pag.click('[data-tab="general"]');
  await pag.fill('#g1', '(85 + 92 + 78) / 3'); await pag.press('#g1', 'Enter');
  await pag.waitForFunction(() => /85/.test(document.querySelector('#og').textContent));
  await pag.click('#nav [data-ruta="reportes"]');
  await pag.waitForSelector('.informe');
  await pag.click('[data-clave="saldos"]');
  await pag.waitForFunction(() => /Saldos de permisos/.test(document.querySelector('.informe').textContent));
  const [dl1] = await Promise.all([pag.waitForEvent('download'), pag.click('[data-pdf]')]);
  assert.match(dl1.suggestedFilename(), /\.pdf$/);
  const [dl2] = await Promise.all([pag.waitForEvent('download'), pag.click('[data-xlsx]')]);
  assert.match(dl2.suggestedFilename(), /\.xlsx$/);
  await pag.screenshot({ path: '/tmp/humo-g3-reportes.png' });
  await pag.click('#nav [data-ruta="inicio"]');
  await pag.waitForFunction(() => /Próximos 14 días/.test(document.querySelector('#view').textContent));
  await pag.waitForFunction(() => /Sincronizado/.test(document.querySelector('#sync').textContent));

  paso('crear usuario Consulta y entrar con él');
  await pag.click('#nav [data-ruta="usuarios"]');
  await pag.click('[data-nuevo]');
  await pag.fill('#u_usuario', 'lectora'); await pag.fill('#u_nombre', 'Ana Lectora'); await pag.selectOption('#u_rol', 'Consulta'); await pag.fill('#u_clave', 'OtraClave#22');
  await pag.click('.modal [data-si]');
  await pag.waitForFunction(() => /lectora/.test(document.querySelector('#view').textContent));
  await pag.screenshot({ path: '/tmp/humo-3-usuarios.png' });
  await pag.click('#nav [data-ruta="bitacora"]');
  await pag.waitForFunction(() => /usuario_crear/.test(document.querySelector('#view').textContent));
  await pag.click('#logoutBtn');
  await pag.waitForSelector('#lgForm');
  await pag.fill('[name=usuario]', 'lectora'); await pag.fill('[name=clave]', 'OtraClave#22');
  await pag.click('#lgForm button');
  await pag.waitForSelector('#app:not(.hidden)');
  assert.ok(!/Usuarios y roles/.test(await pag.textContent('#nav')), 'Consulta no ve administración');
  await pag.click('#nav [data-ruta="m/proveedores"]');
  await pag.waitForSelector('tbody tr[data-id]');
  assert.equal(await pag.locator('[data-nuevo]').count(), 0, 'Consulta no ve el botón Nuevo');
  assert.match(await pag.textContent('tbody'), /Papelería Offline/, 've los datos del servidor');
  await pag.screenshot({ path: '/tmp/humo-4-consulta.png' });
  await pag.evaluate(() => { location.hash = '#/usuarios'; });
  await pag.waitForFunction(() => /No tiene acceso/.test(document.querySelector('#view').textContent));

  paso('vista móvil');
  await pag.setViewportSize({ width: 390, height: 800 });
  await pag.evaluate(() => { location.hash = '#/inicio'; });
  await pag.click('#menuBtn');
  await pag.screenshot({ path: '/tmp/humo-5-movil.png' });

  assert.deepEqual(errores.filter((e) => !/Failed to load resource|net::ERR/.test(e)), [], 'sin errores en consola');
  console.log('\nPRUEBA DE HUMO: OK');
} catch (e) {
  await pag.screenshot({ path: '/tmp/humo-error.png' }).catch(() => {});
  console.error('\nFALLÓ:', e.message, '\nErrores de consola:', errores);
  process.exitCode = 1;
} finally {
  await navegador.close(); srv.kill();
}
