// Pantalla de Configuración: todas las opciones de la escuela, en grupos. Solo la ve y la edita el Director.
import { defView } from './registro.js';
import { $, $$, esc, toast, modal, confirmar, descargar, icono } from './util.js';
import { CONFIG_GRUPOS, CONFIG_CAMPOS, CONFIG_ORDEN, configDeTextos, configDefecto, validarConfig, diffConfig } from './compartido/config-escuela.js';
import { Editor } from './config-ui.js';
import { abrirAsistente } from './asistente.js';

const mensajeDe = (e) => (e && e.message) || 'Ocurrió un error.';
const clonar = (o) => JSON.parse(JSON.stringify(o));
const REDIBUJAR = new Set(['periodo_tipo', 'anio_mes_inicio', 'anio_mes_fin', 'roles_personalizados']);   // cambian lo que muestran otros campos
let grupoActual = 'identidad';

defView('configuracion', 'Configuración de la escuela', async (cont, app) => {
  let base = configDeTextos(app.perfil().config);
  let estado = clonar(base);
  let errores = [];
  let vivo = true;
  const grupo = () => CONFIG_GRUPOS.find((g) => g.id === grupoActual) || CONFIG_GRUPOS[0];
  const editor = new Editor({ app, estado, alCambiar: (k, estructural) => alCambiar(k, estructural) });

  const cambios = () => diffConfig(base, estado);
  const pintarBarra = () => {
    const n = cambios().length;
    const b = $('.cfg-barra', cont); if (!b) return;
    b.classList.toggle('hidden', !n && !errores.length);
    $('[data-n]', b).textContent = n ? `${n} cambio${n > 1 ? 's' : ''} sin guardar` : 'Sin cambios';
    $('[data-guardar]', b).disabled = !n;
    $('[data-descartar]', b).disabled = !n;
    $$('.cfg-nav button', cont).forEach((x) => {
      const nn = cambios().filter((c) => c.grupo === x.dataset.g).length;
      $('.pend', x).textContent = nn ? nn : '';
    });
  };

  function alCambiar(k, estructural) {
    if (k === 'periodo_tipo' || k === 'anio_mes_inicio' || k === 'anio_mes_fin') editor.armarPeriodos();
    if (estructural || REDIBUJAR.has(k)) pintarGrupo(); else pintarBarra();
    pintarBarra();
  }

  function pintarErrores() {
    const a = $('[data-errores]', cont);
    if (!errores.length) { a.classList.add('hidden'); a.innerHTML = ''; return; }
    a.classList.remove('hidden');
    a.innerHTML = `<b>Corrija esto antes de guardar:</b><ul>${errores.slice(0, 12).map((e) => {
      const c = CONFIG_CAMPOS[e.k];
      const g = c && c.grupo ? CONFIG_GRUPOS.find((x) => x.id === c.grupo) : null;
      return `<li>${g ? `<a href="#" data-ir="${esc(g.id)}">${esc(g.titulo)}</a> › ` : ''}${esc(e.mensaje)}</li>`;
    }).join('')}</ul>`;
  }

  function pintarGrupo() {
    const g = grupo();
    const y = $('.cfg-main', cont) ? $('.cfg-main', cont).scrollTop : 0;
    $('[data-contenido]', cont).innerHTML = `<div class="sectionHead"><div><h2 style="margin:0;font-size:18px">${esc(g.titulo)}</h2><p>${esc(g.ayuda)}</p></div></div>
      ${g.secciones.map((s) => `<section class="card cfg-sec" data-sec="${s.id}"><div class="row between"><h3>${esc(s.titulo)}</h3>
        <button class="btn sm ghost" data-reset="${s.id}" title="Volver a los valores de fábrica de esta sección">Restablecer sección</button></div>
        ${s.ayuda ? `<p class="muted small" style="margin:-4px 0 10px">${esc(s.ayuda)}</p>` : ''}
        <div class="${s.campos.every((c) => ['tabla', 'modulos', 'menu', 'nota'].includes(c.t)) ? 'stack' : 'fgrid'} cfg-campos">${s.campos.map((c) => editor.campoHtml(c, { sinTitulo: s.campos.length === 1 && s.titulo.toLowerCase().startsWith(c.et.toLowerCase().slice(0, 8)) })).join('')}</div></section>`).join('')}
      ${g.id === 'datos' ? seccionAnios() : ''}`;
    $$('.cfg-nav button', cont).forEach((b) => b.classList.toggle('on', b.dataset.g === g.id));
    // mensajes de error por campo
    for (const e of errores) { const s = cont.querySelector(`[data-err="${e.k}"]`); if (s) s.textContent = e.mensaje; }
    pintarBarra();
  }

  function seccionAnios() {
    const p = app.perfil();
    return `<section class="card cfg-sec"><h3>Años de trabajo</h3><p class="muted small" style="margin:-4px 0 10px">Cada año tiene su propio archivo de Sheets para lo transaccional (recibos, egresos, asientos). Los catálogos son compartidos.</p>
      <div class="row">${p.anios.map((a) => `<span class="tag ${a === app.anio() ? 'b2' : ''}">${a}</span>`).join('')}</div>
      <form id="anioForm" class="row" style="margin-top:10px"><input class="i" name="anio" type="number" min="2020" max="${new Date().getFullYear() + 1}" value="${Math.max(...p.anios) + 1}" style="width:110px"><button class="btn" type="submit">Crear año</button></form></section>`;
  }

  cont.innerHTML = `<div class="sectionHead"><div><h2 style="margin:0;font-size:20px">Configuración de la escuela</h2>
      <p>Adapte el sistema a su escuela. Cada cambio queda en la bitácora con el valor anterior y el nuevo.</p></div>
      <div class="row"><button class="btn" data-asistente>${icono('escuela')} Asistente inicial</button><button class="btn" data-historial>${icono('bitacora')} Historial</button>
        <button class="btn" data-exportar>${icono('bajar')} Exportar</button><label class="btn">${icono('subir')} Importar…<input type="file" accept="application/json,.json" data-importar class="sr-only"></label></div></div>
    ${base.config_asistente === 'pendiente' ? '<div class="alert info" style="margin-bottom:14px">La escuela aún no pasó por el <b>asistente inicial</b>. Con él arma lo básico en unos minutos. <button class="btn sm primary" data-asistente style="margin-left:8px">Abrir asistente</button></div>' : ''}
    <div class="alert bad hidden" data-errores style="margin-bottom:14px"></div>
    <div class="cfg"><nav class="cfg-nav" aria-label="Grupos de opciones">${CONFIG_GRUPOS.map((g) => `<button data-g="${g.id}">${icono(g.icono)}<span>${esc(g.titulo)}</span><i class="pend"></i></button>`).join('')}</nav>
      <div class="cfg-main"><div data-contenido></div></div></div>
    <div class="cfg-barra hidden"><span data-n></span><span class="grow"></span><button class="btn" data-descartar>Descartar cambios</button><button class="btn primary" data-guardar>Guardar configuración</button></div>`;

  editor.enlazar($('[data-contenido]', cont));

  async function guardar() {
    const lista = cambios();
    const mapa = {};
    for (const c of lista) mapa[c.k] = estado[c.k];
    const v = validarConfig(base, mapa, editor.ctx());
    errores = v.errores; pintarErrores();
    if (errores.length) { pintarGrupo(); window.scrollTo({ top: 0, behavior: 'smooth' }); return; }
    const btn = $('[data-guardar]', cont); btn.disabled = true;
    try {
      const r = await app.api('config.guardar', { config: mapa, rev: base.config_rev });
      await app.actualizarPerfil({ config: r.config });
      base = configDeTextos(r.config);
      Object.assign(estado, clonar(base));
      toast(r.aviso ? 'Guardado. ' + r.aviso : 'Configuración guardada', r.aviso ? 'err' : 'ok');
      errores = []; pintarErrores(); pintarGrupo();
    } catch (e) {
      errores = [{ k: '', mensaje: mensajeDe(e) }]; pintarErrores();
      if (e.codigo === 'CONFLICTO') { $('[data-errores]', cont).insertAdjacentHTML('beforeend', '<button class="btn sm" data-recargar>Recargar la configuración vigente</button>'); }
      btn.disabled = false;
    }
  }

  cont.addEventListener('click', async (e) => {
    const t = e.target;
    const nav = t.closest('.cfg-nav button');
    if (nav) { grupoActual = nav.dataset.g; pintarGrupo(); return; }
    const ir = t.closest('[data-ir]');
    if (ir) { e.preventDefault(); grupoActual = ir.dataset.ir; pintarGrupo(); return; }
    if (t.closest('[data-guardar]')) return guardar();
    if (t.closest('[data-descartar]')) { if (await confirmar('¿Descartar los cambios sin guardar?', { si: 'Descartar', peligro: true })) { Object.assign(estado, clonar(base)); errores = []; pintarErrores(); pintarGrupo(); } return; }
    const rs = t.closest('[data-reset]');
    if (rs) {
      const s = grupo().secciones.find((x) => x.id === rs.dataset.reset);
      if (!(await confirmar(`¿Volver a los valores de fábrica de “${s.titulo}”? Se aplican al guardar.`, { si: 'Restablecer', peligro: true }))) return;
      const d = configDefecto();
      for (const c of s.campos) if (c.t !== 'nota') estado[c.k] = d[c.k];
      pintarGrupo(); return;
    }
    if (t.closest('[data-recargar]')) { await recargar(); return; }
    if (t.closest('[data-asistente]')) { if (cambios().length && !(await confirmar('Hay cambios sin guardar; el asistente empieza desde lo ya guardado. ¿Continuar?', { si: 'Continuar' }))) return; abrirAsistente(app, { alTerminar: () => recargar() }); return; }
    if (t.closest('[data-historial]')) return verHistorial();
    if (t.closest('[data-exportar]')) return exportar();
  });
  cont.addEventListener('submit', async (e) => {
    if (e.target.id !== 'anioForm') return;
    e.preventDefault();
    const anio = Number(e.target.anio.value);
    if (!(await confirmar(`¿Crear el año fiscal ${anio}? Se crea un archivo nuevo en Google Drive.`, { si: 'Crear año' }))) return;
    try { const r = await app.api('anios.crear', { anio }); await app.actualizarPerfil({ anios: r.anios }); toast('Año creado', 'ok'); pintarGrupo(); } catch (err) { toast(mensajeDe(err), 'err'); }
  });
  $('[data-importar]', cont).addEventListener('change', (e) => { if (e.target.files[0]) importar(e.target.files[0]); e.target.value = ''; });

  async function recargar() {
    try {
      const r = await app.api('sesion');
      await app.actualizarPerfil({ config: r.config, permisos: r.permisos });
      base = configDeTextos(r.config); Object.assign(estado, clonar(base)); errores = []; pintarErrores(); pintarGrupo();
    } catch (err) { toast(mensajeDe(err), 'err'); }
  }

  async function verHistorial() {
    let ev = [];
    try { ev = (await app.api('config.historial', {})).eventos; } catch (e) { toast(mensajeDe(e), 'err'); return; }
    const nombre = { config_guardar: 'Cambio', config_asistente: 'Asistente', config_restablecer: 'Restablecer', config_importar: 'Importación' };
    modal({
      titulo: 'Historial de cambios de configuración', ancho: 'wide',
      cuerpo: ev.length ? `<div class="tw"><table class="t"><thead><tr><th>Fecha</th><th>Quién</th><th>Qué</th><th>Cambió (antes → después)</th></tr></thead><tbody>${ev.map((e) => `<tr><td class="nowrap">${esc(e.fecha)}</td><td>${esc(e.usuario)}</td>
        <td><span class="tag b2">${esc(nombre[e.accion] || e.accion)}</span> <span class="small muted">${esc((CONFIG_GRUPOS.find((g) => g.id === e.grupo) || { titulo: e.grupo }).titulo)}</span></td><td class="small">${esc(e.detalle).replace(/ \| /g, '<br>')}</td></tr>`).join('')}</tbody></table></div>`
        : '<div class="empty">Todavía no hay cambios registrados.</div>',
    });
  }

  function exportar() {
    const t = {};
    for (const k of CONFIG_ORDEN) if (!CONFIG_CAMPOS[k].interno) t[k] = base[k];
    descargar('configuracion-escuela.json', JSON.stringify({ formato: 'sistema-escolar-configuracion', version: 1, exportado: new Date().toISOString().slice(0, 10), config: t }, null, 1));
    toast('Archivo descargado. Úselo para copiar esta configuración a otra escuela.', 'ok');
  }

  async function importar(archivo) {
    let j;
    try { j = JSON.parse(await archivo.text()); } catch { toast('El archivo no es válido.', 'err'); return; }
    if (!j || j.formato !== 'sistema-escolar-configuracion' || !j.config || typeof j.config !== 'object') { toast('Ese archivo no es una configuración de este sistema.', 'err'); return; }
    const mapa = {};
    for (const k of CONFIG_ORDEN) if (!CONFIG_CAMPOS[k].interno && k in j.config) mapa[k] = j.config[k];
    const v = validarConfig(base, mapa, editor.ctx());
    if (v.errores.length) { errores = v.errores; pintarErrores(); toast('El archivo tiene datos que no se pueden usar.', 'err'); window.scrollTo({ top: 0 }); return; }
    const dif = diffConfig(base, v.config);
    if (!dif.length) { toast('El archivo es igual a la configuración actual.', 'ok'); return; }
    if (!(await confirmar(`El archivo cambia ${dif.length} opción(es) de la configuración (${[...new Set(dif.map((d) => d.et))].slice(0, 4).join(', ')}…). ¿Aplicarlo?`, { si: 'Importar' }))) return;
    try {
      const m2 = {}; for (const d of dif) m2[d.k] = v.config[d.k];
      const r = await app.api('config.guardar', { config: m2, rev: base.config_rev, origen: 'importar', nota: 'Archivo ' + archivo.name.slice(0, 40) });
      await app.actualizarPerfil({ config: r.config });
      base = configDeTextos(r.config); Object.assign(estado, clonar(base)); errores = []; pintarErrores(); pintarGrupo();
      toast('Configuración importada', 'ok');
    } catch (e) { toast(mensajeDe(e), 'err'); }
  }

  pintarGrupo();
  return () => { vivo = false; };
}, { roles: ['Director'] });
