// Entregas de documentos (quién entregó qué) y avisos con confirmación de enterado.
import { defView, defRegla } from './registro.js';
import { $, $$, esc, toast, confirmar, bus, icono, hoyISO, formatoFecha } from './util.js';
import { MODULOS } from './compartido/esquema.js';
import { avanceEntrega, destinatarios, avisoVigente, ESTADOS_ENTREGA, reglasAviso } from './compartido/reglas-agenda.js';
import { etiquetaTurno } from './personal-datos.js';
import { cargarAgenda } from './vistas-calendario.js';
import { abrirFormulario } from './motor.js';

defView('entregas', 'Entregas de documentos', (cont, app) => {
  let D = null, vivo = true, id = '', filtro = 'todos';
  const puedeEsc = app.puede('entregas', 'escribir'), puedeMarcar = app.puede('entregas_estado', 'escribir');
  const av = (e) => avanceEntrega({ entrega: e, estados: D.estados, docentes: D.docentes, plazas: D.plazas, hoy: hoyISO() });

  const pintarLista = () => {
    const L = D.entregas.slice().sort((a, b) => a.fecha_limite.localeCompare(b.fecha_limite));
    return `<div class="toolbar"><select class="i" data-filtro><option value="todos">Todas</option><option value="abiertas" ${filtro === 'abiertas' ? 'selected' : ''}>Abiertas</option><option value="cerradas" ${filtro === 'cerradas' ? 'selected' : ''}>Cerradas</option></select><span class="grow"></span>${puedeEsc ? `<button class="btn primary" data-nueva>${icono('mas')} Nueva entrega</button>` : ''}</div>
      <div class="grid g2">${L.filter((e) => filtro === 'todos' || (filtro === 'abiertas') === (e.estado === 'Abierta')).map((e) => {
        const a = av(e), pct = a.total ? Math.round(((a.entregadas + a.tarde) / a.total) * 100) : 100;
        return `<div class="card click" data-ver="${e._id}"><div class="row between"><b>${esc(e.nombre)}</b><span class="tag ${e.estado === 'Cerrada' ? 'off' : a.vencida ? 'bad' : a.dias <= 3 ? 'warn' : 'b2'}">${e.estado === 'Cerrada' ? 'Cerrada' : a.dias < 0 ? 'Venció hace ' + -a.dias + ' d' : a.dias === 0 ? 'Vence hoy' : 'Vence en ' + a.dias + ' d'}</span></div>
          <div class="small muted">Límite ${formatoFecha(e.fecha_limite)} · ${esc(e.destino)}</div><div class="bar ${pct < 50 ? 'bad' : pct < 100 ? 'warn' : ''}" style="margin:8px 0"><i style="width:${pct}%"></i></div>
          <div class="small">${a.entregadas + a.tarde} de ${a.total} entregaron${a.tarde ? ` (${a.tarde} tarde)` : ''} · <b>${a.pendientes.length}</b> pendiente(s)</div></div>`; }).join('') || '<div class="card"><div class="empty">No hay entregas. Cree la primera (por ejemplo «Planificación del período» o «Notas del primer trimestre»).</div></div>'}</div>`;
  };

  const pintarDetalle = () => {
    const e = D.entregas.find((x) => x._id === id); if (!e) { id = ''; return pintarLista(); }
    const a = av(e), dest = destinatarios({ destino: e.destino, docentes: D.docentes, plazas: D.plazas });
    return `<div class="row between"><div><a href="#/entregas" data-volver>‹ Todas las entregas</a><h3 style="margin:4px 0">${esc(e.nombre)}</h3><div class="small muted">Límite ${formatoFecha(e.fecha_limite)} · ${esc(e.destino)} · ${esc(e.estado)}${e.descripcion ? ' · ' + esc(e.descripcion) : ''}</div></div>
      <div class="row">${puedeEsc ? `<button class="btn" data-editar>${icono('editar')} Editar</button><button class="btn" data-cerrar-ent>${e.estado === 'Abierta' ? 'Cerrar entrega' : 'Reabrir'}</button><button class="btn danger" data-borrar>${icono('borrar')}</button>` : ''}</div></div>
      <div class="row" style="margin:12px 0"><span class="tag ok">${a.entregadas} a tiempo</span><span class="tag warn">${a.tarde} tarde</span><span class="tag bad">${a.pendientes.length} pendiente(s)</span>${a.noAplica ? `<span class="tag">${a.noAplica} no aplica</span>` : ''}<span class="grow"></span>
        ${puedeMarcar && a.pendientes.length ? `<button class="btn sm" data-todos>Marcar pendientes como entregados hoy</button>` : ''}</div>
      <div class="tw"><table class="t"><thead><tr><th>Docente</th><th>Turno</th><th>Estado</th><th>Fecha de entrega</th><th>Observación</th></tr></thead><tbody>
      ${dest.map((d) => { const x = D.estados.find((s) => s.entrega === e._id && s.docente === d._id) || { estado: 'Pendiente', fecha_entrega: '', obs: '' };
        return `<tr data-d="${d._id}"><td class="b">${esc(d.nombre)}</td><td>${D.plazas.filter((p) => p.docente === d._id && p.estado !== 'Inactiva').map((p) => etiquetaTurno(p.turno)).join(' ')}</td>
          <td><select class="i" data-est ${puedeMarcar ? '' : 'disabled'}>${ESTADOS_ENTREGA.map((s) => `<option ${s === x.estado ? 'selected' : ''}>${s}</option>`).join('')}</select>${x._pend ? ' <span class="tag pend">Pendiente de sincronizar</span>' : ''}</td>
          <td><input class="i" type="date" data-fe value="${esc(x.fecha_entrega || '')}" ${puedeMarcar ? '' : 'disabled'}></td><td><input class="i" data-obs value="${esc(x.obs || '')}" maxlength="200" ${puedeMarcar ? '' : 'disabled'}></td></tr>`; }).join('')}</tbody></table></div>`;
  };

  const pintar = () => { if (D) cont.innerHTML = id ? pintarDetalle() : pintarLista(); };

  const guardarEstado = async (tr) => {
    const e = D.entregas.find((x) => x._id === id), did = tr.dataset.d;
    let estado = $('[data-est]', tr).value, fe = $('[data-fe]', tr).value;
    if ((estado === 'Entregado' || estado === 'Tarde') && !fe) fe = hoyISO();
    const previo = D.estados.find((s) => s.entrega === id && s.docente === did);
    const datos = { entrega: id, docente: did, estado, fecha_entrega: estado === 'Entregado' || estado === 'Tarde' ? fe : '', obs: $('[data-obs]', tr).value.trim() };
    if (estado === 'Entregado' || estado === 'Tarde') datos.estado = fe > e.fecha_limite ? 'Tarde' : 'Entregado';
    try { await app.datos.guardar('entregas_estado', previo ? previo._id : null, datos); app.sync.pedir(); } catch (err) { toast(err.message, 'err'); }
  };

  cont.addEventListener('click', async (ev) => {
    const t = ev.target.closest('[data-ver],[data-volver],[data-nueva],[data-editar],[data-cerrar-ent],[data-borrar],[data-todos]'); if (!t || !D) return;
    if (t.dataset.ver) { id = t.dataset.ver; pintar(); }
    else if (t.hasAttribute('data-volver')) { ev.preventDefault(); id = ''; pintar(); }
    else if (t.hasAttribute('data-nueva')) abrirFormulario(app, MODULOS.entregas, null, { alGuardar: (nid) => { id = nid; } });
    else if (t.hasAttribute('data-editar')) abrirFormulario(app, MODULOS.entregas, D.entregas.find((x) => x._id === id));
    else if (t.hasAttribute('data-cerrar-ent')) { const e = D.entregas.find((x) => x._id === id); await app.datos.guardar('entregas', id, { estado: e.estado === 'Abierta' ? 'Cerrada' : 'Abierta' }); app.sync.pedir(); }
    else if (t.hasAttribute('data-borrar')) {
      const e = D.entregas.find((x) => x._id === id);
      if (await confirmar(`¿Eliminar la entrega “${e.nombre}”? Si ya tiene registros de entrega se le pedirá cerrarla en su lugar.`, { si: 'Eliminar', peligro: true })) { try { await app.datos.eliminar('entregas', id, 'Entrega eliminada'); id = ''; app.sync.pedir(); } catch (err) { toast(err.message, 'err'); } }
    }
    else if (t.hasAttribute('data-todos')) {
      const e = D.entregas.find((x) => x._id === id), a = av(e);
      if (!(await confirmar(`Se marcarán ${a.pendientes.length} docente(s) como entregados hoy. ¿Continuar?`, { si: 'Marcar' }))) return;
      for (const d of a.pendientes) { const previo = D.estados.find((s) => s.entrega === id && s.docente === d._id); await app.datos.guardar('entregas_estado', previo ? previo._id : null, { entrega: id, docente: d._id, estado: hoyISO() > e.fecha_limite ? 'Tarde' : 'Entregado', fecha_entrega: hoyISO(), obs: '' }); }
      app.sync.pedir();
    }
  });
  cont.addEventListener('change', (ev) => {
    const t = ev.target;
    if (t.matches('[data-filtro]')) { filtro = t.value; pintar(); }
    else if (t.matches('[data-est],[data-fe]')) guardarEstado(t.closest('tr'));
    else if (t.matches('[data-obs]')) guardarEstado(t.closest('tr'));
  });
  const cargar = async () => { D = await cargarAgenda(app); if (vivo && !(document.activeElement && cont.contains(document.activeElement) && document.activeElement.matches('input'))) pintar(); };
  cargar();
  const off = bus.on('datos', cargar);
  return () => { vivo = false; off(); };
}, { modulo: 'entregas' });

