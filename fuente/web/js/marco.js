// Marco de la aplicación: menú lateral desplegable, selector de turno, buscador global (Ctrl+K),
// campana de avisos con franja de entregas, reloj y cierre de sesión por inactividad.
import { $, $$, esc, bus, icono, debounce, hoyISO, formatoFecha } from './util.js';
import { Sesion } from './sesion.js';
import { normalizar } from './compartido/comun.js';
import { plazasDe, alertasPersonal, fechaLarga, DIAS_NOMBRE } from './compartido/reglas-personal.js';
import { buscarGlobal } from './compartido/busqueda.js';
import { notificaciones } from './compartido/reglas-agenda.js';
import { cargarAgenda } from './vistas-calendario.js';

// ---------------------------------------------------------------- menú desplegable
// secciones: [{ nombre, items: [{ ruta, titulo, icono }] }]. La primera sección sin nombre se muestra suelta.
export function pintarMenu(secciones, activa) {
  const guardado = Sesion.menuAbierto();
  const abiertas = new Set(guardado || []);
  const delActiva = (s) => s.items.some((i) => i.ruta === activa);
  if (guardado === null) secciones.forEach((s) => { if (s.nombre && delActiva(s)) abiertas.add(s.nombre); });
  const btn = (i) => `<button data-ruta="${esc(i.ruta)}" class="${i.ruta === activa ? 'on' : ''}">${icono(i.icono || 'etiqueta')}<span>${esc(i.titulo)}</span></button>`;
  $('#nav').innerHTML = secciones.map((s, n) => {
    if (!s.nombre) return `<div class="nsuelto">${s.items.map(btn).join('')}</div>`;
    const abierta = abiertas.has(s.nombre);
    return `<div class="ngrp ${abierta ? 'open' : ''} ${delActiva(s) && !abierta ? 'hasOn' : ''}" data-sec="${esc(s.nombre)}">
      <button class="nsec" aria-expanded="${abierta}" aria-controls="nitems${n}"><span>${esc(s.nombre)}</span><span class="chev" aria-hidden="true">›</span></button>
      <div class="nitems" id="nitems${n}">${s.items.map(btn).join('')}</div></div>`;
  }).join('');
  $$('#nav .nsec').forEach((b) => {
    b.onclick = () => {
      const g = b.parentElement, abre = !g.classList.contains('open');
      g.classList.toggle('open', abre);
      b.setAttribute('aria-expanded', String(abre));
      g.classList.toggle('hasOn', !abre && !!$('button.on', g));
      Sesion.setMenuAbierto($$('#nav .ngrp.open').map((x) => x.dataset.sec));
    };
  });
}

// Marca la opción activa y abre su sección (sin tocar las demás).
export function marcarActiva(ruta) {
  $$('#nav button[data-ruta]').forEach((b) => b.classList.toggle('on', b.dataset.ruta === ruta));
  const on = $('#nav button[data-ruta].on');
  const g = on && on.closest('.ngrp');
  if (g && !g.classList.contains('open')) {
    g.classList.add('open'); $('.nsec', g).setAttribute('aria-expanded', 'true');
    Sesion.setMenuAbierto($$('#nav .ngrp.open').map((x) => x.dataset.sec));
  }
  $$('#nav .ngrp').forEach((x) => x.classList.toggle('hasOn', !x.classList.contains('open') && !!$('button.on', x)));
}

// ---------------------------------------------------------------- turno
export function montarTurno() {
  const pintar = () => $$('#turnoSw button').forEach((b) => { const on = b.dataset.t === Sesion.turno(); b.classList.toggle('on', on); b.setAttribute('aria-pressed', String(on)); });
  $$('#turnoSw button').forEach((b) => { b.onclick = () => { if (Sesion.turno() === b.dataset.t) return; Sesion.setTurno(b.dataset.t); pintar(); bus.emit('turno', b.dataset.t); }; });
  pintar();
}

