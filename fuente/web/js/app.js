// Arranque: pantallas de acceso, estructura general, enrutador y sincronización.
import { MODULOS } from './compartido/esquema.js';
import { defMod, itemsMenu, vistaDe } from './registro.js';
import { Almacen, AdaptadorIDB, AdaptadorMemoria, Datos } from './almacen.js';
import { crearApi, ErrorApi, ErrorRed } from './api.js';
import { Sincronizador } from './sincronizacion.js';
import { Sesion } from './sesion.js';
import { renderLista } from './motor.js';
import { $, $$, esc, toast, bus, icono, confirmar } from './util.js';
import { pintarMenu, marcarActiva, montarTurno, montarBuscador, montarCampana, montarReloj } from './marco.js';
import { Plantilla } from './plantilla.js';
import { pintarInsignia, abrirNovedades } from './novedades.js';
import './vistas.js';
import './vistas-config.js';
import { sugerirAsistente } from './asistente.js';
import './vistas-inicio.js';
import './vistas-docentes.js';
import './vistas-permisos.js';
import './vistas-asistencia.js';
import './vistas-carga.js';
import './vistas-horario.js';
import './vistas-aulas.js';
import './vistas-suplencias.js';
import './vistas-comisiones.js';
import './vistas-calendario.js';
import './vistas-entregas.js';
import './vistas-estadisticas.js';
import './vistas-calculadoras.js';
import './vistas-reportes.js';

for (const k of Object.keys(MODULOS)) defMod(MODULOS[k]);

const alm = new Almacen(typeof indexedDB !== 'undefined' ? new AdaptadorIDB() : new AdaptadorMemoria());
const api = crearApi({ url: () => Sesion.url(), token: () => Sesion.token(), disp: () => Sesion.disp() });
const sync = new Sincronizador({ almacen: alm, api, getAnio: () => Sesion.anio(), alSesionVencida: (m) => pantallaAcceso(m || 'Su sesión venció. Inicie sesión de nuevo.') });
const app = {
  esquema: MODULOS, alm, api, sync,
  datos: new Datos(alm, () => Sesion.anio()),
  anio: () => Sesion.anio(),
  puede: (c, a) => Sesion.puede(c, a),
  perfil: () => Sesion.perfil(),
  url: () => Sesion.url(),
  async actualizarPerfil(cambios) { const p = { ...Sesion.perfil(), ...cambios }; Sesion.guardar(p); armarMarco(); },
  async cambiarClave(actual, nueva) { const r = await api('cuenta.cambiarClave', { actual, nueva }); Sesion.guardar(r); },
};
let limpieza = null, campana = null;

// ---------------------------------------------------------------- acceso
const ORDEN = ['Principal', 'Personal', 'Académico', 'Agenda', 'Análisis', 'Catálogos', 'Administración', 'Cuenta'];
const urlCorta = (u) => (u.length > 46 ? u.slice(0, 30) + '…' + u.slice(-12) : u);

function cajaAcceso(html) {
  $('#app').classList.add('hidden');
  const l = $('#login'); l.classList.remove('hidden');
  $('#loginBox').innerHTML = `<div class="logo">${icono('escuela')}</div>${html}`;
  return $('#loginBox');
}

function formConexion(caja, aviso) {
  caja.innerHTML += `<form id="cxForm" class="stack" style="margin-top:12px"><label class="f">Dirección del servidor (termina en /exec)
      <input class="i" name="url" value="${esc(Sesion.url())}" placeholder="https://script.google.com/macros/s/…/exec" autocomplete="off"></label>
    <button class="btn primary" style="justify-content:center;padding:10px">Guardar y conectar</button></form>`;
  $('#cxForm', caja).onsubmit = (e) => { e.preventDefault(); Sesion.setUrl(e.target.url.value); pantallaAcceso(); };
}

