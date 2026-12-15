// Horario de clases: cuadrícula por sección, docente o aula; asignación manual con choques al instante,
// generador automático, tablero de conflictos e impresión.
import { defView } from './registro.js';
import { $, $$, esc, toast, modal, confirmar, bus, icono } from './util.js';
import { DIAS_NOMBRE, TURNOS } from './compartido/reglas-personal.js';
import { reglasClase, conflictosHorario, horasPendientes, secNombre, DIAS_CLASE, nombreBloque, bloquesDelTurno } from './compartido/reglas-academico.js';
import { cargarAcademico, secDe, matDe, aulaDe, cargaDe, docenteDeCarga, chipMateria } from './academico-datos.js';
import { generarHorario } from './generador.js';

const CTX = (A) => ({ clases: A.clases, carga: A.carga, secciones: A.secciones, bloques: A.bloques_horario, noDisp: A.no_disponible, aulas: A.aulas, plazas: A.plazas, docentes: A.docentes, cfg: A.cfg });

defView('horario', 'Horario de clases', (cont, app) => {
  let A = null, vivo = true, vista = 'seccion', objId = '', tab = 'grid';
  const puedeEsc = app.puede('clases', 'escribir');

  const opcionesObj = () => {
    if (vista === 'seccion') return A.secciones.filter((s) => s.estado !== 'Inactiva').map((s) => ({ id: s._id, t: `${secNombre(s)} · ${s.turno}` }));
    if (vista === 'docente') return A.docentes.filter((d) => d.estado !== 'Inactivo' && A.carga.some((c) => c.docente === d._id)).map((d) => ({ id: d._id, t: d.nombre }));
    return A.aulas.filter((a) => a.estado !== 'Inactiva').map((a) => ({ id: a._id, t: a.nombre }));
  };
  const clasesDelObjeto = () => A.clases.filter((c) => {
    if (vista === 'seccion') return c.seccion === objId;
    if (vista === 'aula') return (c.aula || (secDe(A, c.seccion) || {}).aula) === objId;
    const ca = cargaDe(A, c.carga); return ca && ca.docente === objId;
  });
  const turnosDelObjeto = () => {
    if (vista === 'seccion') return [(secDe(A, objId) || {}).turno].filter(Boolean);
    return TURNOS;
  };

  const celda = (c) => {
    const ca = cargaDe(A, c.carga), m = ca ? matDe(A, ca.materia) : null, s = secDe(A, c.seccion), d = docenteDeCarga(A, ca);
    const l1 = vista === 'seccion' ? (m ? m.nombre : '?') : `${secNombre(s)} · ${m ? m.abreviatura || m.nombre : '?'}`;
    const l2 = vista === 'docente' ? (aulaDe(A, c.aula || (s && s.aula)) || {}).nombre || '' : vista === 'aula' ? (d ? d.nombre : '') : (d ? d.nombre : '—');
    return `<div class="hcell" data-clase="${c._id}" style="background:${esc(m ? m.color : '#8a94a6')}"><div class="l1">${esc(l1)}</div><div class="l2">${esc(l2)}</div>${c._pend ? '<span class="pnd">●</span>' : ''}</div>`;
  };

  const pintarGrid = () => {
    const sel = clasesDelObjeto(), conf = conflictosHorario(CTX(A)), enConf = new Set(conf.flatMap((x) => x.ids));
    const tablas = turnosDelObjeto().map((t) => {
      const bl = bloquesDelTurno(A.bloques_horario, t, false);
      if (!bl.length) return `<div class="card"><div class="empty">No hay franjas del turno ${esc(t)}. Defínalas en <a href="#/m/bloques_horario">Franjas del horario</a>.</div></div>`;
      return `<div class="tw hwrap"><table class="t hgrid"><thead><tr><th>${vista === 'seccion' ? '' : esc(t)}</th>${DIAS_CLASE.map((d) => `<th>${DIAS_NOMBRE[d]}</th>`).join('')}</tr></thead><tbody>
        ${bl.map((b) => b.tipo === 'Recreo' ? `<tr class="recreo"><th>${esc(b.inicio)}–${esc(b.fin)}</th><td colspan="5" class="center muted small">Recreo</td></tr>`
          : `<tr><th class="nowrap">${esc(b.inicio)}–${esc(b.fin)}<div class="small muted">Hora ${b.numero}</div></th>${DIAS_CLASE.map((d) => {
            const cs = sel.filter((c) => c.dia === d && c.bloque === b._id);
            const libre = !cs.length;
            return `<td class="hc ${libre && vista === 'seccion' && puedeEsc ? 'libre' : ''}" data-dia="${d}" data-bloque="${b._id}">${cs.map((c) => `<div class="${enConf.has(c._id) ? 'enconf' : ''}">${celda(c)}</div>`).join('')}</td>`;
          }).join('')}</tr>`).join('')}</tbody></table></div>`;
    }).join('');
    let pie = '';
    if (vista === 'seccion' && objId) {
      const pend = horasPendientes({ carga: A.carga.filter((c) => c.seccion === objId), clases: A.clases.filter((c) => c.seccion === objId) });
      pie = pend.length ? `<div class="small" style="margin-top:10px"><b>Horas por colocar:</b> ${pend.map((p) => { const m = matDe(A, p.carga.materia), d = docenteDeCarga(A, p.carga); return `<span class="tag ${p.sobran ? 'bad' : 'warn'}">${esc(m ? m.nombre : '?')} · ${esc(d ? d.nombre : '?')}: ${p.faltan ? 'faltan ' + p.faltan : 'sobran ' + p.sobran}</span>`; }).join(' ')}</div>`
        : (A.carga.some((c) => c.seccion === objId) ? '<div class="small txt-ok" style="margin-top:10px">✓ Todas las horas de esta sección están colocadas.</div>' : '<div class="small muted" style="margin-top:10px">Esta sección todavía no tiene carga académica.</div>');
    } else if (vista === 'docente' && objId) {
      const h = sel.length;
      pie = `<div class="small muted" style="margin-top:10px">${h} clase(s) a la semana.</div>`;
    }
    return tablas + pie;
  };

  const pintarConflictos = () => {
    const conf = conflictosHorario(CTX(A)), pend = horasPendientes({ carga: A.carga, clases: A.clases }).filter((x) => x.faltan);
    const faltan = pend.reduce((s, x) => s + x.faltan, 0);
    return `<div class="grid g2" style="align-items:start"><div class="card"><h3>Choques del horario <span class="tag ${conf.length ? 'bad' : 'ok'}">${conf.length}</span></h3>
      ${conf.length ? `<div class="alist">${conf.map((x) => `<div class="al bad"><span class="tag">${esc(x.tipo)}</span> ${esc(x.texto)}</div>`).join('')}</div>` : '<div class="txt-ok">✓ No hay choques de docente, sección, aula ni disponibilidad.</div>'}</div>
      <div class="card"><h3>Horas sin colocar <span class="tag ${faltan ? 'warn' : 'ok'}">${faltan}</span></h3>
      ${pend.length ? `<div class="alist">${pend.slice(0, 100).map((p) => { const m = matDe(A, p.carga.materia), d = docenteDeCarga(A, p.carga), s = secDe(A, p.carga.seccion); return `<div class="al warn"><b>${esc(secNombre(s))}</b> · ${esc(m ? m.nombre : '?')} · ${esc(d ? d.nombre : '?')}: faltan ${p.faltan} h</div>`; }).join('')}</div>` : '<div class="txt-ok">✓ Todas las horas de la carga están colocadas.</div>'}</div></div>`;
  };

  const pintar = () => {
    if (!A) return;
    const opts = opcionesObj();
    if (!opts.some((o) => o.id === objId)) objId = (opts[0] || {}).id || '';
    const hayPend = horasPendientes({ carga: A.carga, clases: A.clases }).some((x) => x.faltan);
    cont.innerHTML = `<div class="tabs"><button data-tab="grid" class="${tab === 'grid' ? 'on' : ''}">Cuadrícula</button><button data-tab="conf" class="${tab === 'conf' ? 'on' : ''}">Choques y pendientes</button></div>
      ${tab === 'grid' ? `<div class="toolbar noprint"><select class="i" data-vista aria-label="Ver por"><option value="seccion" ${vista === 'seccion' ? 'selected' : ''}>Por sección</option><option value="docente" ${vista === 'docente' ? 'selected' : ''}>Por docente</option><option value="aula" ${vista === 'aula' ? 'selected' : ''}>Por aula</option></select>
        <select class="i" data-obj aria-label="Elegir" style="min-width:220px">${opts.map((o) => `<option value="${o.id}" ${o.id === objId ? 'selected' : ''}>${esc(o.t)}</option>`).join('')}</select>
        <button class="btn sm ghost" data-mov="-1" aria-label="Anterior">‹</button><button class="btn sm ghost" data-mov="1" aria-label="Siguiente">›</button><span class="grow"></span>
        ${puedeEsc ? `<button class="btn" data-gen>${icono('grid')} Generar automático</button>` : ''}${puedeEsc && vista === 'seccion' && objId ? '<button class="btn danger" data-limpiar>Vaciar esta sección</button>' : ''}<button class="btn" data-imprimir>${icono('imprimir')} Imprimir</button></div>
        <h3 class="printonly" style="margin:0 0 8px">${esc((opts.find((o) => o.id === objId) || {}).t || '')}</h3>
        ${objId ? pintarGrid() : '<div class="card"><div class="empty">Todavía no hay datos para mostrar. Cree <a href="#/m/secciones">secciones</a>, el <a href="#/m/plan_estudios">plan de estudios</a> y la <a href="#/carga">carga académica</a>.</div></div>'}
        ${puedeEsc && hayPend && vista === 'seccion' ? '<div class="small muted noprint" style="margin-top:8px">Haga clic en una franja vacía para colocar una clase; el sistema solo ofrece las que no chocan.</div>' : ''}`
        : pintarConflictos()}`;
  };

  // ---------------------------------------------------------------- asignar / editar una franja
  const abrirAsignar = (dia, bloqueId) => {
    const sec = secDe(A, objId), bl = A.bloques_horario.find((b) => b._id === bloqueId);
    const cargas = A.carga.filter((c) => c.seccion === objId);
    const cand = cargas.map((ca) => {
      const usadas = A.clases.filter((c) => c.carga === ca._id).length, falta = ca.horas - usadas;
      const r = reglasClase({ ...CTX(A), fila: { _id: 'nuevo', seccion: objId, dia, bloque: bloqueId, carga: ca._id, aula: '' }, nuevo: true });
      return { ca, falta, r };
    });
    const m = modal({
      titulo: `Colocar clase · ${DIAS_NOMBRE[dia]} ${bl.inicio}–${bl.fin}`, ancho: '',
      cuerpo: `<div class="small muted" style="margin-bottom:8px">${esc(secNombre(sec))}. Se ofrecen las materias de su carga; las que chocan aparecen deshabilitadas con el motivo.</div><div class="stack" style="gap:6px">
        ${cand.length ? cand.map(({ ca, falta, r }, i) => { const mt = matDe(A, ca.materia), d = docenteDeCarga(A, ca); const bloquea = r.errores.length;
          return `<button class="opcion ${bloquea ? 'no' : ''}" data-i="${i}" ${bloquea ? 'disabled' : ''}>${chipMateria(mt)} <b>${esc(mt ? mt.nombre : '?')}</b> · ${esc(d ? d.nombre : '?')} <span class="muted small">(${falta > 0 ? 'faltan ' + falta + ' h' : 'completa'})</span>${bloquea ? `<div class="small txt-bad">${esc(r.errores[0])}</div>` : r.avisos.length ? `<div class="small txt-warn">${esc(r.avisos[0])}</div>` : ''}</button>`; }).join('') : '<div class="empty small">Esta sección no tiene carga académica. Asígnela en <a href="#/carga">Carga académica</a>.</div>'}</div>`,
      pie: '<button class="btn" data-no>Cancelar</button>',
    });
    $('[data-no]', m.el).onclick = m.cerrar;
    $$('.opcion', m.el).forEach((b) => { b.onclick = async () => {
      const { ca } = cand[Number(b.dataset.i)];
      try { await app.datos.guardar('clases', null, { seccion: objId, dia, bloque: bloqueId, carga: ca._id, aula: '' }); m.cerrar(); app.sync.pedir(); } catch (e) { toast(e.message, 'err', 6000); }
    }; });
  };

  const abrirClase = (id) => {
    const c = A.clases.find((x) => x._id === id); if (!c) return;
    const ca = cargaDe(A, c.carga), mt = ca ? matDe(A, ca.materia) : null, d = docenteDeCarga(A, ca), bl = A.bloques_horario.find((b) => b._id === c.bloque), s = secDe(A, c.seccion);
    const aulaAct = c.aula || '';
    const m = modal({
      titulo: `${mt ? mt.nombre : 'Clase'} · ${secNombre(s)}`,
      cuerpo: `<div class="stack"><div>${esc(DIAS_NOMBRE[c.dia])} · ${esc(nombreBloque(bl))}</div><div>Docente: <b>${esc(d ? d.nombre : '—')}</b></div>
        <label class="f">Aula de esta clase (vacío = aula fija de la sección${s && s.aula ? ': ' + esc((aulaDe(A, s.aula) || {}).nombre || '') : ''})<select class="i" data-aula ${puedeEsc ? '' : 'disabled'}><option value="">—</option>${A.aulas.filter((a) => a.estado !== 'Inactiva' || a._id === aulaAct).map((a) => `<option value="${a._id}" ${a._id === aulaAct ? 'selected' : ''}>${esc(a.nombre)}</option>`).join('')}</select></label></div>`,
      pie: `<button class="btn" data-no>Cerrar</button>${puedeEsc ? '<button class="btn danger" data-quitar>Quitar de esta franja</button><button class="btn primary" data-ok>Guardar aula</button>' : ''}`,
    });
    $('[data-no]', m.el).onclick = m.cerrar;
    if (!puedeEsc) return;
    $('[data-quitar]', m.el).onclick = async () => { await app.datos.eliminar('clases', id, 'Quitada del horario'); m.cerrar(); app.sync.pedir(); };
    $('[data-ok]', m.el).onclick = async () => {
      const aula = $('[data-aula]', m.el).value;
      const r = reglasClase({ ...CTX(A), fila: { ...c, aula }, nuevo: false });
      if (r.errores.length) return toast(r.errores.join(' '), 'err', 6000);
      try { await app.datos.guardar('clases', id, { aula }); m.cerrar(); app.sync.pedir(); } catch (e) { toast(e.message, 'err'); }
    };
  };

  // ---------------------------------------------------------------- generador automático
  const abrirGenerador = () => {
    let semilla = 1, res = null, ambito = vista === 'seccion' && objId ? 'seccion' : 'todo';
    const m = modal({ titulo: 'Generar horario automático', ancho: 'wide', cuerpo: '<div id="gbody"></div>', pie: '<button class="btn" data-no>Cerrar</button><button class="btn" data-otra>Probar otra variante</button><button class="btn primary" data-aplicar disabled>Aplicar al horario</button>' });
    const body = $('#gbody', m.el);
    const idsAmbito = () => (ambito === 'seccion' ? A.carga.filter((c) => c.seccion === objId).map((c) => c._id) : ambito === 'todo' ? undefined : A.carga.filter((c) => (secDe(A, c.seccion) || {}).turno === ambito).map((c) => c._id));
    const correr = () => {
      res = generarHorario({ ...CTX(A), semilla, cargaIds: idsAmbito() });
      const ok = res.sinColocar.length === 0;
      body.innerHTML = `<div class="row" style="margin-bottom:10px"><label class="f" style="min-width:240px">Qué generar<select class="i" data-ambito>${vista === 'seccion' && objId ? `<option value="seccion" ${ambito === 'seccion' ? 'selected' : ''}>Solo ${esc(secNombre(secDe(A, objId)))}</option>` : ''}<option value="todo" ${ambito === 'todo' ? 'selected' : ''}>Todas las secciones</option>${TURNOS.map((t) => `<option ${ambito === t ? 'selected' : ''}>${t}</option>`).join('')}</select></label>
        <div class="small muted" style="max-width:520px">Solo completa lo que falta: no mueve las clases ya colocadas. Respeta docentes ocupados, disponibilidad, horarios propios y aulas.</div></div>
        <div class="alert ${ok ? 'ok' : 'warn'}"><b>${res.nuevas.length}</b> hora(s) colocada(s) de ${res.pendientes} pendiente(s)${ok ? '. ¡Todo cabe sin choques!' : `; <b>${res.sinColocar.reduce((s, x) => s + x.faltan, 0)}</b> no se pudieron colocar.`}</div>
        ${res.sinColocar.length ? `<div class="alist" style="margin-top:8px">${res.sinColocar.map((x) => { const ca = cargaDe(A, x.carga), mt = ca ? matDe(A, ca.materia) : null; return `<div class="al warn"><b>${esc(secNombre(secDe(A, ca.seccion)))}</b> · ${esc(mt ? mt.nombre : '?')} · ${esc(x.docente)}: faltan ${x.faltan} h <span class="muted">(${esc(x.motivos.slice(0, 2).join(', ') || 'sin franjas')})</span></div>`; }).join('')}</div>` : ''}
        <div class="small muted" style="margin-top:8px">Variante ${semilla}. Si no le gusta el reparto, pruebe otra variante; nada se guarda hasta que presione «Aplicar».</div>`;
      $('[data-aplicar]', m.el).disabled = !res.nuevas.length;
    };
    body.addEventListener('change', (e) => { if (e.target.matches('[data-ambito]')) { ambito = e.target.value; semilla = 1; correr(); } });
    $('[data-no]', m.el).onclick = m.cerrar;
    $('[data-otra]', m.el).onclick = () => { semilla++; correr(); };
    $('[data-aplicar]', m.el).onclick = async (ev) => {
      ev.target.disabled = true;
      let n = 0;
      try { for (const c of res.nuevas) { await app.datos.guardar('clases', null, { seccion: c.seccion, dia: c.dia, bloque: c.bloque, carga: c.carga, aula: c.aula || '' }); n++; } }
      catch (e) { toast(e.message, 'err', 7000); }
      m.cerrar(); toast(`${n} clase(s) agregada(s) al horario.`, 'ok'); app.sync.pedir();
    };
    correr();
  };

  cont.addEventListener('click', async (e) => {
    const t = e.target.closest('[data-tab],[data-mov],[data-gen],[data-limpiar],[data-imprimir],[data-clase],td.hc.libre'); if (!t || !A) return;
    if (t.dataset.tab) { tab = t.dataset.tab; pintar(); }
    else if (t.dataset.mov) { const o = opcionesObj(), i = o.findIndex((x) => x.id === objId) + Number(t.dataset.mov); if (o[i]) { objId = o[i].id; pintar(); } }
    else if (t.hasAttribute('data-gen')) abrirGenerador();
    else if (t.hasAttribute('data-imprimir')) window.print();
    else if (t.hasAttribute('data-limpiar')) {
      const mias = A.clases.filter((c) => c.seccion === objId);
      if (!mias.length) return toast('Esta sección no tiene clases.');
      if (!(await confirmar(`Se quitarán las ${mias.length} clases de ${secNombre(secDe(A, objId))}. La carga académica no cambia. ¿Continuar?`, { si: 'Vaciar', peligro: true }))) return;
      let fallidas = 0;
      for (const c of mias) { try { await app.datos.eliminar('clases', c._id, 'Horario de la sección vaciado'); } catch (err) { fallidas++; } }
      app.sync.pedir(); toast(fallidas ? `${fallidas} clase(s) no se pudieron quitar.` : 'Horario de la sección vaciado.', fallidas ? 'err' : 'ok');
    }
    else if (t.dataset.clase) abrirClase(t.dataset.clase);
    else if (t.matches('td.hc.libre')) abrirAsignar(Number(t.dataset.dia), t.dataset.bloque);
  });
  cont.addEventListener('change', (e) => {
    const t = e.target;
    if (t.matches('[data-vista]')) { vista = t.value; objId = ''; pintar(); } else if (t.matches('[data-obj]')) { objId = t.value; pintar(); }
  });
  const cargar = async () => { A = await cargarAcademico(app); if (vivo) pintar(); };
  cargar();
  const off = bus.on('datos', cargar);
  return () => { vivo = false; off(); };
}, { modulo: 'clases' });
