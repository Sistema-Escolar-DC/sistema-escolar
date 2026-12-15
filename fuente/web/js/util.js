import { PLANTILLA } from './compartido/comun.js';

export const $ = (s, r = document) => r.querySelector(s);
export const $$ = (s, r = document) => [...r.querySelectorAll(s)];

export function esc(s) {
  return String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

// Bus de eventos mínimo: 'datos' (cambió algo local), 'estado' (sincronización), 'sesion'.
export const bus = (() => {
  const m = new Map();
  return {
    on(ev, fn) { if (!m.has(ev)) m.set(ev, new Set()); m.get(ev).add(fn); return () => m.get(ev).delete(fn); },
    emit(ev, d) { (m.get(ev) || []).forEach((fn) => { try { fn(d); } catch (e) { console.error(e); } }); },
  };
})();

export function debounce(fn, ms) {
  let t;
  return (...a) => { clearTimeout(t); t = setTimeout(() => fn(...a), ms); };
}

export function toast(msg, tipo = '', ms = 4500) {
  const cont = document.getElementById('toasts');
  if (!cont) return;
  const el = document.createElement('div');
  el.className = 'toast ' + tipo;
  el.setAttribute('role', tipo === 'err' ? 'alert' : 'status');
  el.textContent = msg;
  cont.appendChild(el);
  setTimeout(() => el.remove(), ms);
}

export function modal({ titulo, cuerpo, pie = '', ancho = '', alCerrar }) {
  const ov = document.createElement('div');
  ov.className = 'ov';
  ov.innerHTML = `<div class="modal ${ancho}" role="dialog" aria-modal="true" aria-label="${esc(titulo)}">
    <div class="mh"><h3>${esc(titulo)}</h3><button class="ib" data-cerrar aria-label="Cerrar">✕</button></div>
    <div class="mb">${cuerpo}</div>${pie ? `<div class="mf">${pie}</div>` : ''}</div>`;
  const previo = document.activeElement;
  const cerrar = () => { ov.remove(); document.removeEventListener('keydown', tecla); if (previo && previo.focus) previo.focus(); if (alCerrar) alCerrar(); };
  const tecla = (e) => { if (e.key === 'Escape' && ov === document.body.lastElementChild) cerrar(); };
  ov.addEventListener('mousedown', (e) => { if (e.target === ov) cerrar(); });
  ov.querySelector('[data-cerrar]').addEventListener('click', cerrar);
  document.addEventListener('keydown', tecla);
  document.body.appendChild(ov);
  const primero = ov.querySelector('input:not([type=hidden]),select,textarea');
  if (primero) primero.focus();
  return { el: ov, cerrar };
}

export function confirmar(mensaje, { si = 'Aceptar', peligro = false, titulo = 'Confirmar' } = {}) {
  return new Promise((res) => {
    let resuelto = false;
    const fin = (v) => { if (!resuelto) { resuelto = true; res(v); } };
    const m = modal({
      titulo, cuerpo: `<p style="margin:0">${esc(mensaje)}</p>`, alCerrar: () => fin(false),
      pie: `<button class="btn" data-no>Cancelar</button><button class="btn ${peligro ? 'danger' : 'primary'}" data-si>${esc(si)}</button>`,
    });
    m.el.querySelector('[data-no]').onclick = () => m.cerrar();
    m.el.querySelector('[data-si]').onclick = () => { fin(true); m.cerrar(); };
  });
}

export function descargar(nombre, contenido, tipo = 'application/json') {
  const url = URL.createObjectURL(new Blob([contenido], { type: tipo }));
  const a = Object.assign(document.createElement('a'), { href: url, download: nombre });
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}

// Fecha de hoy en la zona del equipo, AAAA-MM-DD (no en UTC: a las 8 p. m. en El Salvador UTC ya es "mañana").
export function hoyISO() {
  const d = new Date();
  return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
}

// Pide un texto (por ejemplo el motivo de una eliminación). Devuelve el texto o null si cancela.
export function pedirTexto(titulo, mensaje, { requerido = true, si = 'Aceptar', peligro = false } = {}) {
  return new Promise((res) => {
    let fin = false;
    const salir = (v) => { if (!fin) { fin = true; res(v); } };
    const m = modal({
      titulo, alCerrar: () => salir(null),
      cuerpo: `<p style="margin:0 0 8px">${esc(mensaje)}</p><textarea class="i" rows="3" maxlength="200" data-txt></textarea><div class="ferr" data-e></div>`,
      pie: `<button class="btn" data-no>Cancelar</button><button class="btn ${peligro ? 'danger' : 'primary'}" data-si>${esc(si)}</button>`,
    });
    const ta = m.el.querySelector('[data-txt]');
    m.el.querySelector('[data-no]').onclick = () => m.cerrar();
    m.el.querySelector('[data-si]').onclick = () => {
      const v = ta.value.trim();
      if (requerido && !v) { m.el.querySelector('[data-e]').textContent = 'Escriba el motivo.'; ta.focus(); return; }
      salir(v); m.cerrar();
    };
  });
}

export function formatoFecha(iso) {
  if (!/^\d{4}-\d\d-\d\d$/.test(iso || '')) return esc(iso || '');
  const a = iso.slice(0, 4), m = iso.slice(5, 7), d = iso.slice(8);
  return PLANTILLA.fecha === 'AAAA-MM-DD' ? iso : PLANTILLA.fecha === 'MM/DD/AAAA' ? `${m}/${d}/${a}` : `${d}/${m}/${a}`;
}

const I = {
  inicio: '<path d="M3 11l9-8 9 8"/><path d="M5 10v10h14V10"/>',
  camion: '<rect x="1" y="6" width="14" height="10"/><path d="M15 9h4l3 3v4h-7"/><circle cx="6" cy="18" r="2"/><circle cx="18" cy="18" r="2"/>',
  etiqueta: '<path d="M20 12l-8 8-9-9V3h8z"/><circle cx="7.5" cy="7.5" r="1.2"/>',
  calendario: '<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M3 10h18M8 3v4M16 3v4"/>',
  usuarios: '<circle cx="9" cy="8" r="3.5"/><path d="M2 21c0-4 3-6 7-6s7 2 7 6"/><path d="M17 4a3.5 3.5 0 010 7M19 15c2 .8 3 2.6 3 6"/>',
  bitacora: '<path d="M6 3h9l4 4v14H6z"/><path d="M14 3v5h5M9 13h6M9 17h6"/>',
  respaldo: '<ellipse cx="12" cy="5" rx="8" ry="3"/><path d="M4 5v14c0 1.7 3.6 3 8 3s8-1.3 8-3V5M4 12c0 1.7 3.6 3 8 3s8-1.3 8-3"/>',
  ajustes: '<circle cx="12" cy="12" r="3"/><path d="M12 2v3M12 19v3M2 12h3M19 12h3M4.9 4.9l2.1 2.1M17 17l2.1 2.1M4.9 19.1L7 17M17 7l2.1-2.1"/>',
  cuenta: '<circle cx="12" cy="8" r="4"/><path d="M4 21c0-4.5 3.5-7 8-7s8 2.5 8 7"/>',
  escuela: '<path d="M2 9l10-5 10 5-10 5z"/><path d="M6 11v5c0 1.5 3 3 6 3s6-1.5 6-3v-5"/>',
  mas: '<path d="M12 5v14M5 12h14"/>',
  editar: '<path d="M4 20h4L19 9l-4-4L4 16z"/>',
  candado: '<rect x="5" y="11" width="14" height="9" rx="2"/><path d="M8 11V8a4 4 0 018 0v3"/>',
  borrar: '<path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13"/>',
  bajar: '<path d="M12 4v11M7 11l5 5 5-5M5 20h14"/>',
  subir: '<path d="M12 16V5M7 9l5-5 5 5M5 20h14"/>',
  buscar: '<circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/>',
  docentes: '<circle cx="12" cy="7" r="3.5"/><path d="M5 21c0-4 3-6.5 7-6.5s7 2.500 7 6.500"/>',
  permiso: '<path d="M6 3h9l4 4v14H6z"/><path d="M14 3v5h5M9 14l2 2 4-4"/>',
  reloj: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
  saldo: '<path d="M4 20V10M10 20V4M16 20v-7M22 20H2"/>',
  libro: '<path d="M4 4h7a3 3 0 013 3v13a2 2 0 00-2-2H4zM20 4h-6a2 2 0 00-2 2v12a2 2 0 012-2h6z"/>',
  grid: '<rect x="3" y="3" width="18" height="18" rx="2"/><path d="M3 9h18M3 15h18M9 3v18M15 3v18"/>',
  aula: '<path d="M3 21V8l9-5 9 5v13M9 21v-6h6v6"/>',
  suplencia: '<path d="M16 3h5v5M21 3l-7 7M8 21H3v-5M3 21l7-7"/>',
  grupo: '<circle cx="8" cy="8" r="3"/><circle cx="17" cy="9" r="2.500"/><path d="M2 20c0-3.500 2.500-5.500 6-5.500s6 2 6 5.500M15 15c3 0 6 1.500 6 5"/>',
  bandera: '<path d="M5 21V4M5 4h11l-2 4 2 4H5"/>',
  campana: '<path d="M6 8a6 6 0 1112 0c0 7 3 9 3 9H3s3-2 3-9M10.300 21a1.900 1.900 0 003.400 0"/>',
  grafico: '<path d="M3 3v18h18"/><path d="M7 15l4-5 3 3 5-7"/>',
  calculadora: '<rect x="5" y="2" width="14" height="20" rx="2"/><path d="M8 6h8M8 11h2M14 11h2M8 15h2M14 15h2M8 19h2M14 19h2"/>',
  imprimir: '<path d="M6 9V3h12v6M6 18H4v-8h16v8h-2M8 14h8v7H8z"/>',
};
export function icono(n) {
  return `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${I[n] || I.etiqueta}</svg>`;
}