async function pantallaAcceso(aviso = '') {
  limpiarSesionUI();
  const url = Sesion.url();
  let caja = cajaAcceso(`<h2>Sistema Escolar</h2><p>${esc(aviso || 'Gestión administrativa y contable')}</p><div class="small muted center" data-estado>Conectando…</div>`);
  if (!url) {
    caja.innerHTML = `<div class="logo">${icono('escuela')}</div><h2>Sistema Escolar</h2><p>Primero indique la dirección del servidor.</p><div class="alert info small">Es la dirección que le dio Google al publicar el servidor (ver la guía de instalación). Solo se hace una vez por equipo.</div>`;
    return formConexion(caja);
  }
  let info;
  try { info = await api('ping'); } catch (e) {
    caja.innerHTML = `<div class="logo">${icono('escuela')}</div><h2>Sistema Escolar</h2><p>No se pudo conectar</p><div class="alert warn small">${esc(e.message)}</div>
      <div class="row" style="margin-top:12px"><button class="btn primary" data-reintentar>Reintentar</button></div>`;
    $('[data-reintentar]', caja).onclick = () => pantallaAcceso(aviso);
    return formConexion(caja);
  }
  const pie = `<div class="small muted center" style="margin-top:12px">Servidor: ${esc(urlCorta(url))} · <a href="#" data-cambiar>cambiar</a><br>Versión ${esc(document.querySelector('meta[name=app-version]').content)}</div>`;
  const alPie = () => { const c = $('[data-cambiar]', $('#loginBox')); if (c) c.onclick = (e) => { e.preventDefault(); Sesion.setUrl(''); pantallaAcceso(); }; };
  if (!info.instalado) {
    caja.innerHTML = `<div class="logo">${icono('escuela')}</div><h2>Servidor sin instalar</h2><p>El servidor existe pero falta ejecutar la instalación.</p><div class="alert warn small">En Apps Script ejecute la función <b>instalar</b> (guía de instalación, paso 5) y vuelva a intentar.</div>${pie}`;
    return alPie();
  }
  if (!info.configurado) return formSetup(caja, pie, alPie);
  caja.innerHTML = `<div class="logo">${icono('escuela')}</div><h2>Sistema Escolar</h2><p>${esc(aviso || 'Ingrese con su usuario y contraseña')}</p>
    <form id="lgForm" class="stack"><label class="f">Usuario<input class="i" name="usuario" autocomplete="username" autocapitalize="none" required></label>
    <label class="f">Contraseña<input class="i" name="clave" type="password" autocomplete="current-password" required></label>
    <button class="btn primary" style="justify-content:center;padding:10px">Ingresar</button><div class="small center" data-msg style="color:var(--bad);min-height:18px"></div>
    <div class="small center"><a href="#" data-olvide>¿Olvidó su contraseña?</a></div></form>${pie}`;
  alPie();
  const f = $('#lgForm', caja); f.usuario.focus();
  $('[data-olvide]', f).onclick = (e) => { e.preventDefault(); formRecuperar(caja, pie, alPie, f.usuario.value, aviso); };
  f.onsubmit = async (e) => {
    e.preventDefault();
    const btn = $('button', f), msg = $('[data-msg]', f);
    btn.disabled = true; msg.textContent = '';
    try { await entrar(await api('login', { usuario: f.usuario.value, clave: f.clave.value })); }
    catch (err) { msg.textContent = err.message; btn.disabled = false; f.clave.value = ''; f.clave.focus(); }
  };
}

// «Olvidé mi contraseña»: pide un código al correo del usuario y con él fija una contraseña nueva.
function formRecuperar(caja, pie, alPie, usuario, aviso) {
  caja.innerHTML = `<div class="logo">${icono('escuela')}</div><h2>Recuperar contraseña</h2><p>Le enviamos un código a su correo</p>
    <form id="rcForm" class="stack"><label class="f">Usuario o correo<input class="i" name="usuario" value="${esc(usuario || '')}" autocomplete="username" autocapitalize="none" required></label>
    <button type="button" class="btn" data-pedir style="justify-content:center">Enviarme el código</button>
    <div class="small center" data-info style="min-height:18px"></div>
    <label class="f">Código de 8 dígitos<input class="i" name="codigo" inputmode="numeric" autocomplete="one-time-code" maxlength="12" placeholder="12345678"></label>
    <div class="grid g2"><label class="f">Contraseña nueva (mín. 8)<input class="i" name="nueva" type="password" autocomplete="new-password" required></label>
    <label class="f">Repetir<input class="i" name="nueva2" type="password" autocomplete="new-password" required></label></div>
    <button class="btn primary" style="justify-content:center;padding:10px">Cambiar contraseña</button><div class="small center" data-msg style="color:var(--bad);min-height:18px"></div>
    <div class="small center"><a href="#" data-volver>Volver a ingresar</a></div></form>${pie}`;
  alPie();
  const f = $('#rcForm', caja), msg = $('[data-msg]', f), info = $('[data-info]', f), pedir = $('[data-pedir]', f);
  $('[data-volver]', f).onclick = (e) => { e.preventDefault(); pantallaAcceso(aviso); };
  let espera = null;
  const contar = (seg) => {
    clearInterval(espera); pedir.disabled = true;
    const t = Date.now() + seg * 1000;
    const pinta = () => { const r = Math.ceil((t - Date.now()) / 1000); if (r <= 0) { clearInterval(espera); pedir.disabled = false; pedir.textContent = 'Enviarme otro código'; } else pedir.textContent = `Pedir otro código en ${r} s`; };
    pinta(); espera = setInterval(pinta, 500);
  };
  pedir.onclick = async () => {
    msg.textContent = ''; info.textContent = '';
    if (!f.usuario.value.trim()) { msg.textContent = 'Escriba su usuario o su correo.'; return; }
    pedir.disabled = true;
    try { const r = await api('clave.recuperar', { usuario: f.usuario.value }); info.textContent = r.mensaje; contar(r.espera || 60); f.codigo.focus(); }
    catch (err) { msg.textContent = err.message; pedir.disabled = false; }
  };
  f.onsubmit = async (e) => {
    e.preventDefault();
    msg.textContent = '';
    if (!f.codigo.value.trim()) { msg.textContent = 'Escriba el código que llegó a su correo.'; return; }
    if (f.nueva.value !== f.nueva2.value) { msg.textContent = 'Las contraseñas no coinciden.'; return; }
    const btn = $('button:not([data-pedir])', f); btn.disabled = true;
    try { await api('clave.restablecer', { usuario: f.usuario.value, codigo: f.codigo.value, nueva: f.nueva.value }); clearInterval(espera); pantallaAcceso('Contraseña cambiada. Ya puede ingresar.'); }
    catch (err) { msg.textContent = err.message; btn.disabled = false; }
  };
}