// ---------------------------------------------------------------- buscador global (Ctrl+K)
let cacheBusqueda = { t: 0, docentes: [], plazas: [], dui: new Map() };
async function datosBusqueda(app) {
  if (Date.now() - cacheBusqueda.t < 3000) return cacheBusqueda;
  const L = (c) => (app.puede(c, 'leer') ? app.datos.lista(c) : Promise.resolve([]));
  const [docentes, plazas, exps] = await Promise.all([L('docentes'), L('plazas'), L('expedientes')]);
  cacheBusqueda = { t: Date.now(), docentes, plazas, dui: new Map(exps.map((e) => [e.docente, e.dui || ''])) };
  return cacheBusqueda;
}

export function montarBuscador(app, pantallas) {
  const gq = $('#gq'), gr = $('#gres');
  let res = [], sel = 0;
  const cerrar = () => gr.classList.add('hidden');
  const abrir = (i) => {
    const r = res[i]; if (!r) return;
    cerrar(); gq.value = ''; gq.blur();
    if (r.tipo === 'pantalla') { location.hash = '#/' + r.ruta; return; }
    if (app.puede('expedientes', 'leer')) location.hash = '#/expediente/' + r.id;
    else { const ya = location.hash === '#/docentes'; Sesion.setBusqueda(r.titulo); location.hash = '#/docentes'; if (ya) bus.emit('turno', Sesion.turno()); }   // si ya está en Docentes, se vuelve a dibujar
  };
  const marcar = () => $$('.it', gr).forEach((el, i) => el.classList.toggle('sel', i === sel));
  const correr = async () => {
    const q = gq.value;
    if (normalizar(q).length < 2) return cerrar();
    const d = await datosBusqueda(app);
    res = buscarGlobal(q, { ...d, pantallas: pantallas(), turno: Sesion.turno() });
    sel = 0;
    const etq = (t) => `<span class="tag ${t === 'Matutino' ? 'mat' : 'ves'}">${t === 'Matutino' ? 'Mat.' : 'Vesp.'}</span>`;
    gr.innerHTML = res.length ? res.map((r, i) => `<div class="it ${i === 0 ? 'sel' : ''}" data-i="${i}" role="option">
        <div><div class="b">${esc(r.titulo)}${r.inactivo ? ' <span class="tag off">Deshabilitado</span>' : ''}</div><div class="small muted">${r.tipo === 'pantalla' ? 'Ir a · ' : ''}${esc(r.sub)}</div></div>
        <div class="row" style="gap:4px;flex-wrap:nowrap">${(r.turnos || []).map(etq).join('')}</div></div>`).join('')
      : '<div class="it muted">Sin resultados.</div>';
    gr.classList.remove('hidden');
    $$('.it[data-i]', gr).forEach((el) => { el.onmousedown = (e) => { e.preventDefault(); abrir(Number(el.dataset.i)); }; });
  };
  gq.addEventListener('input', debounce(correr, 120));
  gq.addEventListener('keydown', (e) => {
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); if (!res.length) return; sel = (sel + (e.key === 'ArrowDown' ? 1 : res.length - 1)) % res.length; marcar(); }
    else if (e.key === 'Enter') { e.preventDefault(); abrir(sel); }
    else if (e.key === 'Escape') { gq.value = ''; cerrar(); gq.blur(); }
  });
  gq.addEventListener('blur', () => setTimeout(cerrar, 120));
  gq.addEventListener('focus', () => { if (normalizar(gq.value).length >= 2) correr(); });
  document.addEventListener('keydown', (e) => {
    if ((e.ctrlKey || e.metaKey) && !e.shiftKey && !e.altKey && e.key.toLowerCase() === 'k') { e.preventDefault(); if ($('#app').classList.contains('hidden')) return; gq.focus(); gq.select(); }
  });
}

