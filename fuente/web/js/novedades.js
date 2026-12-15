// Botón «Novedades»: lista de cambios (novedades.json) con indicador de no leídas por equipo.
import { contarNoLeidas } from './compartido/novedades.js';
import { $, esc, modal, formatoFecha } from './util.js';

const CLAVE = 'se:novedades-vistas';
let lista = null;

const leerVista = () => { try { return localStorage.getItem(CLAVE) || ''; } catch { return ''; } };
const guardarVista = (v) => { try { localStorage.setItem(CLAVE, v); } catch { /* sin almacenamiento: el aviso reaparece */ } };

async function cargar() {
  if (lista) return lista;
  try {
    const r = await fetch('novedades.json', { cache: 'no-cache' });
    if (!r.ok) throw new Error(String(r.status));
    const j = await r.json();
    lista = Array.isArray(j) ? j : [];
  } catch { lista = null; }
  return lista;
}

function pintar(n) {
  const b = $('#newBtn'); if (!b) return;
  const ins = $('.nbadge', b);
  ins.textContent = n > 9 ? '9+' : String(n);
  ins.classList.toggle('hidden', !n);
  b.title = n ? `Hay ${n} novedad${n > 1 ? 'es' : ''} sin leer` : 'Qué hay de nuevo';
}

export async function pintarInsignia() {
  const l = await cargar();
  pintar(l ? contarNoLeidas(l, leerVista()) : 0);
}

export async function abrirNovedades() {
  const l = await cargar();
  if (!l) { modal({ titulo: 'Qué hay de nuevo', cuerpo: '<div class="alert warn">No se pudo cargar la lista de novedades. Revise la conexión e intente de nuevo.</div>' }); return; }
  const nuevas = contarNoLeidas(l, leerVista());
  const cuerpo = l.map((n, i) => `<section class="nov${i < nuevas ? ' nueva' : ''}">
      <div class="nh"><b>Versión ${esc(n.version)}</b><span class="muted small">${formatoFecha(n.fecha)}</span>${i < nuevas ? '<span class="tag b2">Nuevo</span>' : ''}</div>
      <div class="nt">${esc(n.titulo)}</div>
      <ul>${n.cambios.map((c) => `<li>${esc(c)}</li>`).join('')}</ul></section>`).join('');
  const instalada = document.querySelector('meta[name=app-version]').content;
  modal({ titulo: 'Qué hay de nuevo', cuerpo: `${cuerpo}<div class="small muted" style="margin-top:10px">Versión instalada en este equipo: ${esc(instalada)}</div>` });
  guardarVista(l[0].version);
  pintar(0);
}
