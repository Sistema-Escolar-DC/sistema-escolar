// Motor declarativo de pantallas: lista (búsqueda, filtro, orden, paginación, CSV) y formulario
// generados a partir de la definición del módulo.
import { esc, $, $$, modal, confirmar, toast, descargar, icono, bus, formatoFecha, debounce } from './util.js';
import { formatoDinero, centavosATexto, aCentavos, normalizar, validarFila, etiquetaDe } from './compartido/comun.js';
import { reglaDe } from './registro.js';

const PAGINA = 100;

export function textoCelda(c, v, refs) {
  if (v === null || v === undefined || v === '') return '';
  switch (c.t) {
    case 'dinero': return formatoDinero(v);
    case 'fecha': return formatoFecha(v);
    case 'bool': return v ? 'Sí' : 'No';
    case 'ref': return (refs[c.k] && refs[c.k].get(v)) || '(eliminado)';
    case 'horario': return 'Horario propio';
    default: return String(v);
  }
}

async function cargarRefs(app, mod) {
  const refs = {};
  for (const c of mod.campos.filter((x) => x.t === 'ref')) {
    const rm = app.esquema[c.ref];
    const filas = await app.datos.lista(c.ref, { conBorrados: true });
    refs[c.k] = new Map(filas.map((f) => [f._id, etiquetaDe(rm, f) || f._id]));
    // en las listas desplegables solo se ofrece lo que sigue activo (el valor ya guardado siempre se conserva)
    refs[c.k].activas = filas.filter((f) => !f._del).sort((a, b) => etiquetaDe(rm, a).localeCompare(etiquetaDe(rm, b), 'es', { numeric: true }));
    refs[c.k].vigentes = (f) => f.estado !== 'Inactivo' && f.estado !== 'Inactiva';
  }
  return refs;
}