// ---------------------------------------------------------------- campana y franja de entregas
export function montarCampana(app) {
  const btn = $('#bell'), panel = $('#bellPanel'), franja = $('#dlbar');
  let items = [], vivo = true;
  const IC = { entrega: 'libro', aviso: 'campana', evento: 'calendario', personal: 'docentes' };
  const pintarPanel = () => {
    panel.innerHTML = items.length ? `<div class="bhead">Avisos de hoy</div>` + items.slice(0, 15).map((x, i) => `<button class="bit ${x.nivel}" data-i="${i}">${icono(IC[x.tipo] || 'campana')}<span><b>${esc(x.texto)}</b>${x.detalle ? `<span class="small muted"> · ${esc(x.detalle)}</span>` : ''}</span></button>`).join('')
      : '<div class="bhead">Avisos de hoy</div><div class="bvacio">Todo en orden: no hay entregas por vencer ni alertas críticas.</div>';
    $$('.bit', panel).forEach((b) => { b.onclick = () => { panel.classList.add('hidden'); location.hash = '#/' + items[Number(b.dataset.i)].ruta; }; });
  };
  const refrescar = async () => {
    if (!vivo || $('#app').classList.contains('hidden')) return;
    if (!app.puede('docentes', 'leer')) { btn.classList.add('hidden'); return; }
    btn.classList.remove('hidden');
    let D;
    try { D = await cargarAgenda(app); } catch { return; }
    const hoy = hoyISO(), turno = Sesion.turno();
    let alertas = [];
    if (app.puede('expedientes', 'leer') || app.puede('permisos', 'leer')) {
      alertas = alertasPersonal({ hoy, docentes: D.docentes, plazas: D.plazas, permisos: D.permisos, asistencias: D.asistencia, tipos: D.tipos, expedientes: D.expedientes, items: D.items, cfg: D.cfg, anio: app.anio() })
        .filter((a) => !turno || plazasDe(D.plazas, a.docente, true).some((p) => p.turno === turno));
    }
    items = notificaciones({ hoy, turno, entregas: D.entregas, estados: D.estados, docentes: D.docentes, plazas: D.plazas, avisos: D.avisos, eventos: D.eventos, alertas });
    const n = items.filter((x) => x.nivel !== 'ok').length;
    const b = $('.badge', btn); b.textContent = n > 99 ? '99+' : String(n); b.classList.toggle('hidden', !n);
    btn.setAttribute('aria-label', n ? `Avisos: ${n} requieren atención` : 'Avisos');
    pintarPanel();
    const urg = items.find((x) => x.tipo === 'entrega');
    if (urg) { franja.className = 'dl ' + urg.nivel; franja.innerHTML = `<span class="dlic">${icono('bandera')}</span><div class="grow"><b>${esc(urg.texto)}</b>${urg.detalle ? ` · <span class="muted">${esc(urg.detalle)}</span>` : ''}</div><a class="btn sm" href="#/entregas">Ver</a>`; }
    else { franja.className = 'hidden'; franja.innerHTML = ''; }
  };
  btn.onclick = (e) => { e.stopPropagation(); panel.classList.toggle('hidden'); };
  document.addEventListener('click', (e) => { if (!panel.contains(e.target) && e.target !== btn) panel.classList.add('hidden'); });
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape') panel.classList.add('hidden'); });
  const pronto = debounce(refrescar, 600);
  const offs = [bus.on('datos', pronto), bus.on('turno', pronto)];
  const reloj = setInterval(refrescar, 5 * 60000);
  refrescar();
  return { refrescar, detener() { vivo = false; clearInterval(reloj); offs.forEach((f) => f()); } };
}

// ---------------------------------------------------------------- reloj
export function montarReloj() {
  const tick = () => {
    const d = new Date();
    $('#clock .tm').textContent = d.toLocaleTimeString('es-SV', { hour12: true });
    $('#clock .dt').textContent = DIAS_NOMBRE[d.getDay()] + ', ' + fechaLarga(hoyISO());
  };
  tick();
  const id = setInterval(tick, 1000);
  return () => clearInterval(id);
}

// ---------------------------------------------------------------- inactividad
// Pasados `minutos` sin mover el mouse ni teclear, llama a alVencer. 0 = nunca.
export function vigilarInactividad(minutos, alVencer) {
  if (!(minutos > 0)) return () => {};
  let ultima = Date.now();
  const marca = () => { ultima = Date.now(); };
  const evs = ['mousemove', 'keydown', 'click', 'touchstart', 'scroll'];
  evs.forEach((e) => document.addEventListener(e, marca, { passive: true }));
  const id = setInterval(() => { if (Date.now() - ultima > minutos * 60000) { clearInterval(id); alVencer(); } }, 15000);
  return () => { clearInterval(id); evs.forEach((e) => document.removeEventListener(e, marca)); };
}