function formSetup(caja, pie, alPie) {
  caja.innerHTML = `<div class="logo">${icono('escuela')}</div><h2>Primera vez</h2><p>Cree el usuario Director del sistema</p>
    <form id="suForm" class="stack"><div class="alert info small">El <b>código de instalación</b> aparece en Apps Script, en el registro de ejecución de <b>instalar</b> (o ejecute <b>mostrarCodigoInstalacion</b>).</div>
    <label class="f">Código de instalación<input class="i" name="codigo" placeholder="XXXX-XXXX" autocomplete="off" required></label>
    <label class="f">Nombre completo<input class="i" name="nombre" autocomplete="name" required></label>
    <div class="grid g2"><label class="f">Usuario<input class="i" name="usuario" placeholder="ej. director" autocapitalize="none" autocomplete="username" required></label>
    <label class="f">Cargo<input class="i" name="cargo" placeholder="Director(a)"></label></div>
    <label class="f">Correo (para recuperar la contraseña)<input class="i" name="correo" type="email" autocomplete="email" placeholder="director@escuela.edu.sv"></label>
    <div class="grid g2"><label class="f">Contraseña (mín. 8)<input class="i" name="clave" type="password" autocomplete="new-password" required></label>
    <label class="f">Repetir<input class="i" name="clave2" type="password" autocomplete="new-password" required></label></div>
    <button class="btn primary" style="justify-content:center;padding:10px">Crear Director</button><div class="small center" data-msg style="color:var(--bad);min-height:18px"></div></form>${pie}`;
  alPie();
  const f = $('#suForm', caja);
  f.onsubmit = async (e) => {
    e.preventDefault();
    const msg = $('[data-msg]', f);
    if (f.clave.value !== f.clave2.value) { msg.textContent = 'Las contraseñas no coinciden.'; return; }
    const btn = $('button', f); btn.disabled = true; msg.textContent = '';
    try { await entrar(await api('setup', { codigo: f.codigo.value, nombre: f.nombre.value, usuario: f.usuario.value, cargo: f.cargo.value, correo: f.correo.value, clave: f.clave.value })); }
    catch (err) { msg.textContent = err.message; btn.disabled = false; }
  };
}

async function entrar(perfil) {
  const ultimo = Sesion.ultimoUsuario();
  if (ultimo && ultimo !== perfil.usuario.id) await alm.limpiar();   // otra persona en este equipo: no heredar datos
  Sesion.guardar(perfil);
  $('#login').classList.add('hidden');
  armarMarco();
  sync.iniciar();
  if (!location.hash || location.hash === '#/') location.hash = '#/' + Plantilla.rutaInicial(perfil.usuario.rol, (r) => itemsMenu().filter(visible).some((i) => i.ruta === r)); else render();
}

// Vuelve a pedir el perfil (configuración y permisos vigentes); solo repinta si algo cambió.
async function refrescarPerfil() {
  try {
    const viejo = Sesion.perfil();
    const r = await api('sesion');
    Sesion.guardar(r);
    if (JSON.stringify([viejo.config, viejo.permisos, viejo.usuario.rol]) !== JSON.stringify([r.config, r.permisos, r.usuario.rol])) { armarMarco(); render(); }
  } catch { /* sin conexión o sesión vencida: lo resuelve la sincronización */ }
}

