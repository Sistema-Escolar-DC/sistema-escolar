// Calendario del año: feriados, eventos, entregas, permisos, cumpleaños y avisos en una sola vista; exporta a .ics.
import { defView, defMenu, defRegla } from './registro.js';
import { $, $$, esc, toast, confirmar, bus, icono, hoyISO, descargar, formatoFecha } from './util.js';
import { MODULOS } from './compartido/esquema.js';
import { diaSemana, sumarDias, finDeMes } from './compartido/comun.js';
import { MESES_NOMBRE, DIAS_NOMBRE } from './compartido/reglas-personal.js';
import { itemsDelMes, crearIcs, reglasEvento } from './compartido/reglas-agenda.js';
import { cargarPersonal } from './personal-datos.js';
import { abrirFormulario } from './motor.js';
import { dialogoGoogleCalendar, puedeGoogleCalendar } from './calendar-google.js';

defMenu('Agenda', [
  { ruta: 'calendario', titulo: 'Calendario', icono: 'calendario', modulo: 'eventos', orden: 10 },
  { ruta: 'entregas', titulo: 'Entregas de documentos', icono: 'libro', modulo: 'entregas', orden: 20 },
  { ruta: 'avisos', titulo: 'Avisos y circulares', icono: 'campana', modulo: 'avisos', orden: 30 },
]);
defMenu('Análisis', [
  { ruta: 'estadisticas', titulo: 'Estadísticas', icono: 'grafico', modulo: 'permisos', orden: 10 },
  { ruta: 'reportes', titulo: 'Reportes', icono: 'imprimir', modulo: 'permisos', orden: 20 },
  { ruta: 'calculadoras', titulo: 'Calculadoras', icono: 'calculadora', orden: 30 },
]);

export async function cargarAgenda(app) {
  const P = await cargarPersonal(app);
  const L = (c) => (app.puede(c, 'leer') ? app.datos.lista(c) : Promise.resolve([]));
  const [eventos, entregas, estados, avisos, leidos] = await Promise.all(['eventos', 'entregas', 'entregas_estado', 'avisos', 'avisos_leidos'].map(L));
  return { ...P, eventos, entregas, estados, avisos, leidos };
}

const ICONO = { feriado: '🚩', evento: '📌', entrega: '📄', permiso: '•', cumple: '🎂', aviso: '📣' };
const NOMBRE = { feriado: 'Feriados', evento: 'Eventos', entrega: 'Entregas', permiso: 'Permisos', cumple: 'Cumpleaños', aviso: 'Avisos' };

