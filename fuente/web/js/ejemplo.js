// Datos de ejemplo opcionales: cargar para practicar y quitar cuando ya no hagan falta.
import { toast, confirmar, icono, bus } from './util.js';
import { planEjemplo, esEjemplo, ORDEN_EJEMPLO } from './compartido/datos-ejemplo.js';

export const hayEjemplo = (docentes) => (docentes || []).some((d) => esEjemplo(d._id) && !d._del);
export const puedeCargarEjemplo = (app) => app.puede('docentes', 'escribir') && app.puede('plazas', 'escribir');
export const puedeQuitarEjemplo = (app) => app.puede('docentes', 'eliminar');

export async function cargarEjemplo(app) {
  const tipos = await app.datos.lista('tipos_permiso');
  const fallos = [];
  let n = 0;
  for (const o of planEjemplo({ anio: app.anio(), tipos })) {
    if (!app.puede(o.mod, 'escribir')) continue;
    try { await app.datos.guardar(o.mod, o.id, o.valores); n++; } catch (e) { fallos.push(`${o.mod}: ${e.message}`); }
  }
  return { n, fallos };
}

export async function quitarEjemplo(app) {
  const fallos = [];
  let n = 0;
  for (const mod of [...ORDEN_EJEMPLO].reverse()) {
    if (!app.puede(mod, 'eliminar')) continue;
    for (const f of await app.datos.lista(mod)) {
      if (!esEjemplo(f._id)) continue;
      try { await app.datos.eliminar(mod, f._id, 'Se quitan los datos de ejemplo'); n++; } catch (e) { fallos.push(`${mod}: ${e.message}`); }
    }
  }
  return { n, fallos };
}

// Botones de un estado vacío: ir a Docentes, importar y cargar ejemplo. `aqui` = ya está en la pantalla de Docentes.
export function botonesVacio(app, { aqui = false } = {}) {
  const puedeEsc = app.puede('docentes', 'escribir');
  if (!puedeEsc) return '<div class="small muted" style="margin-top:8px">Pida a la dirección que agregue a los docentes.</div>';
  return `<div class="row" style="justify-content:center;flex-wrap:wrap;margin-top:12px">
    ${aqui ? '' : `<a class="btn primary" href="#/docentes">${icono('docentes')} Ir a Docentes</a>`}
    ${puedeCargarEjemplo(app) ? '<button class="btn" data-ej="cargar" type="button">Cargar datos de ejemplo</button>' : ''}</div>`;
}

// Enlaza los botones data-ej="cargar" / "quitar" dentro de `cont`.
export function activarEjemplo(cont, app) {
  cont.addEventListener('click', async (e) => {
    const b = e.target.closest('[data-ej]'); if (!b) return;
    const quitar = b.dataset.ej === 'quitar';
    const ok = await confirmar(quitar
      ? '¿Quitar los datos de ejemplo (docentes, permisos, horarios, comités y demás que empiezan con «ejemplo»)? Los datos reales no se tocan.'
      : 'Se agregarán 8 docentes inventados con permisos, llegadas tardías, materias, secciones, cargas, comités y agenda, para probar todos los módulos. Podrá quitarlos después. ¿Continuar?',
      { si: quitar ? 'Quitar ejemplo' : 'Cargar ejemplo', peligro: quitar });
    if (!ok) return;
    b.disabled = true;
    try {
      const r = await (quitar ? quitarEjemplo(app) : cargarEjemplo(app));
      if (r.fallos.length) toast(`${quitar ? 'Se quitaron' : 'Se cargaron'} ${r.n} registros; ${r.fallos.length} fallaron: ${r.fallos[0]}`, 'err', 9000);
      else toast(quitar ? `Datos de ejemplo quitados (${r.n} registros).` : `Datos de ejemplo cargados (${r.n} registros).`, 'ok');
      app.sync.pedir(); bus.emit('datos', {});
    } catch (err) { toast(err.message, 'err', 7000); } finally { b.disabled = false; }
  });
}
