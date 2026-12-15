// Llegadas tardías, salidas tempranas e inasistencias: registro del día para toda la planta y listado del mes.
import { defView, defRegla } from './registro.js';
import { $, $$, esc, toast, confirmar, pedirTexto, icono, bus, debounce, hoyISO, formatoFecha } from './util.js';
import { MODULOS } from './compartido/esquema.js';
import { normalizar, sumarDias, diaSemana, finDeMes } from './compartido/comun.js';
import {
  TURNOS, TIPOS_ASISTENCIA, DIAS_NOMBRE, MESES_NOMBRE, plazasDe, bloquesDelDia, entradaDelDia, minutosTarde, minutosSalidaTemprana, reglasAsistencia, formatoHM, fechaLarga,
} from './compartido/reglas-personal.js';
import { cargarPersonal, docDe, etiquetaTurno, docentesDelTurno } from './personal-datos.js';
import { abrirFormulario } from './motor.js';
import { Sesion } from './sesion.js';

const T_LLEGADA = TIPOS_ASISTENCIA[0], T_SALIDA = TIPOS_ASISTENCIA[1], T_INASIST = TIPOS_ASISTENCIA[2];

defView('asistencia', 'Llegadas tardías e inasistencias', (cont, app) => {
  let D = null, vivo = true, tab = 'dia', sucio = false;
  const puedeEsc = app.puede('asistencia', 'escribir'), puedeDel = app.puede('asistencia', 'eliminar');
  const est = { turno: Sesion.turno(), fecha: '', mes: '', q: '', tipo: '', just: '', soloLab: true, filtro: '' };

  const fechaPorDefecto = () => (hoyISO().startsWith(String(app.anio())) ? hoyISO() : app.anio() + '-12-31');
  const plazaDe = (d, turno) => plazasDe(D.plazas, d._id, true).find((p) => p.turno === turno);
  const turnosUsuario = () => TURNOS.filter((t) => D.plazas.some((p) => p.turno === t && p.estado !== 'Inactiva'));

  // ------------------------------------------------------------ registro por día
  const pintarDia = () => {
    const caja = $('#abody', cont), turno = est.turno, f = est.fecha, tc = D.cfg.turnos[turno];
    const feriado = D.feriados.find((x) => x.fecha === f);
    const docs = docentesDelTurno(D, turno);
    const del = D.asistencia.filter((a) => a.turno === turno && a.fecha === f);
    const dePermiso = {};
    for (const p of D.permisos) if (p.inicio <= f && p.fin >= f) dePermiso[p.docente] = p;
    const nomTipo = (id) => (D.tipos.find((t) => t._id === id) || {}).nombre || 'Permiso';
    const nLab = docs.filter((d) => bloquesDelDia(plazaDe(d, turno), D.cfg, f, D.feriadosSet).length).length;
    caja.innerHTML = `<div class="card"><div class="row between"><div class="row"><button class="btn sm" data-d="-1" aria-label="Día anterior">‹</button><input class="i" type="date" data-fecha value="${f}" min="${app.anio()}-01-01" max="${app.anio()}-12-31"><button class="btn sm" data-d="1" aria-label="Día siguiente">›</button>
        <button class="btn sm ghost" data-hoy>Hoy</button><span class="b">${DIAS_NOMBRE[diaSemana(f)]} ${fechaLarga(f)}</span>${diaSemana(f) % 6 === 0 ? '<span class="tag warn">Fin de semana</span>' : ''}${feriado ? `<span class="tag warn">Feriado: ${esc(feriado.descripcion)}</span>` : ''}</div>
        <div class="small muted">Entrada oficial ${etiquetaTurno(turno)} <b>${esc(tc.entrada)}</b>${D.cfg.toleranciaMin ? ` · tolerancia de ${D.cfg.toleranciaMin} min` : ''} · quien tiene horario propio se compara con <b>su</b> hora de entrada</div></div>
      <div class="row" style="margin-top:12px"><input class="i" data-filtro placeholder="Filtrar docente…" value="${esc(est.filtro)}" style="max-width:240px"><label class="small row"><input type="checkbox" data-sololab ${est.soloLab ? 'checked' : ''}> Solo quienes laboran este día (${nLab} de ${docs.length})</label>
        <span class="small muted">Escriba la hora de llegada: los minutos se calculan solos. Enter o ↓ pasa al siguiente docente.</span></div>
      <div class="tw" style="margin-top:10px;max-height:calc(100vh - 340px)"><table class="t" id="dgrid"><thead><tr><th>#</th><th>Docente</th><th>Le toca</th><th style="width:116px">Hora llegada</th><th style="width:78px">Min. tarde</th><th style="width:116px">Hora salida</th><th style="width:78px">Min. antes</th><th class="center">Inasist.</th><th class="center">Justif.</th><th>Observación</th></tr></thead><tbody>
      ${docs.map((d, i) => {
        const pl = plazaDe(d, turno), B = bloquesDelDia(pl, D.cfg, f, D.feriadosSet), lab = B.length > 0;
        const T = del.find((a) => a.docente === d._id && a.tipo === T_LLEGADA), S = del.find((a) => a.docente === d._id && a.tipo === T_SALIDA), I = del.find((a) => a.docente === d._id && a.tipo === T_INASIST);
        const ref = I || T || S || {}, per = dePermiso[d._id];
        return `<tr data-id="${d._id}" data-lab="${lab ? 1 : 0}" data-n="${esc(normalizar(d.nombre + ' ' + d.nip))}" class="${lab ? '' : 'nolab'}"><td class="muted">${i + 1}</td>
          <td><div class="b">${esc(d.nombre)}</div><div class="small muted">NIP ${esc(d.nip)}${pl && pl.horario ? ' · horario propio' : ''}</div>${per ? `<div class="small" style="color:var(--brand)">De permiso: ${esc(nomTipo(per.tipo))}</div>` : ''}</td>
          <td class="small nowrap">${lab ? B.map((b) => b.join('–')).join('<br>') : '<span class="muted">No labora</span>'}</td>
          <td><input class="i" type="time" data-f="hora" value="${I ? '' : esc(T ? T.hora : '')}" ${puedeEsc ? '' : 'disabled'}></td><td><input class="i num" type="number" min="0" max="720" data-f="min" value="${T && T.minutos ? T.minutos : ''}" ${puedeEsc ? '' : 'disabled'}></td>
          <td><input class="i" type="time" data-f="shora" value="${esc(S ? S.hora : '')}" ${puedeEsc ? '' : 'disabled'}></td><td><input class="i num" type="number" min="0" max="720" data-f="smin" value="${S && S.minutos ? S.minutos : ''}" ${puedeEsc ? '' : 'disabled'}></td>
          <td class="center"><input type="checkbox" data-f="ina" ${I ? 'checked' : ''} ${puedeEsc ? '' : 'disabled'} aria-label="Inasistencia"></td><td class="center"><input type="checkbox" data-f="just" ${ref.justificada ? 'checked' : ''} ${puedeEsc ? '' : 'disabled'} aria-label="Justificada"></td>
          <td><input class="i" data-f="obs" value="${esc(ref.obs || '')}" maxlength="500" ${puedeEsc ? '' : 'disabled'}></td></tr>`;
      }).join('') || '<tr><td colspan="10" class="empty">No hay docentes con plaza activa en este turno.</td></tr>'}</tbody></table></div>
      <div class="row between" style="margin-top:10px"><span class="small muted" id="dsum"></span>${puedeEsc ? '<div class="row"><button class="btn" data-descartar>Descartar cambios</button><button class="btn primary" data-guardar-dia>Guardar día</button></div>' : ''}</div></div>`;
    aplicarFiltro(); resumir();
    $$('#dgrid tbody tr[data-id]', cont).forEach(pintarFila);
  };
  const leerFila = (tr) => {
    const g = (k) => $(`[data-f="${k}"]`, tr);
    return { hora: g('hora').value, min: Number(g('min').value) || 0, shora: g('shora').value, smin: Number(g('smin').value) || 0, ina: g('ina').checked, just: g('just').checked, obs: g('obs').value.trim() };
  };
  const pintarFila = (tr) => {
    const r = leerFila(tr);
    tr.style.background = r.ina ? 'var(--bad-soft)' : r.min || r.smin ? 'var(--warn-soft)' : '';
    ['hora', 'min', 'shora', 'smin'].forEach((k) => { $(`[data-f="${k}"]`, tr).disabled = r.ina || !puedeEsc; });
  };
  const aplicarFiltro = () => {
    const q = normalizar(est.filtro);
    $$('#dgrid tbody tr[data-id]', cont).forEach((tr) => {
      const tiene = $$('input', tr).some((i) => (i.type === 'checkbox' ? i.checked : i.value) && i.dataset.f !== 'just');
      tr.style.display = (!q || (tr.dataset.n || '').includes(q)) && (!est.soloLab || tr.dataset.lab === '1' || tiene) ? '' : 'none';
    });
  };
  const resumir = () => {
    let nt = 0, mt = 0, ns = 0, ni = 0;
    $$('#dgrid tbody tr[data-id]', cont).forEach((tr) => { const r = leerFila(tr); if (r.ina) ni++; else { if (r.min) { nt++; mt += r.min; } if (r.smin) ns++; } });
    const s = $('#dsum', cont); if (s) s.textContent = `${nt} llegada(s) tardía(s) · ${mt} min · ${ns} salida(s) temprana(s) · ${ni} inasistencia(s)${sucio ? ' · hay cambios sin guardar' : ''}`;
  };

  // ------------------------------------------------------------ guardar el día
  const guardarDia = async () => {
    const turno = est.turno, f = est.fecha;
    const hoy = hoyISO(), ops = [], errores = [];
    for (const tr of $$('#dgrid tbody tr[data-id]', cont)) {
      const d = docDe(D, tr.dataset.id), r = leerFila(tr), pl = plazaDe(d, turno);
      const deseado = [];
      if (r.ina) deseado.push({ tipo: T_INASIST, hora: '', minutos: 0 });
      else {
        if (r.min > 0 || r.hora) deseado.push({ tipo: T_LLEGADA, hora: r.hora, minutos: r.min });
        if (r.smin > 0 || r.shora) deseado.push({ tipo: T_SALIDA, hora: r.shora, minutos: r.smin });
      }
      const existentes = D.asistencia.filter((a) => a.docente === d._id && a.turno === turno && a.fecha === f);
      for (const x of deseado) {
        const base = { docente: d._id, turno, fecha: f, tipo: x.tipo, hora: x.hora, minutos: x.minutos, justificada: r.just, obs: r.obs };
        const previo = existentes.find((e) => e.tipo === x.tipo);
        const res = reglasAsistencia({ fila: { ...(previo || {}), ...base, _id: previo ? previo._id : 'nuevo' }, nuevo: !previo, docentes: D.docentes, plazas: D.plazas, permisos: D.permisos, cfg: D.cfg, feriados: D.feriadosSet, anio: D.anio, hoy });
        if (res.errores.length) { errores.push(d.nombre + ': ' + res.errores.join(' ')); continue; }
        base.minutos = res.derivados.minutos;
        const cambio = !previo || ['hora', 'minutos', 'justificada', 'obs'].some((k) => String(previo[k] ?? '') !== String(base[k] ?? ''));
        if (cambio) ops.push({ id: previo && previo._id, datos: base });
      }
      for (const e of existentes) if (!deseado.some((x) => x.tipo === e.tipo)) ops.push({ borrar: e._id, nombre: d.nombre });
    }
    if (errores.length) return toast(errores.slice(0, 3).join(' | ') + (errores.length > 3 ? ` (+${errores.length - 3} más)` : ''), 'err', 9000);
    if (!ops.length) return toast('No hay cambios para guardar.');
    const borrar = ops.filter((o) => o.borrar);
    if (borrar.length && !(await confirmar(`Se eliminarán ${borrar.length} registro(s) que dejó en blanco (${[...new Set(borrar.map((b) => b.nombre))].slice(0, 4).join(', ')}). ¿Continuar?`, { si: 'Guardar', peligro: true }))) return;
    try {
      for (const o of ops) { if (o.borrar) await app.datos.eliminar('asistencia', o.borrar, 'Borrado en el registro del día'); else await app.datos.guardar('asistencia', o.id || null, o.datos); }
      sucio = false; toast(`Día ${formatoFecha(f)} guardado (${ops.length} cambio(s)).`, 'ok'); app.sync.pedir();
    } catch (e) { toast(e.message, 'err', 7000); }
  };

  // ------------------------------------------------------------ listado del mes
  const pintarMes = () => {
    const caja = $('#abody', cont), [y, m] = est.mes.split('-').map(Number), d0 = est.mes + '-01', d1 = finDeMes(y, m), q = normalizar(est.q);
    let L = D.asistencia.filter((a) => a.fecha >= d0 && a.fecha <= d1 && (!est.turno || a.turno === est.turno || !est.turno));
    L = L.filter((a) => (!q || normalizar(docDe(D, a.docente) ? docDe(D, a.docente).nombre + docDe(D, a.docente).nip : '').includes(q)) && (!est.tipo || a.tipo === est.tipo) && (!est.just || (est.just === 's') === !!a.justificada));
    L.sort((a, b) => b.fecha.localeCompare(a.fecha) || String(docDe(D, a.docente) && docDe(D, a.docente).nombre).localeCompare(String(docDe(D, b.docente) && docDe(D, b.docente).nombre), 'es'));
    const tard = L.filter((a) => a.tipo === T_LLEGADA), minT = tard.reduce((s, a) => s + (a.minutos || 0), 0), ina = L.filter((a) => a.tipo === T_INASIST);
    caja.innerHTML = `<div class="card"><div class="row"><input class="i" type="month" data-mes value="${est.mes}"><input class="i" data-q placeholder="Docente o NIP" value="${esc(est.q)}">
      <select class="i" data-tipo><option value="">Todos los tipos</option>${TIPOS_ASISTENCIA.map((t) => `<option ${est.tipo === t ? 'selected' : ''}>${t}</option>`).join('')}</select>
      <select class="i" data-just><option value="">Justificadas o no</option><option value="s" ${est.just === 's' ? 'selected' : ''}>Solo justificadas</option><option value="n" ${est.just === 'n' ? 'selected' : ''}>Solo sin justificar</option></select>
      <span class="grow"></span>${puedeEsc ? `<button class="btn" data-nuevo>${icono('mas')} Agregar registro</button>` : ''}</div>
      <div class="row" style="margin:12px 0"><span class="tag b2">${L.length} registros</span><span class="tag warn">${tard.length} llegadas tardías · ${minT} min (${formatoHM(minT)} h)</span><span class="tag bad">${ina.length} inasistencias (${ina.filter((a) => !a.justificada).length} sin justificar)</span></div>
      <div class="tw" style="max-height:560px"><table class="t"><thead><tr><th>Fecha</th><th>Docente</th><th>Turno</th><th>Tipo</th><th>Hora</th><th>Min.</th><th>Justif.</th><th>Observación</th><th></th></tr></thead><tbody>${L.length ? L.slice(0, 500).map((a) => {
        const d = docDe(D, a.docente);
        return `<tr data-aid="${a._id}"><td class="nowrap">${formatoFecha(a.fecha)} <span class="small muted">${DIAS_NOMBRE[diaSemana(a.fecha)].slice(0, 3)}</span></td><td>${esc(d ? d.nombre : '(eliminado)')}</td><td>${etiquetaTurno(a.turno)}</td>
          <td>${a.tipo === T_INASIST ? '<span class="tag bad">Inasistencia</span>' : a.tipo === T_SALIDA ? '<span class="tag">Salida temprana</span>' : '<span class="tag warn">Llegada tardía</span>'}${a._pend ? ' <span class="tag pend">Pendiente</span>' : ''}</td>
          <td>${esc(a.hora)}</td><td>${a.tipo === T_INASIST ? '' : a.minutos}</td><td>${a.justificada ? 'Sí' : 'No'}</td><td class="small">${esc(a.obs)}</td>
          <td class="acts">${puedeEsc ? `<button class="ib" data-edit aria-label="Editar" title="Editar">${icono('editar')}</button>` : ''}${puedeDel ? `<button class="ib del" data-del aria-label="Eliminar" title="Eliminar">${icono('borrar')}</button>` : ''}</td></tr>`;
      }).join('') : '<tr><td colspan="9" class="empty">Sin registros en el mes.</td></tr>'}</tbody></table></div>${L.length > 500 ? '<div class="small muted">Se muestran los primeros 500; use los filtros para acotar.</div>' : ''}</div>`;
  };

  const pintar = () => {
    if (!D) return;
    const ts = turnosUsuario();
    if (!est.turno || (tab === 'dia' && !ts.includes(est.turno))) est.turno = ts[0] || TURNOS[0];
    if (!est.fecha || !est.fecha.startsWith(String(app.anio()))) est.fecha = fechaPorDefecto();
    if (!est.mes || !est.mes.startsWith(String(app.anio()))) est.mes = est.fecha.slice(0, 7);
    cont.innerHTML = `<div class="tabs"><button data-tab="dia" class="${tab === 'dia' ? 'on' : ''}">Registro por día</button><button data-tab="mes" class="${tab === 'mes' ? 'on' : ''}">Listado del mes</button>
      <span class="grow"></span>${tab === 'dia' ? `<select class="i" data-turno aria-label="Turno" style="width:auto">${(ts.length ? ts : TURNOS).map((t) => `<option ${t === est.turno ? 'selected' : ''}>${t}</option>`).join('')}</select>` : ''}</div><div id="abody"></div>`;
    (tab === 'dia' ? pintarDia : pintarMes)();
  };

  cont.addEventListener('click', async (e) => {
    const t = e.target.closest('[data-tab],[data-d],[data-hoy],[data-descartar],[data-guardar-dia],[data-nuevo],[data-edit],[data-del]'); if (!t || !D) return;
    const cambiar = async (fn) => { if (sucio && !(await confirmar('Hay cambios sin guardar en este día. ¿Descartarlos?', { si: 'Descartar', peligro: true }))) return; sucio = false; fn(); pintar(); };
    if (t.dataset.tab) cambiar(() => { tab = t.dataset.tab; if (tab === 'mes') est.mes = est.fecha.slice(0, 7); });
    else if (t.dataset.d) cambiar(() => { let n = sumarDias(est.fecha, Number(t.dataset.d)); while (diaSemana(n) === 0) n = sumarDias(n, Number(t.dataset.d)); est.fecha = n; });
    else if (t.hasAttribute('data-hoy')) cambiar(() => { est.fecha = fechaPorDefecto(); });
    else if (t.hasAttribute('data-descartar')) cambiar(() => {});
    else if (t.hasAttribute('data-guardar-dia')) guardarDia();
    else if (t.hasAttribute('data-nuevo')) abrirFormulario(app, MODULOS.asistencia, null, { inicial: { fecha: est.mes === hoyISO().slice(0, 7) ? hoyISO() : est.mes + '-01', turno: est.turno || TURNOS[0] } });
    else if (t.hasAttribute('data-edit')) abrirFormulario(app, MODULOS.asistencia, D.asistencia.find((a) => a._id === t.closest('tr').dataset.aid));
    else if (t.hasAttribute('data-del')) {
      const a = D.asistencia.find((x) => x._id === t.closest('tr').dataset.aid), d = docDe(D, a.docente);
      const motivo = await pedirTexto('Eliminar registro', `Motivo para eliminar el registro del ${formatoFecha(a.fecha)} de ${d ? d.nombre : ''}. Quedará en la bitácora.`, { si: 'Eliminar', peligro: true });
      if (motivo === null) return;
      await app.datos.eliminar('asistencia', a._id, motivo); toast('Registro eliminado.', 'ok'); app.sync.pedir();
    }
  });
  cont.addEventListener('change', async (e) => {
    const t = e.target;
    if (t.matches('[data-turno]')) { if (sucio && !(await confirmar('Hay cambios sin guardar. ¿Descartarlos?', { si: 'Descartar', peligro: true }))) { t.value = est.turno; return; } sucio = false; est.turno = t.value; pintar(); }
    else if (t.matches('[data-fecha]')) { if (sucio && !(await confirmar('Hay cambios sin guardar en este día. ¿Descartarlos?', { si: 'Descartar', peligro: true }))) { t.value = est.fecha; return; } sucio = false; est.fecha = t.value || est.fecha; pintar(); }
    else if (t.matches('[data-sololab]')) { est.soloLab = t.checked; aplicarFiltro(); }
    else if (t.matches('[data-mes]')) { est.mes = t.value || est.mes; pintarMes(); }
    else if (t.matches('[data-tipo]')) { est.tipo = t.value; pintarMes(); }
    else if (t.matches('[data-just]')) { est.just = t.value; pintarMes(); }
    else if (t.matches('[data-f="just"],[data-f="ina"]')) { const tr = t.closest('tr'); sucio = true; if (t.dataset.f === 'ina' && t.checked) ['hora', 'min', 'shora', 'smin'].forEach((k) => { $(`[data-f="${k}"]`, tr).value = ''; }); pintarFila(tr); resumir(); }
  });
  cont.addEventListener('input', (e) => {
    const t = e.target;
    if (t.matches('[data-filtro]')) { est.filtro = t.value; aplicarFiltro(); }
    else if (t.matches('[data-q]')) { est.q = t.value; clearTimeout(pintar._t); pintar._t = setTimeout(() => { pintarMes(); const i = $('[data-q]', cont); i.focus(); i.setSelectionRange(i.value.length, i.value.length); }, 250); }
    else if (t.matches('[data-f]')) {
      const tr = t.closest('tr'); if (!tr) return;
      sucio = true;
      const d = docDe(D, tr.dataset.id), pl = plazaDe(d, est.turno), g = (k) => $(`[data-f="${k}"]`, tr);
      if (t.dataset.f === 'hora') { const ent = (pl && entradaDelDia(pl, D.cfg, est.fecha, D.feriadosSet)) || D.cfg.turnos[est.turno].entrada; g('min').value = t.value ? minutosTarde(t.value, ent, D.cfg.toleranciaMin) || '' : ''; }
      if (t.dataset.f === 'shora') g('smin').value = t.value && pl ? minutosSalidaTemprana(t.value, pl, D.cfg, est.fecha, D.feriadosSet) || '' : '';
      pintarFila(tr); resumir();
    }
  });
  cont.addEventListener('keydown', (e) => {
    if (!e.target.matches('#dgrid input') || !['Enter', 'ArrowDown', 'ArrowUp'].includes(e.key)) return;
    if (e.target.type === 'number' && e.key !== 'Enter') return;
    e.preventDefault();
    const tr = e.target.closest('tr'), idx = $$('input', tr).indexOf(e.target);
    let n = e.key === 'ArrowUp' ? tr.previousElementSibling : tr.nextElementSibling;
    while (n && n.style.display === 'none') n = e.key === 'ArrowUp' ? n.previousElementSibling : n.nextElementSibling;
    if (n) { const i = $$('input', n)[idx]; if (i && !i.disabled) { i.focus(); i.select && i.select(); } }
  });

  const cargar = async () => {
    D = await cargarPersonal(app); if (!vivo) return;
    if ($('#abody', cont) && (sucio || cont.contains(document.activeElement) && document.activeElement.matches('#dgrid input'))) return;   // no pisar lo que se está escribiendo
    pintar();
  };
  cargar();
  const off = bus.on('datos', cargar);
  return () => { vivo = false; off(); };
}, { modulo: 'asistencia' });

defRegla('asistencia', async (app, datos, fila) => {
  const D = await cargarPersonal(app);
  const base = { ...(fila || {}), ...datos, _id: fila ? fila._id : 'nuevo' };
  const r = reglasAsistencia({ fila: base, nuevo: !fila, docentes: D.docentes, plazas: D.plazas, permisos: D.permisos, cfg: D.cfg, feriados: D.feriadosSet, anio: D.anio, hoy: D.hoy });
  const dup = D.asistencia.find((a) => a._id !== base._id && a.docente === base.docente && a.turno === base.turno && a.fecha === base.fecha && a.tipo === base.tipo);
  if (dup) r.errores.push('Ya existe un registro igual para ese docente, fecha y tipo.');
  return { errores: r.errores, avisos: r.avisos };
});