defView('calendario', 'Calendario', (cont, app) => {
  let D = null, vivo = true, mes = 0, sel = '', ocultos = new Set(['permiso']);
  const puedeEsc = app.puede('eventos', 'escribir'), puedeDel = app.puede('eventos', 'eliminar');
  const hoy = () => hoyISO();
  const inicial = () => { if (!mes) { const h = hoy(); mes = h.startsWith(String(app.anio())) ? Number(h.slice(5, 7)) : 1; } };

  const datosMes = (m) => itemsDelMes({ anio: D.anio, mes: m, feriados: D.feriados, eventos: D.eventos, entregas: D.entregas, permisos: D.permisos, docentes: D.docentes, expedientes: D.expedientes, avisos: D.avisos, estados: D.estados, plazas: D.plazas, hoy: hoy() });

  const pintar = () => {
    if (!D) return;
    inicial();
    const items = datosMes(mes), y = D.anio, primero = y + '-' + String(mes).padStart(2, '0') + '-01', ultimo = finDeMes(y, mes);
    const offset = (diaSemana(primero) + 6) % 7;     // lunes primero
    const celdas = [];
    for (let i = 0; i < offset; i++) celdas.push(null);
    for (let f = primero; f <= ultimo; f = sumarDias(f, 1)) celdas.push(f);
    while (celdas.length % 7) celdas.push(null);
    const vis = (f) => (items[f] || []).filter((x) => !ocultos.has(x.tipo));
    const tipos = [...new Set(Object.values(items).flat().map((x) => x.tipo))];
    const selItems = sel ? vis(sel) : [];
    cont.innerHTML = `<div class="toolbar"><button class="btn sm" data-m="-1" aria-label="Mes anterior" ${mes <= 1 ? 'disabled' : ''}>‹</button><h2 style="margin:0;font-size:18px;min-width:150px;text-align:center">${MESES_NOMBRE[mes - 1]} ${y}</h2><button class="btn sm" data-m="1" aria-label="Mes siguiente" ${mes >= 12 ? 'disabled' : ''}>›</button>
        <button class="btn sm ghost" data-hoy>Hoy</button><span class="grow"></span>
        ${Object.keys(NOMBRE).map((t) => `<label class="small row" style="gap:4px"><input type="checkbox" data-tipo="${t}" ${ocultos.has(t) ? '' : 'checked'}>${NOMBRE[t]}</label>`).join('')}
        <button class="btn" data-ics title="Para Google Calendar, Outlook o el teléfono">${icono('calendario')} Exportar .ics</button>${puedeGoogleCalendar(app) ? '<button class="btn" data-gcal title="Publicar eventos y entregas en Google Calendar">Google Calendar</button>' : ''}${puedeEsc ? `<button class="btn primary" data-nuevo>${icono('mas')} Evento</button>` : ''}</div>
      <div class="grid" style="grid-template-columns:minmax(0,1fr) 300px;align-items:start"><div class="calg">
        ${[1, 2, 3, 4, 5, 6, 0].map((d) => `<div class="calh">${DIAS_NOMBRE[d].slice(0, 3)}</div>`).join('')}
        ${celdas.map((f) => { if (!f) return '<div class="calc vacia"></div>'; const L = vis(f), w = diaSemana(f);
          return `<div class="calc ${w === 0 || w === 6 ? 'fin' : ''} ${f === hoy() ? 'hoy' : ''} ${f === sel ? 'sel' : ''}" data-f="${f}"><div class="cd">${Number(f.slice(8))}</div>${L.slice(0, 3).map((x) => `<div class="ci ${x.nivel}" title="${esc(x.texto)}">${ICONO[x.tipo]} ${esc(x.texto)}</div>`).join('')}${L.length > 3 ? `<div class="small muted">+${L.length - 3} más</div>` : ''}</div>`; }).join('')}</div>
      <div class="card" style="position:sticky;top:70px"><h4>${sel ? esc(DIAS_NOMBRE[diaSemana(sel)] + ' ' + formatoFecha(sel)) : 'Seleccione un día'}</h4>
        ${sel ? (selItems.length ? `<div class="alist">${selItems.map((x) => `<div class="al ${x.nivel === 'muted' ? '' : x.nivel}" ${x.tipo === 'evento' ? `data-ev="${x.id}"` : ''}>${ICONO[x.tipo]} ${esc(x.texto)}${x.tipo === 'evento' && puedeEsc ? ` <button class="ib" data-edit aria-label="Editar">${icono('editar')}</button>${puedeDel ? `<button class="ib del" data-del aria-label="Eliminar">${icono('borrar')}</button>` : ''}` : ''}</div>`).join('')}</div>` : '<div class="small muted">Nada programado.</div>') + (puedeEsc ? `<div style="margin-top:10px"><button class="btn sm" data-nuevo-dia>${icono('mas')} Agregar evento este día</button></div>` : '') : '<div class="small muted">Toque un día para ver el detalle y agregar eventos.</div>'}
        <div class="small muted" style="margin-top:12px">${tipos.length ? '' : 'Este mes no tiene nada programado.'}</div></div></div>`;
  };

  cont.addEventListener('click', async (e) => {
    const t = e.target.closest('[data-m],[data-hoy],[data-ics],[data-gcal],[data-nuevo],[data-nuevo-dia],[data-edit],[data-del],.calc[data-f]'); if (!t || !D) return;
    if (t.dataset.m) { mes += Number(t.dataset.m); sel = ''; pintar(); }
    else if (t.hasAttribute('data-hoy')) { const h = hoy(); if (h.startsWith(String(D.anio))) { mes = Number(h.slice(5, 7)); sel = h; } pintar(); }
    else if (t.hasAttribute('data-ics')) { descargar(`agenda-${D.anio}.ics`, crearIcs({ nombre: 'Agenda escolar ' + D.anio, eventos: D.eventos, feriados: D.feriados, entregas: D.entregas }), 'text/calendar;charset=utf-8'); }
    else if (t.hasAttribute('data-gcal')) dialogoGoogleCalendar(app);
    else if (t.hasAttribute('data-nuevo')) abrirFormulario(app, MODULOS.eventos, null);
    else if (t.hasAttribute('data-nuevo-dia')) abrirFormulario(app, MODULOS.eventos, null, { inicial: { fecha: sel } });
    else if (t.hasAttribute('data-edit')) abrirFormulario(app, MODULOS.eventos, D.eventos.find((x) => x._id === t.closest('[data-ev]').dataset.ev));
    else if (t.hasAttribute('data-del')) {
      const ev = D.eventos.find((x) => x._id === t.closest('[data-ev]').dataset.ev);
      if (await confirmar(`¿Eliminar el evento “${ev.titulo}”?`, { si: 'Eliminar', peligro: true })) { await app.datos.eliminar('eventos', ev._id, 'Evento eliminado'); app.sync.pedir(); }
    }
    else if (t.dataset.f) { sel = t.dataset.f; pintar(); }
  });
  cont.addEventListener('change', (e) => {
    if (e.target.matches('[data-tipo]')) { if (e.target.checked) ocultos.delete(e.target.dataset.tipo); else ocultos.add(e.target.dataset.tipo); pintar(); }
  });
  const cargar = async () => { D = await cargarAgenda(app); if (vivo) pintar(); };
  cargar();
  const off = bus.on('datos', cargar);
  return () => { vivo = false; off(); };
}, { modulo: 'eventos' });

defRegla('eventos', (app, datos, fila) => {
  const r = reglasEvento({ fila: { ...(fila || {}), ...datos }, anio: app.anio() });
  return { errores: r.errores, avisos: [] };
});