// ---------------------------------------------------------------- avisos
defView('avisos', 'Avisos y circulares', (cont, app) => {
  let D = null, vivo = true, id = '', ver = 'vigentes';
  const puedeEsc = app.puede('avisos', 'escribir'), puedeMarcar = app.puede('avisos_leidos', 'escribir');

  const pintarLista = () => {
    const hoy = hoyISO();
    const L = D.avisos.filter((a) => (ver === 'vigentes') === avisoVigente(a, hoy)).sort((a, b) => b.fecha_inicio.localeCompare(a.fecha_inicio));
    return `<div class="toolbar"><div class="tabs" style="margin:0;border:0"><button data-ver-t="vigentes" class="${ver === 'vigentes' ? 'on' : ''}">Vigentes</button><button data-ver-t="archivo" class="${ver === 'archivo' ? 'on' : ''}">Archivo</button></div><span class="grow"></span>${puedeEsc ? `<button class="btn primary" data-nuevo>${icono('mas')} Nuevo aviso</button>` : ''}</div>
      <div class="stack">${L.length ? L.map((a) => {
        const dest = destinatarios({ destino: a.destino, docentes: D.docentes, plazas: D.plazas }), n = D.leidos.filter((l) => l.aviso === a._id && dest.some((d) => d._id === l.docente)).length;
        return `<div class="card click" data-id="${a._id}"><div class="row between"><b>${a.importancia === 'Urgente' ? '<span class="tag bad">Urgente</span> ' : ''}${esc(a.titulo)}</b><span class="small muted">${formatoFecha(a.fecha_inicio)}${a.fecha_fin ? ' – ' + formatoFecha(a.fecha_fin) : ''} · ${esc(a.destino)}</span></div>
          <div style="margin:6px 0;white-space:pre-wrap">${esc(a.mensaje.length > 220 ? a.mensaje.slice(0, 220) + '…' : a.mensaje)}</div><div class="small muted">Enterados: ${n} de ${dest.length}</div></div>`; }).join('') : `<div class="card"><div class="empty">${ver === 'vigentes' ? 'No hay avisos vigentes.' : 'El archivo está vacío.'}</div></div>`}</div>`;
  };

  const pintarDetalle = () => {
    const a = D.avisos.find((x) => x._id === id); if (!a) { id = ''; return pintarLista(); }
    const dest = destinatarios({ destino: a.destino, docentes: D.docentes, plazas: D.plazas });
    const leido = (d) => D.leidos.find((l) => l.aviso === id && l.docente === d._id);
    return `<a href="#/avisos" data-volver>‹ Todos los avisos</a><div class="card" style="margin-top:8px"><div class="row between"><h3 style="margin:0">${a.importancia === 'Urgente' ? '<span class="tag bad">Urgente</span> ' : ''}${esc(a.titulo)}</h3>
      <div class="row">${puedeEsc ? `<button class="btn" data-editar>${icono('editar')} Editar</button><button class="btn" data-copiar>Copiar texto</button><button class="btn danger" data-borrar>${icono('borrar')}</button>` : '<button class="btn" data-copiar>Copiar texto</button>'}</div></div>
      <div class="small muted">Publicado el ${formatoFecha(a.fecha_inicio)}${a.fecha_fin ? ', vigente hasta el ' + formatoFecha(a.fecha_fin) : ''} · Para: ${esc(a.destino)}</div><p style="white-space:pre-wrap">${esc(a.mensaje)}</p></div>
      <div class="card" style="margin-top:14px"><div class="row between"><h4 style="margin:0">Confirmación de enterado</h4>${puedeMarcar ? '<button class="btn sm" data-todos>Marcar a todos hoy</button>' : ''}</div>
      <div class="checks" style="margin-top:10px">${dest.map((d) => { const l = leido(d); return `<label class="row" style="gap:6px"><input type="checkbox" data-leido="${d._id}" ${l ? 'checked' : ''} ${puedeMarcar ? '' : 'disabled'}>${esc(d.nombre)}${l ? `<span class="small muted">${formatoFecha(l.fecha)}</span>` : ''}</label>`; }).join('')}</div></div>`;
  };

  const pintar = () => { if (D) cont.innerHTML = id ? pintarDetalle() : pintarLista(); };

  cont.addEventListener('click', async (ev) => {
    const t = ev.target.closest('[data-ver-t],[data-nuevo],[data-editar],[data-copiar],[data-borrar],[data-todos],[data-volver],.card[data-id]'); if (!t || !D) return;
    if (t.dataset.verT) { ver = t.dataset.verT; pintar(); }
    else if (t.hasAttribute('data-volver')) { ev.preventDefault(); id = ''; pintar(); }
    else if (t.hasAttribute('data-nuevo')) abrirFormulario(app, MODULOS.avisos, null, { inicial: { fecha_inicio: hoyISO() } });
    else if (t.hasAttribute('data-editar')) abrirFormulario(app, MODULOS.avisos, D.avisos.find((x) => x._id === id));
    else if (t.hasAttribute('data-copiar')) { const a = D.avisos.find((x) => x._id === id); try { await navigator.clipboard.writeText(`${a.titulo}\n\n${a.mensaje}`); toast('Texto copiado.', 'ok'); } catch (e) { toast('No se pudo copiar; seleccione el texto a mano.', 'err'); } }
    else if (t.hasAttribute('data-borrar')) {
      if (await confirmar('¿Eliminar este aviso? Si tiene confirmaciones de enterado, quítelas primero o cambie su vigencia.', { si: 'Eliminar', peligro: true })) { try { await app.datos.eliminar('avisos', id, 'Aviso eliminado'); id = ''; app.sync.pedir(); } catch (err) { toast(err.message, 'err'); } }
    }
    else if (t.hasAttribute('data-todos')) {
      const a = D.avisos.find((x) => x._id === id);
      for (const d of destinatarios({ destino: a.destino, docentes: D.docentes, plazas: D.plazas })) if (!D.leidos.some((l) => l.aviso === id && l.docente === d._id)) await app.datos.guardar('avisos_leidos', null, { aviso: id, docente: d._id, fecha: hoyISO() });
      app.sync.pedir();
    }
    else if (t.dataset.id) { id = t.dataset.id; pintar(); }
  });
  cont.addEventListener('change', async (ev) => {
    const t = ev.target; if (!t.matches('[data-leido]')) return;
    const l = D.leidos.find((x) => x.aviso === id && x.docente === t.dataset.leido);
    try { if (t.checked && !l) await app.datos.guardar('avisos_leidos', null, { aviso: id, docente: t.dataset.leido, fecha: hoyISO() }); else if (!t.checked && l) await app.datos.eliminar('avisos_leidos', l._id, 'Se desmarcó el enterado'); app.sync.pedir(); } catch (e) { toast(e.message, 'err'); }
  });
  const cargar = async () => { D = await cargarAgenda(app); if (vivo) pintar(); };
  cargar();
  const off = bus.on('datos', cargar);
  return () => { vivo = false; off(); };
}, { modulo: 'avisos' });

defRegla('avisos', (app, datos, fila) => {
  const r = reglasAviso({ fila: { ...(fila || {}), ...datos }, anio: app.anio() });
  return { errores: r.errores, avisos: [] };
});
