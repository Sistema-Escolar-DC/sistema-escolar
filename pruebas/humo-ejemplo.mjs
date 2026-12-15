// Humo de interfaz: estados vacíos útiles, datos de ejemplo y que cada pantalla del menú abra sin errores.
// Uso: npm run build && node pruebas/humo-ejemplo.mjs   (requiere Playwright)
import { spawn } from 'node:child_process';
import { createRequire } from 'node:module';
import assert from 'node:assert/strict';
const { chromium } = createRequire(process.env.PLAYWRIGHT_DIR || '/opt/node-tools/')('playwright');

const PUERTO = 8801;
const srv = spawn('node', ['herramientas/dev-servidor.mjs', '--demo'], { env: { ...process.env, PORT: String(PUERTO) } });
await new Promise((r) => setTimeout(r, 1500));
const navegador = await chromium.launch();
const pag = await (await navegador.newContext({ viewport: { width: 1280, height: 800 } })).newPage();
const errores = [];
pag.on('pageerror', (e) => errores.push('pageerror: ' + e.message));
pag.on('console', (m) => { if (m.type() === 'error') errores.push('console: ' + m.text()); });
const ir = (ruta) => pag.evaluate((r) => { location.hash = '#/' + r; }, ruta).then(() => pag.waitForTimeout(500));
const gigantes = () => pag.evaluate(() => [...document.querySelectorAll('#view svg')].filter((s) => s.getBoundingClientRect().width > 100).length);
const paso = (t) => console.log('·', t);
let codigo = 0;
try {
  await pag.goto(`http://localhost:${PUERTO}/`);
  await pag.fill('[name=usuario]', 'director'); await pag.fill('[name=clave]', 'Demo12345');
  await pag.click('#login button');
  await pag.waitForSelector('#app:not(.hidden)');
  if (await pag.locator('[data-omitir]').count()) await pag.click('[data-omitir]');

  paso('sin docentes: Registrar permisos explica qué hacer y el ícono tiene tamaño normal');
  await ir('permisos');
  assert.match(await pag.textContent('#pmain'), /Aún no hay docentes registrados/);
  assert.equal(await gigantes(), 0);
  assert.equal(await pag.locator('#pmain a[href="#/docentes"]').count(), 1);
  paso('sin docentes: Llegadas tardías no falla');
  await ir('asistencia');
  assert.match(await pag.textContent('#abody'), /No hay docentes con plaza activa/);
  assert.deepEqual(errores, []);

  paso('cargar datos de ejemplo desde Registrar permisos');
  await ir('permisos');
  await pag.click('[data-ej=cargar]'); await pag.click('.modal [data-si]');
  await pag.waitForFunction(() => document.querySelectorAll('#plist .d').length === 8, null, { timeout: 15000 });
  paso('registrar un permiso de punta a punta');
  await pag.click('#plist .d:has-text("Marta Elena")');
  await pag.waitForSelector('#prows .pr');
  await pag.fill('#prows [data-f="dias"]', '1');
  await pag.fill('#prows [data-f="obs"]', 'Prueba de humo');
  await pag.click('[data-a="save"]');
  await pag.waitForSelector('#psaved tr[data-pid]');
  assert.match(await pag.textContent('#psaved'), /Prueba de humo/);

  paso('horario automático con la carga de ejemplo');
  await ir('horario');
  await pag.click('[data-gen]'); await pag.waitForSelector('.modal [data-aplicar]:not([disabled])', { timeout: 15000 });
  await pag.click('.modal [data-aplicar]');
  await pag.waitForTimeout(1500);

  paso('todas las pantallas abren sin errores y sin íconos gigantes');
  const rutas = await pag.$$eval('#nav [data-ruta]', (b) => b.map((x) => x.dataset.ruta));
  assert.ok(rutas.length >= 30, 'rutas: ' + rutas.length);
  for (const r of rutas) {
    errores.length = 0;
    await ir(r);
    assert.ok((await pag.textContent('#view')).trim().length > 20, r + ' quedó vacía');
    assert.equal(await gigantes() > 0 && r !== 'estadisticas', false, r + ' tiene un ícono gigante');
    assert.deepEqual(errores, [], r);
  }

  paso('quitar los datos de ejemplo');
  await ir('docentes');
  await pag.click('[data-ej=quitar]'); await pag.click('.modal [data-si]');
  await pag.waitForFunction(() => /Aún no hay docentes/.test(document.querySelector('#dtb').textContent), null, { timeout: 20000 });
  await pag.waitForTimeout(500);
  assert.deepEqual(errores, []);
  console.log('OK');
} catch (e) { console.error(e); await pag.screenshot({ path: '/tmp/humo-ejemplo-fallo.png' }); codigo = 1; }
await navegador.close(); srv.kill();
process.exit(codigo);
