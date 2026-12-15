// Prueba de humo de la plantilla de escuela en Chromium real: asistente inicial, pantalla de configuración,
// roles propios, módulos apagados, tema oscuro y formatos.
// Uso: npm run build && node pruebas/humo-config.mjs   (requiere Playwright)
import { spawn } from 'node:child_process';
import { createRequire } from 'node:module';
import assert from 'node:assert/strict';
const { chromium } = createRequire(process.env.PLAYWRIGHT_DIR || '/opt/node-tools/')('playwright');

const PUERTO = 8798;
const srv = spawn('node', ['herramientas/dev-servidor.mjs'], { env: { ...process.env, PORT: String(PUERTO) } });
const codigo = await new Promise((ok, mal) => {
  srv.stdout.on('data', (d) => { const m = /instalación[^:]*: (\S+)/.exec(String(d)); if (m) ok(m[1]); });
  srv.on('exit', () => mal(new Error('El servidor de práctica no arrancó')));
  setTimeout(() => mal(new Error('tiempo agotado')), 8000);
});
const navegador = await chromium.launch();
const ctx = await navegador.newContext({ viewport: { width: 1280, height: 900 }, deviceScaleFactor: 1 });
const pag = await ctx.newPage();
const errores = [];
pag.on('pageerror', (e) => errores.push('pageerror: ' + e.message));
pag.on('console', (m) => { if (m.type() === 'error') errores.push('console: ' + m.text()); });
const paso = (t) => console.log('·', t);
const sig = () => pag.click('.asistente [data-sig]');
const texto = (s) => pag.textContent(s);