function celdaHtml(c, v, refs) {
  const t = esc(textoCelda(c, v, refs));
  if (c.t === 'lista' && c.k === 'estado') return `<span class="tag ${v === 'Activo' || v === 'Abierto' ? 'ok' : 'off'}">${t}</span>`;
  if (c.t === 'lista') return `<span class="tag b2">${t}</span>`;
  if (c.t === 'color') return `<span class="swatch" style="background:${/^#[0-9a-f]{6}$/i.test(v) ? v : '#ccc'}"></span> ${t}`;
  if (c.t === 'enlace' && /^https:\/\//i.test(String(v))) return `<a href="${esc(v)}" target="_blank" rel="noopener noreferrer">Abrir</a>`;
  return t;
}

export function renderLista(app, mod, cont) {
  const cols = (mod.ui && mod.ui.columnas ? mod.ui.columnas : mod.campos.slice(0, 5).map((c) => c.k)).map((k) => mod.campos.find((c) => c.k === k)).filter(Boolean);
  const campoFiltro = cols.find((c) => c.t === 'lista');
  const est = { q: '', orden: cols[0].k, dir: 1, pag: 0, filtro: '' };
  const puedeEscribir = app.puede(mod.clave, 'escribir');
  const puedeEliminar = app.puede(mod.clave, 'eliminar');
  let filas = [], refs = {}, vivo = true;

  cont.innerHTML = `
    <div class="sectionHead"><div><h2 style="margin:0;font-size:18px">${esc(mod.titulo)}</h2>
      <p>${mod.ambito === 'a' ? `Año fiscal ${app.anio()}` : 'Catálogo general de la escuela'}${puedeEscribir ? '' : ' · Solo lectura con su rol'}</p></div>
      ${puedeEscribir ? `<button class="btn primary" data-nuevo>${icono('mas')} Nuevo</button>` : ''}</div>
    <div class="toolbar"><div class="search"><input class="i" type="search" placeholder="Buscar…" aria-label="Buscar" data-q></div>
      ${campoFiltro ? `<select class="i" data-filtro aria-label="Filtrar por ${esc(campoFiltro.et)}"><option value="">${esc(campoFiltro.et)}: todos</option>${campoFiltro.op.map((o) => `<option>${esc(o)}</option>`).join('')}</select>` : ''}
      <span class="small muted" data-total></span><span class="grow"></span>
      <button class="btn sm" data-csv title="Abre en Excel">${icono('bajar')} Exportar CSV</button></div>
    <div class="tw"><table class="t"><thead><tr></tr></thead><tbody></tbody></table></div><div class="pager" data-pager></div>`;

  const visibles = () => {
    const q = normalizar(est.q);
    let r = filas.filter((f) => (!est.filtro || f[campoFiltro.k] === est.filtro) &&
      (!q || normalizar(cols.map((c) => textoCelda(c, f[c.k], refs)).join(' ')).includes(q)));
    const c = cols.find((x) => x.k === est.orden);
    r = r.sort((a, b) => {
      const x = a[c.k], y = b[c.k];
      const n = typeof x === 'number' || typeof y === 'number' ? (x ?? -Infinity) - (y ?? -Infinity) : String(textoCelda(c, x, refs)).localeCompare(String(textoCelda(c, y, refs)), 'es', { numeric: true });
      return n * est.dir;
    });
    return r;
  };

  const pintar = () => {
    const todas = visibles();
    const paginas = Math.max(1, Math.ceil(todas.length / PAGINA));
    est.pag = Math.min(est.pag, paginas - 1);
    const pagina = todas.slice(est.pag * PAGINA, (est.pag + 1) * PAGINA);
    $('thead tr', cont).innerHTML = cols.map((c) => `<th class="sort ${c.t === 'dinero' ? 'money' : ''} ${est.orden === c.k ? (est.dir > 0 ? 'asc' : 'desc') : ''}" data-ord="${c.k}">${esc(c.et)}</th>`).join('') + '<th></th>';
    $('tbody', cont).innerHTML = pagina.length ? pagina.map((f) => `<tr data-id="${f._id}">${cols.map((c) =>
      `<td class="${c.t === 'dinero' ? 'money' : ''}">${celdaHtml(c, f[c.k], refs)}${c === cols[0] && f._pend ? ' <span class="tag pend" title="Aún no sincronizado">Pendiente</span>' : ''}</td>`).join('')}
      <td class="acts"><button class="ib" data-ver title="${puedeEscribir ? 'Editar' : 'Ver'}" aria-label="${puedeEscribir ? 'Editar' : 'Ver'}">${icono(puedeEscribir ? 'editar' : 'buscar')}</button>${puedeEliminar ? `<button class="ib del" data-del title="Eliminar" aria-label="Eliminar">${icono('borrar')}</button>` : ''}</td></tr>`).join('')
      : `<tr><td colspan="${cols.length + 1}" class="empty">${filas.length ? 'Nada coincide con la búsqueda.' : `Aún no hay ${esc(mod.titulo.toLowerCase())}.${puedeEscribir ? ' Use “Nuevo” para agregar el primero.' : ''}`}</td></tr>`;
    $('[data-total]', cont).textContent = `${todas.length} de ${filas.length}`;
    $('[data-pager]', cont).innerHTML = paginas > 1 ? `<button class="btn sm" data-pag="-1" ${est.pag === 0 ? 'disabled' : ''}>‹ Anterior</button> Página ${est.pag + 1} de ${paginas} <button class="btn sm" data-pag="1" ${est.pag >= paginas - 1 ? 'disabled' : ''}>Siguiente ›</button>` : '';
  };

  const cargar = async () => {
    refs = await cargarRefs(app, mod);
    filas = await app.datos.lista(mod.clave);
    if (vivo) pintar();
  };

  cont.addEventListener('click', async (e) => {
    const t = e.target.closest('[data-ord],[data-ver],[data-del],[data-nuevo],[data-pag],[data-csv]');
    if (!t) return;
    const id = t.closest('tr') && t.closest('tr').dataset.id;
    if (t.dataset.ord) { est.dir = est.orden === t.dataset.ord ? -est.dir : 1; est.orden = t.dataset.ord; pintar(); }
    else if (t.hasAttribute('data-nuevo')) abrirFormulario(app, mod, null);
    else if (t.hasAttribute('data-ver')) abrirFormulario(app, mod, filas.find((f) => f._id === id));
    else if (t.hasAttribute('data-del')) {
      const f = filas.find((x) => x._id === id);
      if (await confirmar(`¿Eliminar “${etiquetaDe(mod, f) || 'este registro'}”? Quedará registrado en la bitácora.`, { si: 'Eliminar', peligro: true })) {
        await app.datos.eliminar(mod.clave, id); toast('Eliminado', 'ok'); app.sync.pedir();
      }
    } else if (t.dataset.pag) { est.pag += Number(t.dataset.pag); pintar(); }
    else if (t.hasAttribute('data-csv')) exportarCsv(mod, cols, visibles(), refs);
  });
  $('[data-q]', cont).addEventListener('input', debounce((e) => { est.q = e.target.value; est.pag = 0; pintar(); }, 150));
  if (campoFiltro) $('[data-filtro]', cont).addEventListener('change', (e) => { est.filtro = e.target.value; est.pag = 0; pintar(); });

  cargar();
  const off = bus.on('datos', cargar);
  return () => { vivo = false; off(); };
}

function exportarCsv(mod, cols, filas, refs) {
  const cel = (c, v) => {
    const t = c.t === 'dinero' ? (v == null ? '' : centavosATexto(v)) : textoCelda(c, v, refs);
    return /[",\n;]/.test(t) ? '"' + t.replace(/"/g, '""') + '"' : t;
  };
  const csv = [cols.map((c) => c.et).join(','), ...filas.map((f) => cols.map((c) => cel(c, f[c.k])).join(','))].join('\r\n');
  descargar(`${mod.clave}.csv`, '﻿' + csv, 'text/csv;charset=utf-8');
}

// ---------- formulario ----------
function campoHtml(c, v, refs, solo) {
  const id = 'f_' + c.k;
  const lbl = `${esc(c.et)}${c.req ? ' *' : ''}`;
  const dis = solo ? 'disabled' : '';
  let ctl;
  switch (c.t) {
    case 'textoLargo': ctl = `<textarea class="i" id="${id}" rows="3" maxlength="${c.max || 2000}" ${dis}>${esc(v || '')}</textarea>`; break;
    case 'lista': ctl = `<select class="i" id="${id}" ${dis}>${c.req ? '' : '<option value=""></option>'}${c.op.map((o) => `<option ${o === v ? 'selected' : ''}>${esc(o)}</option>`).join('')}</select>`; break;
    case 'ref': ctl = `<select class="i" id="${id}" ${dis}><option value=""></option>${refs[c.k].activas.filter((f) => f._id === v || refs[c.k].vigentes(f)).map((f) => `<option value="${f._id}" ${f._id === v ? 'selected' : ''}>${esc(refs[c.k].get(f._id))}</option>`).join('')}</select>`; break;
    case 'bool': return `<label class="f chk"><input type="checkbox" id="${id}" ${v ? 'checked' : ''} ${dis}> ${esc(c.et)}</label>`;
    case 'fecha': ctl = `<input class="i" type="date" id="${id}" value="${esc(v || '')}" ${dis}>`; break;
    case 'hora': ctl = `<input class="i" type="time" id="${id}" value="${esc(v || '')}" ${dis}>`; break;
    case 'color': ctl = `<input class="i" type="color" id="${id}" value="${esc(v || '#2a78d6')}" ${dis}>`; break;
    case 'enlace': ctl = `<input class="i" type="url" id="${id}" value="${esc(v || '')}" maxlength="500" placeholder="https://" autocomplete="off" ${dis}>`; break;
    case 'horario': ctl = `<textarea class="i pre" id="${id}" rows="3" placeholder='{"1":[["07:00","12:00"]]}' ${dis}>${esc(v || '')}</textarea>`; break;
    case 'dinero': ctl = `<input class="i num" inputmode="decimal" id="${id}" value="${v == null ? '' : centavosATexto(v)}" placeholder="0.00" autocomplete="off" ${dis}>`; break;
    case 'numero': ctl = `<input class="i num" type="number" step="1" ${c.min !== undefined ? `min="${c.min}"` : ''} ${c.max !== undefined ? `max="${c.max}"` : ''} id="${id}" value="${v == null ? '' : v}" ${dis}>`; break;
    default: ctl = `<input class="i" type="${c.t === 'correo' ? 'email' : 'text'}" id="${id}" value="${esc(v || '')}" maxlength="${c.max || 200}" autocomplete="off" ${dis}>`;
  }
  return `<label class="f ${c.t === 'textoLargo' ? 'full' : ''}">${lbl}${ctl}<span class="ferr" data-err="${c.k}"></span></label>`;
}

function leerCampo(el, c) {
  if (c.t === 'bool') return el.checked;
  const raw = el.value;
  if (c.t === 'dinero') { if (!raw.trim()) return null; const n = aCentavos(raw.trim()); return n === null ? NaN : n; }
  if (c.t === 'numero') return raw === '' ? null : Number(raw);
  return raw;
}

// opciones.inicial: valores de partida para un registro nuevo (por ejemplo, el docente ya elegido).
// opciones.ocultos: campos que no se muestran y conservan su valor inicial (o el del registro).
// opciones.alGuardar(id): se llama después de guardar.
export async function abrirFormulario(app, mod, fila, opciones = {}) {
  const inicial = opciones.inicial || {}, ocultos = opciones.ocultos || [];
  const editar = !!fila;
  const solo = editar ? !app.puede(mod.clave, 'escribir') : false;
  const refs = await cargarRefs(app, mod);
  const m = modal({
    titulo: `${solo ? 'Ver' : editar ? 'Editar' : 'Nuevo'} · ${mod.singular || mod.titulo}`,
    cuerpo: `<div class="fgrid">${mod.campos.filter((c) => !ocultos.includes(c.k)).map((c) => campoHtml(c, fila ? fila[c.k] : (c.k in inicial ? inicial[c.k] : (c.def !== undefined ? c.def : undefined)), refs, solo)).join('')}</div><div class="alert warn hidden" data-msg style="margin-top:12px"></div>`,
    pie: `<button class="btn" data-cerrar2>${solo ? 'Cerrar' : 'Cancelar'}</button>${solo ? '' : '<button class="btn primary" data-guardar>Guardar</button>'}`,
  });
  m.el.querySelector('[data-cerrar2]').onclick = m.cerrar;
  if (solo) return;
  const guardar = async () => {
    const datos = {}, errores = [];
    for (const c of mod.campos) {
      if (ocultos.includes(c.k)) { datos[c.k] = fila ? fila[c.k] : inicial[c.k]; continue; }
      const v = leerCampo($(`#f_${c.k}`, m.el), c);
      if (typeof v === 'number' && Number.isNaN(v)) errores.push({ k: c.k, mensaje: 'Monto inválido. Escriba por ejemplo 12.50' }); else datos[c.k] = v;
    }
    const val = errores.length ? { errores } : validarFila(mod, datos, false);
    $$('[data-err]', m.el).forEach((s) => { s.textContent = ''; });
    if (val.errores.length) {
      val.errores.forEach((e) => { const s = $(`[data-err="${e.k}"]`, m.el); if (s) s.textContent = e.mensaje; });
      const p = $('[data-err]:not(:empty)', m.el); if (p) p.closest('label').querySelector('input,select,textarea').focus();
      return;
    }
    try {
      const extra = reglaDe(mod.clave);
      if (extra) {
        const x = (await extra(app, datos, fila)) || {};
        if (x.errores && x.errores.length) { const a = $('[data-msg]', m.el); a.textContent = x.errores.join(' '); a.classList.remove('hidden'); return; }
        if (x.avisos && x.avisos.length && !(await confirmar('Avisos: ' + x.avisos.join(' · ') + ' ¿Guardar de todos modos?', { si: 'Guardar' }))) return;
      }
      const r = await app.datos.guardar(mod.clave, fila && fila._id, datos);
      m.cerrar();
      toast(r.sinCambios ? 'Sin cambios' : 'Guardado', 'ok');
      app.sync.pedir();
      if (opciones.alGuardar) opciones.alGuardar(r.id);
    } catch (e) { const a = $('[data-msg]', m.el); a.textContent = e.message; a.classList.remove('hidden'); }
  };
  m.el.querySelector('[data-guardar]').onclick = guardar;
  m.el.addEventListener('keydown', (e) => { if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') guardar(); else if (e.key === 'Enter' && e.target.tagName === 'INPUT' && e.target.type !== 'checkbox') { e.preventDefault(); guardar(); } });
}