async function cerrarPorInactividad() {
  Plantilla.detener();
  try { if (sync.estado.fase !== 'offline') await sync.ejecutar(); } catch { /* sin conexión */ }
  sync.detener(); Sesion.cerrar();   // los cambios sin enviar se quedan en este equipo para la próxima vez
  location.hash = '';
  pantallaAcceso('Su sesión se cerró por inactividad. Los cambios pendientes de este equipo se conservan.');
}

async function salir() {
  if (sync.estado.fase !== 'offline') await sync.ejecutar();
  const n = (await alm.cola()).length;
  if (n && !(await confirmar(`Hay ${n} cambio(s) sin sincronizar en este equipo. Si sale ahora se perderán.`, { si: 'Salir y perderlos', peligro: true }))) return;
  sync.detener();
  await alm.limpiar();
  Sesion.cerrar(); Sesion.olvidarUltimo();
  location.hash = '';
  pantallaAcceso();
}

function limpiarSesionUI() {
  Plantilla.detener();
  if (limpieza) { limpieza(); limpieza = null; }
  sync.detener();
}

// ---------------------------------------------------------------- marco
function visible(it) {
  if (it.modulo) return Sesion.puede(it.modulo, 'leer');
  return !it.roles || it.roles.includes(Sesion.rol());
}
const rutaActual = () => { const r = location.hash.replace(/^#\/?/, '') || 'inicio'; return r.startsWith('m/') ? r : r.split('/')[0]; };

function armarMarco() {
  const p = Sesion.perfil();
  $('#app').classList.remove('hidden');
  Plantilla.aplicar(p.config);   // colores, tema, logo, formatos, roles propios y módulos apagados de esta escuela
  Plantilla.vigilar(Plantilla.tipada().seg_inactividad_min, cerrarPorInactividad);
  $('#sideName').textContent = p.config.escuela_nombre;
  const items = Plantilla.ordenar(itemsMenu().filter(visible));
  const secciones = ORDEN.map((sec) => ({ nombre: sec === 'Principal' ? '' : sec, items: items.filter((i) => i.seccion === sec).sort((a, b) => (a.orden || 50) - (b.orden || 50)) })).filter((x) => x.items.length);
  pintarMenu(secciones, rutaActual());
  $$('#nav button[data-ruta]').forEach((b) => { b.onclick = () => { location.hash = '#/' + b.dataset.ruta; $('#side').classList.remove('open'); }; });
  $('#gq').placeholder = (Sesion.puede('expedientes', 'leer') ? 'Buscar docente por nombre, NIP o DUI' : 'Buscar docente por nombre o NIP') + '  (Ctrl+K)';
  const ys = $('#yearSel');
  ys.innerHTML = p.anios.map((a) => `<option ${a === Sesion.anio() ? 'selected' : ''}>${a}</option>`).join('');
  ys.onchange = () => { Sesion.setAnio(Number(ys.value)); render(); sync.pedir(0); };
  $('#uAv').textContent = p.usuario.nombre.split(/\s+/).map((x) => x[0]).slice(0, 2).join('').toUpperCase();
  $('#uName').textContent = p.usuario.nombre;
  $('#uRole').textContent = p.usuario.rol;
  $('#sideFoot').textContent = 'Versión ' + document.querySelector('meta[name=app-version]').content;
  pintarEstado(sync.estado);
  if (campana) campana.refrescar();
  sugerirAsistente(app);   // primera vez: ofrece el asistente de configuración al Director
  pintarInsignia();
}

function pintarEstado(e) {
  const el = $('#sync'); if (!el) return;
  const txt = { ok: 'Sincronizado', sync: 'Sincronizando…', offline: 'Sin conexión', error: 'Error de sincronización', sesion: 'Sesión vencida', inactivo: '' }[e.fase] || '';
  el.className = e.fase === 'sync' ? 'busy' : e.fase === 'ok' ? '' : e.fase === 'offline' ? 'local' : 'err';
  $('span', el).textContent = txt + (e.pendientes ? ` · ${e.pendientes} pendiente${e.pendientes > 1 ? 's' : ''}` : '');
  el.title = e.mensaje || txt;
  const b = $('#banner');
  if (e.fase === 'offline') { b.textContent = 'Sin conexión. Puede seguir trabajando: sus cambios se guardan en este equipo y se enviarán solos al volver internet.'; b.classList.remove('hidden'); }
  else if (e.fase === 'error') { b.textContent = 'No se pudo sincronizar: ' + e.mensaje; b.classList.remove('hidden'); }
  else b.classList.add('hidden');
}

// ---------------------------------------------------------------- enrutador
async function render() {
  if (!Sesion.perfil() || $('#app').classList.contains('hidden')) return;
  if (limpieza) { limpieza(); limpieza = null; }
  const r = location.hash.replace(/^#\/?/, '') || 'inicio';
  const [ruta, ...partes] = r.split('/');   // una pantalla puede recibir parámetros: #/expediente/<id>
  const vista = $('#view');
  vista.innerHTML = '';
  const cont = document.createElement('div');   // contenedor nuevo por pantalla: no se acumulan eventos de pantallas anteriores
  vista.appendChild(cont);
  let titulo = 'Inicio', fn = null;
  if (r.startsWith('m/')) {
    const mod = MODULOS[r.slice(2)];
    if (mod && !mod.soloServidor && Sesion.puede(mod.clave, 'leer')) { titulo = mod.titulo; fn = () => renderLista(app, mod, cont); }
  } else {
    const v = vistaDe(ruta);
    if (v && (!v.roles || v.roles.includes(Sesion.rol())) && (!v.modulo || Sesion.puede(v.modulo, 'leer'))) { titulo = v.titulo; fn = () => v.render(cont, app, partes); }
  }
  $('#vTitle').textContent = titulo;
  marcarActiva(r.startsWith('m/') ? r : ruta);
  if (!fn) { cont.innerHTML = '<div class="alert warn">No tiene acceso a esta sección o no existe.</div>'; return; }
  try { limpieza = (await fn()) || null; }
  catch (e) { console.error(e); cont.innerHTML = `<div class="alert bad">No se pudo mostrar esta pantalla: ${esc(e.message)}</div>`; }
}

// ---------------------------------------------------------------- arranque
async function arrancar() {
  Plantilla.marcaGuardada();   // antes de iniciar sesión: nombre y colores de la última vez en este equipo
  if (!Sesion.url()) {
    try { const c = await (await fetch('config.json', { cache: 'no-store' })).json(); if (c.urlServidor) Sesion.setUrl(c.urlServidor); } catch { /* sin config.json */ }
  }
  window.addEventListener('hashchange', render);
  bus.on('estado', pintarEstado);
  bus.on('rechazos', (r) => toast(r.rechazos ? `${r.rechazos} cambio(s) no se guardaron. Vea Mi cuenta.` : `Se conservó el valor del servidor en ${r.conflictos} campo(s) que otra persona cambió antes. Vea Mi cuenta.`, 'err', 9000));
  $('#menuBtn').onclick = () => $('#side').classList.toggle('open');
  $('#logoutBtn').onclick = salir;
  montarTurno(); montarReloj();
  campana = montarCampana(app);
  montarBuscador(app, () => itemsMenu().filter(visible).map((i) => ({ ruta: i.ruta, titulo: i.titulo, seccion: i.seccion })));
  bus.on('turno', () => render());
  $('#newBtn').onclick = abrirNovedades;
  $('#side').addEventListener('click', (e) => { if (e.target.closest('#nav button')) $('#side').classList.remove('open'); });

  if (Sesion.perfil() && !Sesion.vencida()) {          // sesión guardada: entra aunque no haya internet
    $('#login').classList.add('hidden');
    armarMarco(); sync.iniciar(); render(); refrescarPerfil();
  } else pantallaAcceso(Sesion.perfil() ? 'Su sesión venció. Inicie sesión de nuevo.' : '');

  if ('serviceWorker' in navigator && location.protocol !== 'file:') {
    let controlado = !!navigator.serviceWorker.controller;
    navigator.serviceWorker.addEventListener('controllerchange', () => { if (controlado) avisoActualizar(); else controlado = true; });
    navigator.serviceWorker.register('sw.js', { updateViaCache: 'none' }).then((reg) => {
      // Buscar versión nueva al abrir, al volver a la pestaña, al volver internet y cada 5 minutos.
      const buscar = () => reg.update().catch(() => {});
      document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') buscar(); });
      window.addEventListener('online', buscar);
      setInterval(buscar, 5 * 60 * 1000);
    }).catch(() => {});
  }
}

// Aviso fijo (no desaparece solo) cuando ya hay una versión nueva lista. Recargar es seguro: los cambios pendientes quedan guardados en el equipo.
function avisoActualizar() {
  if ($('#updBar')) return;
  const b = document.createElement('div');
  b.id = 'updBar'; b.setAttribute('role', 'alert');
  b.innerHTML = '<span>Hay una versión nueva del sistema.</span><button class="btn sm primary" type="button">Actualizar ahora</button>';
  $('button', b).onclick = () => location.reload();
  document.body.appendChild(b);
}
arrancar();