try {
  await pag.goto(`http://localhost:${PUERTO}/`);
  await pag.waitForSelector('#suForm');
  await pag.fill('[name=codigo]', codigo); await pag.fill('[name=nombre]', 'Directora de Prueba'); await pag.fill('[name=usuario]', 'directora');
  await pag.fill('[name=clave]', 'ClaveSegura#1'); await pag.fill('[name=clave2]', 'ClaveSegura#1');
  await pag.click('#suForm button');

  paso('el asistente se abre solo la primera vez');
  await pag.waitForSelector('.asistente');
  assert.match(await texto('.asistente'), /a la medida de su escuela/);
  await pag.screenshot({ path: '/tmp/cfg-1-asistente.png' });
  await sig();
  await pag.fill('#c_escuela_nombre', 'Colegio Ejemplo');
  await pag.fill('#c_escuela_siglas', 'CE');
  await pag.fill('#c_director_nombre', 'Ana Directora');
  await sig();

  paso('logo: se reduce y se guarda; color principal');
  const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAoAAAAKCAYAAACNMs+9AAAAFUlEQVR42mNkYPhfz0AEYBxVSF+FABJADq8a2xvmAAAAAElFTkSuQmCC', 'base64');
  await pag.setInputFiles('[data-campo=logo_izq] [data-img-file]', { name: 'logo.png', mimeType: 'image/png', buffer: png });
  await pag.waitForFunction(() => document.querySelector('[data-campo=logo_izq] .imgbox img'));
  await pag.fill('#c_color_primario', '#7a1f3d');
  await pag.selectOption('#c_tema', 'Claro');
  await sig();

  paso('país: propone moneda y formatos');
  await pag.selectOption('#c_pais', 'Guatemala');
  assert.equal(await pag.inputValue('#c_moneda_simbolo'), 'Q');
  assert.equal(await pag.inputValue('#c_moneda_codigo'), 'GTQ');
  await sig();

  paso('estructura de niveles y grados');
  await pag.click('[data-est="2"]');
  assert.match(await texto('[data-tabla=grados]'), /9\.º grado/);
  assert.match(await texto('[data-tabla=niveles]'), /Bachillerato/);
  await sig();

  paso('turnos y períodos');
  await pag.selectOption('#c_periodo_tipo', 'Cuatrimestres (4 períodos)');
  assert.match(await texto('[data-tabla=periodos]'), /Cuatrimestre 4/);
  await pag.click('[data-turno="3"]');
  assert.match(await texto('[data-tabla=turnos]'), /Nocturno/);
  await sig();

  paso('dinero: rubros sugeridos y recibo');
  await pag.check('[data-rubro="0"]'); await pag.check('[data-rubro="6"]');
  await pag.fill('#c_recibo_serie', 'R');
  await pag.fill('#c_recibo_formato', '{SERIE}-{AAAA}');
  await sig();
  assert.match(await texto('.asistente'), /\{N\}/, 'el formato sin {N} se rechaza en el paso');
  await pag.fill('#c_recibo_formato', '{SERIE}-{AAAA}-{N}');
  await sig();

  paso('módulos y seguridad');
  await pag.uncheck('[data-campo=modulos_off] input[value=periodos]');
  await sig();
  await pag.fill('#c_seg_inactividad_min', '45');
  await sig();
  assert.match(await texto('.asistente'), /Colegio Ejemplo/);
  assert.match(await texto('.asistente'), /Rubros que se van a crear/);
  await pag.screenshot({ path: '/tmp/cfg-2-resumen.png' });
  await sig();
  await pag.waitForSelector('.asistente', { state: 'detached' });

  paso('la plantilla ya se aplicó: nombre, color, logo, módulo apagado');
  assert.match(await texto('#sideName'), /Colegio Ejemplo/);
  assert.equal(await pag.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue('--brand').trim()), '#7a1f3d');
  assert.ok(await pag.$('#side .brand .logo img'), 'logo en el menú');
  assert.ok(!/Períodos contables/.test(await texto('#nav')), 'módulo apagado no aparece en el menú');
  assert.match(await texto('#nav'), /Rubros/);
  await pag.waitForFunction(() => /Sincronizado/.test(document.querySelector('#sync').textContent));
  await pag.click('#nav [data-ruta="m/rubros"]');
  await pag.waitForFunction(() => /Matrícula/.test(document.querySelector('#view').textContent));
  await pag.screenshot({ path: '/tmp/cfg-3-menu.png' });

  paso('pantalla de configuración: grupos, guardar y bitácora');
  await pag.click('#nav [data-ruta="configuracion"]');
  await pag.waitForSelector('.cfg-nav');
  assert.equal((await pag.$$('.cfg-nav button')).length, 9);
  await pag.fill('#c_escuela_lema', 'Aprender para servir');
  await pag.waitForSelector('.cfg-barra:not(.hidden)');
  assert.match(await texto('.cfg-barra'), /1 cambio sin guardar/);
  await pag.click('.cfg-barra [data-guardar]');
  await pag.waitForSelector('.cfg-barra.hidden', { state: 'attached' });
  await pag.click('[data-historial]');
  await pag.waitForSelector('.modal table');
  assert.match(await texto('.modal'), /Aprender para servir/);
  assert.match(await texto('.modal'), /Asistente de configuración inicial|Asistente/);
  await pag.keyboard.press('Escape');

  paso('tabla: agregar un tipo de permiso y validar un error');
  await pag.click('.cfg-nav [data-g=personal]');
  await pag.waitForSelector('[data-tabla=permisos_tipos]');
  await pag.click('[data-tabla=permisos_tipos] [data-t=agregar]');
  await pag.fill('.modal #f_c_nombre', 'Cita médica');
  await pag.fill('.modal #f_c_limite', '2');
  await pag.click('.modal [data-si]');
  assert.match(await texto('[data-tabla=permisos_tipos]'), /Cita médica/);
  await pag.click('[data-tabla=permisos_tipos] [data-t=agregar]');
  await pag.fill('.modal #f_c_nombre', 'cita médica');
  await pag.click('.modal [data-si]');
  assert.match(await texto('.modal [data-msg]'), /ya existe otra fila/);
  await pag.keyboard.press('Escape');

  paso('roles propios: crear “Secretaría” y usarlo');
  await pag.click('.cfg-nav [data-g=seguridad]');
  await pag.click('[data-tabla=roles_personalizados] [data-t=agregar]');
  await pag.fill('.modal #f_c_nombre', 'Secretaría');
  await pag.selectOption('.modal #f_c_base', 'Consulta');
  await pag.selectOption('.modal select[data-m=proveedores]', 'e');
  await pag.click('.modal [data-si]');
  await pag.click('.cfg-barra [data-guardar]');
  await pag.waitForFunction(() => /Configuración guardada/.test(document.querySelector('#toasts').textContent));
  await pag.click('#nav [data-ruta="usuarios"]');
  await pag.click('[data-nuevo]');
  assert.match(await pag.innerHTML('#u_rol'), /Secretaría/);
  await pag.fill('#u_usuario', 'secretaria'); await pag.fill('#u_nombre', 'Sofía Secretaria'); await pag.selectOption('#u_rol', 'Secretaría'); await pag.fill('#u_clave', 'OtraClave#22');
  await pag.click('.modal [data-si]');
  await pag.waitForFunction(() => /secretaria/.test(document.querySelector('#view').textContent));

  paso('orden del menú y pantalla inicial por rol');
  await pag.click('#nav [data-ruta="configuracion"]');
  await pag.click('.cfg-nav [data-g=modulos]');
  await pag.click('li[data-ruta="m/rubros"] [data-mover="-1"]');
  await pag.click('[data-tabla=inicio_roles] tr:first-child [data-t=editar]');
  await pag.selectOption('.modal #f_c_ruta', 'm/rubros');
  await pag.click('.modal [data-si]');
  await pag.click('.cfg-barra [data-guardar]');
  await pag.waitForFunction(() => /Configuración guardada/.test(document.querySelector('#toasts').textContent));
  const menu = await texto('#nav');
  assert.ok(menu.indexOf('Rubros') < menu.indexOf('Proveedores'), 'el menú sigue el orden elegido');
  await pag.click('#logoutBtn');
  await pag.waitForSelector('#lgForm');
  await pag.fill('[name=usuario]', 'directora'); await pag.fill('[name=clave]', 'ClaveSegura#1');
  await pag.click('#lgForm button');
  await pag.waitForSelector('#app:not(.hidden)');
  await pag.waitForFunction(() => location.hash === '#/m/rubros');

  paso('tema oscuro y formatos de dinero');
  await pag.click('#nav [data-ruta="configuracion"]');
  await pag.click('.cfg-nav [data-g=identidad]');
  await pag.selectOption('#c_tema', 'Oscuro');
  await pag.click('.cfg-barra [data-guardar]');
  await pag.waitForFunction(() => document.documentElement.dataset.tema === 'oscuro');
  await pag.screenshot({ path: '/tmp/cfg-4-oscuro.png' });
  await pag.click('#nav [data-ruta="m/rubros"]');
  await pag.click('[data-nuevo]');
  await pag.fill('#f_nombre', 'Prueba de formato'); await pag.selectOption('#f_tipo', 'Ingreso'); await pag.fill('#f_precio', '1234.5');
  await pag.click('[data-guardar]');
  await pag.waitForFunction(() => /Q1,234\.50/.test(document.querySelector('tbody').textContent));
  await pag.click('#nav [data-ruta="configuracion"]');
  await pag.click('.cfg-nav [data-g=identidad]');
  await pag.selectOption('#c_tema', 'Claro');
  await pag.click('.cfg-barra [data-guardar]');
  await pag.waitForFunction(() => document.documentElement.dataset.tema === 'claro');

  paso('salir y entrar como Secretaría: acceso por módulo');
  await pag.click('#logoutBtn');
  await pag.waitForSelector('#lgForm');
  assert.match(await texto('#loginBox'), /Colegio Ejemplo/, 'la pantalla de acceso lleva el nombre de la escuela');
  await pag.fill('[name=usuario]', 'secretaria'); await pag.fill('[name=clave]', 'OtraClave#22');
  await pag.click('#lgForm button');
  await pag.waitForSelector('#app:not(.hidden)');
  assert.ok(!/Configuración/.test(await texto('#nav')), 'no ve Configuración');
  await pag.click('#nav [data-ruta="m/proveedores"]');
  await pag.waitForSelector('.toolbar');
  assert.equal(await pag.locator('[data-nuevo]').count(), 1, 'puede crear proveedores');
  await pag.evaluate(() => { location.hash = '#/configuracion'; });
  await pag.waitForFunction(() => /No tiene acceso/.test(document.querySelector('#view').textContent));
  await pag.setViewportSize({ width: 390, height: 800 });
  await pag.screenshot({ path: '/tmp/cfg-5-movil.png' });

  paso('cierre por inactividad (reloj simulado)');
  const ctx2 = await navegador.newContext({ viewport: { width: 1100, height: 800 } });
  const pag2 = await ctx2.newPage();
  await pag2.clock.install({ time: Date.now() });
  await pag2.goto(`http://localhost:${PUERTO}/`);
  await pag2.waitForSelector('#lgForm');
  await pag2.fill('[name=usuario]', 'directora'); await pag2.fill('[name=clave]', 'ClaveSegura#1');
  await pag2.click('#lgForm button');
  await pag2.waitForSelector('#app:not(.hidden)');
  await pag2.clock.runFor(30 * 60000);
  assert.ok(await pag2.locator('#app:not(.hidden)').count(), 'a los 30 min (límite 45) sigue dentro');
  await pag2.clock.runFor(16 * 60000);
  await pag2.waitForSelector('#lgForm');
  assert.match(await pag2.textContent('#loginBox'), /inactividad/);

  assert.deepEqual(errores.filter((e) => !/Failed to load resource|net::ERR/.test(e)), [], 'sin errores en consola');
  console.log('\nPRUEBA DE HUMO DE CONFIGURACIÓN: OK');
} catch (e) {
  await pag.screenshot({ path: '/tmp/cfg-error.png', fullPage: false }).catch(() => {});
  console.error('\nFALLÓ:', e.message, '\nErrores de consola:', errores);
  process.exitCode = 1;
} finally {
  await navegador.close(); srv.kill();
}
