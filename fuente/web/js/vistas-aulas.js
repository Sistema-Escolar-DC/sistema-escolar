// Aulas y reservas: ocupación del día (horario de clases + reservas), búsqueda de aulas libres y lista de reservas.
import { defView, defRegla } from './registro.js';
import { $, $$, esc, toast, confirmar, pedirTexto, bus, icono, hoyISO, formatoFecha } from './util.js';
import { MODULOS } from './compartido/esquema.js';
import { diaSemana, sumarDias, normalizar } from './compartido/comun.js';
import { DIAS_NOMBRE, fechaLarga } from './compartido/reglas-personal.js';
import { ocupacionAula, aulasLibres, reglasReserva } from './compartido/reglas-academico.js';
import { cargarAcademico, aulaDe, nombreSeccion } from './academico-datos.js';
import { abrirFormulario } from './motor.js';

const ctxReserva = (A, fila, nuevo) => ({ fila, nuevo, reservas: A.reservas, clases: A.clases, bloques: A.bloques_horario, aulas: A.aulas, docentes: A.docentes, feriados: A.feriadosSet, anio: A.anio });

defView('aulas', 'Aulas y reservas', (cont, app) => {
  let A = null, vivo = true, tab = 'dia', fecha = '', busq = { inicio: '', fin: '' }, q = '', tipoFiltro = '';
  const puedeEsc = app.puede('reservas', 'escribir'), puedeDel = app.puede('reservas', 'eliminar'), puedeAulas = app.puede('aulas', 'escribir');
  const fechaPorDefecto = () => (hoyISO().startsWith(String(app.anio())) ? hoyISO() : app.anio() + '-02-01');

  const pintarDia = () => {
    const f = fecha, fer = A.feriados.find((x) => x.fecha === f), dia = diaSemana(f);
    const aulas = A.aulas.filter((a) => a.estado !== 'Inactiva' && (!tipoFiltro || a.tipo === tipoFiltro));
    const libres = busq.inicio && busq.fin && busq.inicio < busq.fin ? aulasLibres({ fecha: f, inicio: busq.inicio, fin: busq.fin, aulas: A.aulas, clases: A.clases, bloques: A.bloques_horario, reservas: A.reservas, secciones: A.secciones, feriados: A.feriadosSet }) : null;
    return `<div class="card"><div class="row between"><div class="row"><button class="btn sm" data-d="-1" aria-label="Día anterior">‹</button><input class="i" type="date" data-fecha value="${f}" min="${app.anio()}-01-01" max="${app.anio()}-12-31"><button class="btn sm" data-d="1" aria-label="Día siguiente">›</button><button class="btn sm ghost" data-hoy>Hoy</button>
        <span class="b">${DIAS_NOMBRE[dia]} ${esc(fechaLarga(f))}</span>${fer ? `<span class="tag warn">Feriado: ${esc(fer.descripcion)}</span>` : ''}</div>
        <select class="i" data-tipo aria-label="Tipo de espacio"><option value="">Todos los espacios</option>${[...new Set(A.aulas.map((a) => a.tipo))].map((t) => `<option ${t === tipoFiltro ? 'selected' : ''}>${esc(t)}</option>`).join('')}</select></div>
      <div class="row noprint" style="margin-top:12px"><b class="small">Buscar aula libre de</b><input class="i" type="time" data-bi value="${busq.inicio}"><b class="small">a</b><input class="i" type="time" data-bf value="${busq.fin}">
        ${libres ? `<span class="small">${libres.length ? libres.map((a) => `<span class="tag ok">${esc(a.nombre)}</span>`).join(' ') : '<span class="txt-bad">Ninguna aula libre en esa franja.</span>'}</span>` : '<span class="small muted">Escriba las dos horas para ver qué espacios están libres.</span>'}</div></div>
      <div class="stack" style="margin-top:14px">${aulas.length ? aulas.map((a) => {
        const oc = ocupacionAula({ aulaId: a._id, fecha: f, clases: A.clases, bloques: A.bloques_horario, reservas: A.reservas, secciones: A.secciones, feriados: A.feriadosSet });
        return `<div class="card"><div class="row between"><div><b>${esc(a.nombre)}</b> <span class="tag">${esc(a.tipo)}</span>${a.capacidad ? ` <span class="small muted">${a.capacidad} personas</span>` : ''}</div>${puedeEsc ? `<button class="btn sm" data-reservar="${a._id}">${icono('mas')} Reservar</button>` : ''}</div>
          <div class="row" style="margin-top:8px">${oc.length ? oc.map((o) => `<span class="oc ${o.tipo}" ${o.tipo === 'reserva' ? `data-res="${o.id}"` : ''} title="${o.tipo === 'reserva' ? 'Reserva' : 'Clase del horario'}">${esc(o.inicio)}–${esc(o.fin)} · ${esc(o.texto)}${o.tipo === 'reserva' && A.reservas.find((r) => r._id === o.id && r._pend) ? ' ●' : ''}</span>`).join('') : '<span class="small txt-ok">Libre todo el día</span>'}</div></div>`;
      }).join('') : '<div class="card"><div class="empty">No hay aulas. Agréguelas en la pestaña «Aulas».</div></div>'}</div>`;
  };

  const pintarReservas = () => {
    const nn = normalizar(q);
    const L = A.reservas.filter((r) => !nn || normalizar((aulaDe(A, r.aula) || {}).nombre + ' ' + r.motivo).includes(nn)).sort((a, b) => b.fecha.localeCompare(a.fecha) || a.inicio.localeCompare(b.inicio));
    return `<div class="toolbar"><div class="search"><input class="i" type="search" data-q placeholder="Buscar por aula o motivo…" value="${esc(q)}"></div><span class="grow"></span>${puedeEsc ? `<button class="btn primary" data-nueva>${icono('mas')} Nueva reserva</button>` : ''}</div>
      <div class="tw"><table class="t"><thead><tr><th>Fecha</th><th>Aula</th><th>Horario</th><th>Responsable</th><th>Motivo</th><th></th></tr></thead><tbody>
      ${L.length ? L.slice(0, 300).map((r) => `<tr data-id="${r._id}"><td class="nowrap">${formatoFecha(r.fecha)} <span class="small muted">${DIAS_NOMBRE[diaSemana(r.fecha)].slice(0, 3)}</span></td><td>${esc((aulaDe(A, r.aula) || {}).nombre || '—')}</td><td class="nowrap">${esc(r.inicio)}–${esc(r.fin)}</td>
        <td>${esc((A.docentes.find((d) => d._id === r.responsable) || {}).nombre || '')}</td><td>${esc(r.motivo)}${r._pend ? ' <span class="tag pend">Pendiente</span>' : ''}</td>
        <td class="acts">${puedeEsc ? `<button class="ib" data-edit aria-label="Editar">${icono('editar')}</button>` : ''}${puedeDel ? `<button class="ib del" data-del aria-label="Eliminar">${icono('borrar')}</button>` : ''}</td></tr>`).join('') : '<tr><td colspan="6" class="empty">Sin reservas.</td></tr>'}</tbody></table></div>`;
  };

  const pintarAulas = () => `<div class="toolbar"><span class="muted small">Los espacios que se pueden reservar y usar en el horario.</span><span class="grow"></span>${puedeAulas ? `<button class="btn primary" data-aula-nueva>${icono('mas')} Nueva aula</button>` : ''}</div>
    <div class="tw"><table class="t"><thead><tr><th>Nombre</th><th>Tipo</th><th class="right">Capacidad</th><th>Estado</th><th></th></tr></thead><tbody>
    ${A.aulas.length ? A.aulas.map((a) => `<tr data-id="${a._id}" class="${a.estado === 'Inactiva' ? 'off' : ''}"><td class="b">${esc(a.nombre)}</td><td>${esc(a.tipo)}</td><td class="right">${a.capacidad || ''}</td><td><span class="tag ${a.estado === 'Inactiva' ? 'off' : 'ok'}">${esc(a.estado)}</span></td>
      <td class="acts">${puedeAulas ? `<button class="ib" data-aula-edit aria-label="Editar">${icono('editar')}</button><button class="ib del" data-aula-del aria-label="Eliminar">${icono('borrar')}</button>` : ''}</td></tr>`).join('') : '<tr><td colspan="5" class="empty">Todavía no hay aulas.</td></tr>'}</tbody></table></div>`;

  const pintar = () => {
    if (!A) return;
    if (!fecha || !fecha.startsWith(String(app.anio()))) fecha = fechaPorDefecto();
    cont.innerHTML = `<div class="tabs"><button data-tab="dia" class="${tab === 'dia' ? 'on' : ''}">Ocupación del día</button><button data-tab="res" class="${tab === 'res' ? 'on' : ''}">Reservas</button><button data-tab="aulas" class="${tab === 'aulas' ? 'on' : ''}">Aulas</button></div>`
      + (tab === 'dia' ? pintarDia() : tab === 'res' ? pintarReservas() : pintarAulas());
  };

  cont.addEventListener('click', async (e) => {
    const t = e.target.closest('[data-tab],[data-d],[data-hoy],[data-reservar],[data-res],[data-nueva],[data-edit],[data-del],[data-aula-nueva],[data-aula-edit],[data-aula-del]'); if (!t || !A) return;
    const fila = (t.closest('tr') && A.reservas.find((r) => r._id === t.closest('tr').dataset.id));
    if (t.dataset.tab) { tab = t.dataset.tab; pintar(); }
    else if (t.dataset.d) { fecha = sumarDias(fecha, Number(t.dataset.d)); pintar(); }
    else if (t.hasAttribute('data-hoy')) { fecha = fechaPorDefecto(); pintar(); }
    else if (t.dataset.reservar) abrirFormulario(app, MODULOS.reservas, null, { inicial: { aula: t.dataset.reservar, fecha, inicio: busq.inicio || '', fin: busq.fin || '' } });
    else if (t.dataset.res) abrirFormulario(app, MODULOS.reservas, A.reservas.find((r) => r._id === t.dataset.res));
    else if (t.hasAttribute('data-nueva')) abrirFormulario(app, MODULOS.reservas, null);
    else if (t.hasAttribute('data-edit')) abrirFormulario(app, MODULOS.reservas, fila);
    else if (t.hasAttribute('data-del')) {
      if (await confirmar(`¿Eliminar la reserva de ${(aulaDe(A, fila.aula) || {}).nombre || 'el aula'} del ${formatoFecha(fila.fecha)}?`, { si: 'Eliminar', peligro: true })) { await app.datos.eliminar('reservas', fila._id, 'Reserva cancelada'); app.sync.pedir(); }
    }
    else if (t.hasAttribute('data-aula-nueva')) abrirFormulario(app, MODULOS.aulas, null);
    else if (t.hasAttribute('data-aula-edit')) abrirFormulario(app, MODULOS.aulas, aulaDe(A, t.closest('tr').dataset.id));
    else if (t.hasAttribute('data-aula-del')) {
      const a = aulaDe(A, t.closest('tr').dataset.id);
      if (await confirmar(`¿Eliminar el aula “${a.nombre}”? Si ya tiene reservas o clases se le pedirá inactivarla.`, { si: 'Eliminar', peligro: true })) {
        try { await app.datos.eliminar('aulas', a._id, 'Aula eliminada'); app.sync.pedir(); } catch (err) { toast(err.message, 'err'); }
      }
    }
  });
  cont.addEventListener('change', (e) => {
    const t = e.target;
    if (t.matches('[data-fecha]')) { fecha = t.value || fecha; pintar(); } else if (t.matches('[data-tipo]')) { tipoFiltro = t.value; pintar(); }
    else if (t.matches('[data-bi]')) { busq.inicio = t.value; pintar(); } else if (t.matches('[data-bf]')) { busq.fin = t.value; pintar(); }
  });
  cont.addEventListener('input', (e) => {
    if (!e.target.matches('[data-q]')) return;
    q = e.target.value; clearTimeout(pintar._t);
    pintar._t = setTimeout(() => { pintar(); const i = $('[data-q]', cont); if (i) { i.focus(); i.setSelectionRange(i.value.length, i.value.length); } }, 250);
  });
  const cargar = async () => { A = await cargarAcademico(app); if (vivo) pintar(); };
  cargar();
  const off = bus.on('datos', cargar);
  return () => { vivo = false; off(); };
}, { modulo: 'reservas' });

defRegla('reservas', async (app, datos, fila) => {
  const A = await cargarAcademico(app);
  const r = reglasReserva(ctxReserva(A, { ...(fila || {}), ...datos, _id: fila ? fila._id : 'nuevo' }, !fila));
  return { errores: r.errores, avisos: r.avisos };
});
