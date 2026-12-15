// Registro de permisos: se capturan por docente, varios a la vez, con saldos y reglas al instante.
import { defView, defRegla } from './registro.js';
import { $, $$, esc, toast, modal, confirmar, pedirTexto, icono, bus, debounce, hoyISO, formatoFecha } from './util.js';
import { MODULOS } from './compartido/esquema.js';
import { normalizar, horaAMin, uid } from './compartido/comun.js';
import {
  PARTIDAS, DIAS_NOMBRE, plazasDe, jornadaDePlaza, jornadaSaldo, reglasPermiso, formatoTiempo, minATiempo, tiempoAMin, minutosProgramados, formatoHM, textoHorario,
} from './compartido/reglas-personal.js';
import { cargarPersonal, docDe, etiquetaTurno, chipSaldo, franjaSaldos, docentesDelTurno } from './personal-datos.js';
import { abrirFormulario } from './motor.js';
import { Sesion } from './sesion.js';
import { botonesVacio, activarEjemplo } from './ejemplo.js';

const vacioNum = (v) => (v === '' || v === null || v === undefined ? 0 : Number(v));

defView('permisos', 'Registrar permisos', (cont, app) => {
  let D = null, vivo = true, docId = '', q = '', filas = [], ocultarLista = false;
  const puedeEsc = app.puede('permisos', 'escribir'), puedeDel = app.puede('permisos', 'eliminar');
  let ultimo = { tipo: '', fecha: '' };

  const doc = () => D && docDe(D, docId);
  const plazasDoc = () => (doc() ? plazasDe(D.plazas, docId, true) : []);
  const filaNueva = () => {
    const pl = plazasDoc(), f = ultimo.fecha || hoyISO(), activos = D.tipos.filter((t) => t.estado !== 'Inactivo');
    return { k: uid(), tipo: ultimo.tipo || (activos[0] || {})._id || '', turno: (pl[0] || {}).turno || '', id_permiso: '', inicio: f, fin: f, dias: '', horas: '', minutos: '', partida: (pl[0] || {}).forma_pago || 'SB', obs: '' };
  };
  const tocada = (r) => vacioNum(r.dias) || vacioNum(r.horas) || vacioNum(r.minutos) || r.id_permiso || r.obs;
  const comoFila = (r) => ({ _id: 'nuevo_' + r.k, docente: docId, turno: r.turno, tipo: r.tipo, id_permiso: String(r.id_permiso || '').trim(), partida: r.partida, inicio: r.inicio, fin: r.fin || r.inicio,
    dias: vacioNum(r.dias), horas: vacioNum(r.horas), minutos: vacioNum(r.minutos), jornada_min: 0, obs: String(r.obs || '').trim() });
  const sucio = () => filas.some(tocada);

  // ------- reglas de todas las filas (cada una ve a las anteriores: se acumulan saldos y se detectan choques)
  const validar = () => {
    if (!doc()) return;
    const acumulados = [];
    filas.forEach((r) => {
      const f = comoFila(r);
      const res = reglasPermiso({ fila: f, nuevo: true, permisos: [...D.permisos, ...acumulados], docentes: D.docentes, plazas: D.plazas, tipos: D.tipos, feriados: D.feriadosSet, cfg: D.cfg, anio: D.anio });
      r._res = res; r._f = f;
      if (tocada(r) && !res.errores.length) acumulados.push(f);
      const caja = $(`[data-m="${r.k}"]`, cont), el = $(`.pr[data-k="${r.k}"]`, cont);
      const J = jornadaDePlaza(plazasDoc().find((p) => p.turno === r.turno), D.cfg);
      const dur = tiempoAMin(f.dias, f.horas, f.minutos, J);
      if (caja) {
        caja.innerHTML = (tocada(r) ? res.errores.map((x) => `<div class="er">✕ ${esc(x)}</div>`).join('') : '') + (tocada(r) ? res.avisos.map((x) => `<div class="wr">⚠ ${esc(x)}</div>`).join('') : '')
          + (dur && !res.errores.length ? `<div class="okk">✓ Duración: <b>${formatoTiempo(dur, J)}</b>${r.inicio && plazasDoc().find((p) => p.turno === r.turno) ? ` · según su horario tenía ${formatoHM(minutosProgramados(plazasDoc().find((p) => p.turno === r.turno), D.cfg, r.inicio, r.fin || r.inicio, D.feriadosSet))} h programadas` : ''}</div>` : '');
      }
      if (el) { el.classList.toggle('bad', !!(tocada(r) && res.errores.length)); el.classList.toggle('good', !!(tocada(r) && !res.errores.length && dur)); }
    });
    const validos = filas.filter((r) => tocada(r) && !r._res.errores.length);
    const c = $('#pcount', cont); if (c) c.textContent = validos.length ? `${validos.length} permiso(s) listo(s)` : '';
    const sb = $('#psaldos', cont);
    if (sb) sb.innerHTML = franjaSaldos(D, docId, (plazasDoc()[0] || {}).turno, validos.filter((r) => r.inicio && r.inicio.startsWith(String(D.anio))).map((r) => r._f));
  };

  const optsTipo = (v) => D.tipos.filter((t) => t.estado !== 'Inactivo' || t._id === v).map((t) => `<option value="${t._id}" ${t._id === v ? 'selected' : ''}>${esc(t.nombre)}${t.limite_dias ? ` (${t.limite_dias} d)` : ''}</option>`).join('');
  const pintarFilas = () => {
    const caja = $('#prows', cont); if (!caja) return;
    const pl = plazasDoc();
    caja.innerHTML = filas.map((r, i) => `<div class="pr" data-k="${r.k}"><div class="pn">${i + 1}</div><div class="pg">
      <label class="f c4">Tipo de permiso<select class="i" data-f="tipo">${optsTipo(r.tipo)}</select></label>
      ${pl.length > 1 ? `<label class="f c2">Turno<select class="i" data-f="turno">${pl.map((p) => `<option ${p.turno === r.turno ? 'selected' : ''}>${p.turno}</option>`).join('')}</select></label>` : ''}
      <label class="f c2">ID de permiso<input class="i" data-f="id_permiso" value="${esc(r.id_permiso)}" placeholder="N.º" maxlength="30"></label>
      <label class="f c3">Fecha de inicio<input class="i" type="date" data-f="inicio" value="${esc(r.inicio)}"></label>
      <label class="f c3">Fecha de fin<input class="i" type="date" data-f="fin" value="${esc(r.fin)}"></label>
      <label class="f c2">Días<input class="i num" type="number" min="0" data-f="dias" value="${esc(r.dias)}" placeholder="0"></label>
      <label class="f c2">Horas<input class="i num" type="number" min="0" data-f="horas" value="${esc(r.horas)}" placeholder="0"></label>
      <label class="f c2">Min.<input class="i num" type="number" min="0" max="59" data-f="minutos" value="${esc(r.minutos)}" placeholder="0"></label>
      <div class="f c3"><span class="lbl">&nbsp;</span><button class="btn" type="button" data-a="calc" title="Calcular con hora de salida y de regreso">${icono('reloj')} Por horario</button></div>
      <label class="f c3">Partida<select class="i" data-f="partida">${PARTIDAS.map((x) => `<option ${x === r.partida ? 'selected' : ''}>${x}</option>`).join('')}</select></label>
      <label class="f c12">Observación o motivo<input class="i" data-f="obs" value="${esc(r.obs)}" placeholder="Detalle del permiso" maxlength="500"></label></div>
      <div class="pa"><button class="ib" data-a="dup" title="Duplicar" aria-label="Duplicar">${icono('mas')}</button><button class="ib del" data-a="del" title="Quitar" aria-label="Quitar">${icono('borrar')}</button></div><div class="pm" data-m="${r.k}"></div></div>`).join('');
    validar();
  };

  // Por qué no hay a quién registrar permisos: sin docentes, sin plaza activa, o el turno elegido arriba los oculta.
  const motivoVacio = () => {
    const act = D.docentes.filter((d) => d.estado !== 'Inactivo');
    const conPlaza = act.filter((d) => plazasDe(D.plazas, d._id, true).length);
    const tg = Sesion.turno();
    if (!D.docentes.length) return { corto: 'Aún no hay docentes.', titulo: 'Aún no hay docentes registrados', texto: 'Para registrar permisos primero agregue a los docentes (uno por uno o con la plantilla de Excel). También puede cargar datos de ejemplo para practicar.', acciones: true };
    if (!act.length) return { corto: 'Todos los docentes están deshabilitados.', titulo: 'No hay docentes activos', texto: 'Todos los docentes están deshabilitados. Reactive a quien corresponda en Docentes.' };
    if (!conPlaza.length) return { corto: 'Ningún docente tiene plaza activa.', titulo: 'Los docentes no tienen plaza activa', texto: 'Cada docente necesita al menos un turno (plaza). Edítelo en Docentes y marque Matutino o Vespertino.' };
    if (tg) return { corto: `Nadie trabaja en el turno ${tg.toLowerCase()}.`, titulo: `No hay docentes en el turno ${tg.toLowerCase()}`, texto: 'Cambie el turno de la barra superior a «Ambos» para ver a todos.' };
    return { corto: 'Sin docentes.', titulo: 'Sin docentes', texto: '' };
  };
  const pintarLista = () => {
    const lista = $('#plist', cont); if (!lista) return;
    const qq = normalizar(q);
    const tg = Sesion.turno();
    const L = D.docentes.filter((d) => d.estado !== 'Inactivo' && plazasDe(D.plazas, d._id, true).length && (!tg || plazasDe(D.plazas, d._id, true).some((p) => p.turno === tg)) && (!qq || normalizar(d.nombre + ' ' + d.nip).includes(qq)));
    lista.innerHTML = L.map((d) => {
      const n = D.permisos.filter((p) => p.docente === d._id).length;
      return `<div class="d ${d._id === docId ? 'on' : ''}" data-id="${d._id}"><div><div class="n">${esc(d.nombre)}</div><div class="s">NIP ${esc(d.nip)} · ${n} permiso(s) · ${plazasDe(D.plazas, d._id, true).map((p) => p.turno[0]).join('/')}</div></div>${chipSaldo(D, d._id)}</div>`;
    }).join('') || `<div class="empty small">${qq ? 'Nada coincide con la búsqueda.' : motivoVacio().corto}</div>`;
  };

  const pintarGuardados = () => {
    const caja = $('#psaved', cont); if (!caja || !doc()) return;
    const L = D.permisos.filter((p) => p.docente === docId).sort((a, b) => b.inicio.localeCompare(a.inicio));
    const J = jornadaSaldo(docId, D.plazas, D.cfg, (plazasDoc()[0] || {}).turno);
    const nom = (id) => (D.tipos.find((t) => t._id === id) || {}).nombre || '—';
    caja.innerHTML = L.length ? `<div class="tw"><table class="t"><thead><tr><th>Tipo</th><th>ID</th><th>Inicio</th><th>Fin</th><th>Duración</th><th>Partida</th><th>Observación</th><th></th></tr></thead><tbody>${L.map((p) => `<tr data-pid="${p._id}"><td>${esc(nom(p.tipo))}${p._pend ? ' <span class="tag pend">Pendiente</span>' : ''}${plazasDoc().length > 1 ? `<div class="small muted">${esc(p.turno)}</div>` : ''}</td><td>${esc(p.id_permiso)}</td><td class="nowrap">${formatoFecha(p.inicio)}</td><td class="nowrap">${formatoFecha(p.fin)}</td>
      <td class="b nowrap">${formatoTiempo(tiempoAMin(p.dias, p.horas, p.minutos, p.jornada_min || jornadaDePlaza(plazasDoc().find((x) => x.turno === p.turno), D.cfg) || J), p.jornada_min || J, true)}</td><td>${esc(p.partida)}</td><td class="small">${esc(p.obs)}</td>
      <td class="acts"><button class="ib" data-edit title="Editar" aria-label="Editar">${icono('editar')}</button>${puedeDel ? `<button class="ib del" data-del title="Eliminar" aria-label="Eliminar">${icono('borrar')}</button>` : ''}</td></tr>`).join('')}</tbody></table></div>` : '<div class="empty small">Sin permisos registrados este año.</div>';
  };

  const pintarPrincipal = () => {
    const m = $('#pmain', cont), d = doc();
    if (!d) {
      if ($$('#plist .d', cont).length) m.innerHTML = `<div class="card"><div class="empty">${icono('permiso')}<h3 style="margin:10px 0 4px">Seleccione un docente</h3><div>Elija un docente de la lista (o escriba su nombre y presione Enter). Agregue todos sus permisos y guarde; con “Guardar y siguiente” pasa al próximo docente.</div></div></div>`;
      else {
        const v = motivoVacio();
        m.innerHTML = `<div class="card"><div class="empty">${icono('permiso')}<h3 style="margin:10px 0 4px">${esc(v.titulo)}</h3><div>${esc(v.texto)}</div>${v.acciones ? botonesVacio(app) : `<div class="row" style="justify-content:center;margin-top:12px"><a class="btn primary" href="#/docentes">${icono('docentes')} Ir a Docentes</a></div>`}</div></div>`;
      }
      return;
    }
    const pl = plazasDoc();
    m.innerHTML = `<div class="card pcard"><div class="row between" style="align-items:flex-start"><div><div class="pname">${esc(d.nombre)}</div>
        <div class="small muted">NIP ${esc(d.nip)} · ${pl.map((p) => `${p.turno} (${p.forma_pago}, 1 día = ${formatoHM(jornadaDePlaza(p, D.cfg))} h)`).join(' · ')}</div>
        <div class="small muted">${pl.map((p) => esc(textoHorario(p, D.cfg))).join(' | ')}</div></div>
        <div class="row"><button class="btn sm ghost" data-a="prev">‹ Anterior</button><button class="btn sm ghost" data-a="next">Siguiente ›</button>${app.puede('expedientes', 'leer') ? `<a class="btn sm" href="#/expediente/${d._id}">Expediente</a>` : ''}</div></div>
      <div id="psaldos" style="margin-top:10px"></div>
      <div class="row between" style="margin:18px 0 6px"><h3 style="margin:0;font-size:16px">Nuevos permisos</h3><span class="small muted">Enter en Observación = nueva fila · Ctrl+S = guardar</span></div>
      <div id="prows" class="stack" style="gap:10px"></div>
      <div class="pfoot"><button class="btn" data-a="add">${icono('mas')} Agregar otro permiso</button><span class="grow"></span><span class="small" id="pcount"></span><button class="btn" data-a="save">Guardar</button><button class="btn primary big" data-a="savenext">Guardar y siguiente docente →</button></div></div>
      <div class="card" style="margin-top:14px"><h3>Permisos registrados en ${D.anio}</h3><div id="psaved"></div></div>`;
    pintarFilas(); pintarGuardados();
  };

  const elegir = async (id) => {
    if (id === docId) return;
    if (sucio() && !(await confirmar('Hay permisos sin guardar para el docente actual. ¿Descartarlos y cambiar de docente?', { si: 'Descartar y cambiar', peligro: true }))) return;
    docId = id; filas = [filaNueva()]; pintarLista(); pintarPrincipal();
    const f = $('#prows select', cont); if (f) f.focus();
  };
  const mover = async (k) => {
    const L = $$('#plist .d', cont).map((x) => x.dataset.id), i = L.indexOf(docId), nx = L[i + k];
    if (nx) await elegir(nx); else toast('No hay más docentes en la lista.');
  };

  const guardar = async (siguiente) => {
    const d = doc(); if (!d) return;
    validar();
    const tocadas = filas.filter(tocada);
    if (!tocadas.length) { if (siguiente) return mover(1); return toast('No hay permisos para guardar.', 'err'); }
    const malas = tocadas.filter((r) => r._res.errores.length);
    if (malas.length) return toast(`Corrija ${malas.length} permiso(s) marcados en rojo.`, 'err', 6000);
    const avisos = [...new Set(tocadas.flatMap((r) => r._res.avisos))];
    if (avisos.length && !(await confirmar('Avisos: ' + avisos.join(' · ') + ' ¿Guardar de todos modos?', { si: 'Guardar' }))) return;
    try {
      for (const r of tocadas) {
        const f = r._f;
        await app.datos.guardar('permisos', null, { docente: f.docente, turno: f.turno, tipo: f.tipo, id_permiso: f.id_permiso, partida: f.partida, inicio: f.inicio, fin: f.fin, dias: f.dias, horas: f.horas, minutos: f.minutos, jornada_min: 0, obs: f.obs });
        ultimo = { tipo: r.tipo, fecha: r.inicio };
      }
      toast(`${tocadas.length} permiso(s) guardado(s) para ${d.nombre}.`, 'ok'); app.sync.pedir();
      filas = [filaNueva()];
      if (siguiente) await mover(1); else { pintarFilas(); }
    } catch (e) { toast(e.message, 'err', 7000); }
  };

  cont.innerHTML = puedeEsc ? `<div class="entry"><div class="card plist"><h3 style="margin:0 0 8px">Docentes</h3>
      <input class="i" id="pq" placeholder="Buscar nombre o NIP · Enter" aria-label="Buscar docente" style="width:100%"><div class="dlist" id="plist"></div>
      <div class="small muted" style="margin-top:8px">El número es el saldo de permisos personales.</div></div><div id="pmain"></div></div>`
    : '<div class="alert warn">Su rol solo permite consultar permisos. Use “Saldos de permisos” o el expediente de cada docente.</div>';

  if (puedeEsc) {
    activarEjemplo(cont, app);
    cont.addEventListener('click', async (e) => {
      const t = e.target.closest('[data-id],[data-a],[data-edit],[data-del]'); if (!t || !D) return;
      if (t.closest('#plist') && t.dataset.id) return elegir(t.dataset.id);
      const pr = t.closest('.pr'), r = pr && filas.find((x) => x.k === pr.dataset.k), a = t.dataset.a;
      if (a === 'add') { filas.push(filaNueva()); pintarFilas(); const n = $$('#prows .pr', cont).pop(); $('select', n).focus(); }
      else if (a === 'save') guardar(false); else if (a === 'savenext') guardar(true);
      else if (a === 'prev') mover(-1); else if (a === 'next') mover(1);
      else if (a === 'dup' && r) { filas.push({ ...r, k: uid(), id_permiso: '' }); pintarFilas(); }
      else if (a === 'del' && r) { filas = filas.filter((x) => x !== r); if (!filas.length) filas = [filaNueva()]; pintarFilas(); }
      else if (a === 'calc' && r) {
        const pl = plazasDoc().find((p) => p.turno === r.turno), J = jornadaDePlaza(pl, D.cfg);
        const m = modal({ titulo: 'Calcular duración por horario', cuerpo: `<div class="grid g2"><label class="f">Hora en que sale<input class="i" type="time" data-s></label><label class="f">Hora en que regresa<input class="i" type="time" data-r></label></div><div class="alert info" data-o style="margin-top:12px">Escriba las dos horas.</div>`,
          pie: '<button class="btn" data-no>Cancelar</button><button class="btn primary" data-si disabled>Usar</button>' });
        let min = 0;
        const calc = () => { const a2 = horaAMin($('[data-s]', m.el).value), b = horaAMin($('[data-r]', m.el).value); min = a2 !== null && b !== null && b > a2 ? b - a2 : 0; $('[data-o]', m.el).textContent = min ? `${formatoTiempo(min, J)} (${min} minutos)` : 'La hora de regreso debe ser posterior a la de salida.'; $('[data-si]', m.el).disabled = !min; };
        $('[data-s]', m.el).oninput = calc; $('[data-r]', m.el).oninput = calc;
        $('[data-no]', m.el).onclick = m.cerrar;
        $('[data-si]', m.el).onclick = () => { const x = minATiempo(min, J); r.dias = x.d || ''; r.horas = x.h || ''; r.minutos = x.m || ''; m.cerrar(); pintarFilas(); };
      } else if (t.hasAttribute('data-edit')) {
        const p = D.permisos.find((x) => x._id === t.closest('tr').dataset.pid);
        abrirFormulario(app, MODULOS.permisos, p, { ocultos: ['docente', 'jornada_min'] });
      } else if (t.hasAttribute('data-del')) {
        const p = D.permisos.find((x) => x._id === t.closest('tr').dataset.pid), tp = D.tipos.find((x) => x._id === p.tipo);
        const motivo = await pedirTexto('Eliminar permiso', `Motivo para eliminar el permiso (${tp ? tp.nombre : ''} del ${formatoFecha(p.inicio)}). Quedará en la bitácora con todos sus datos.`, { si: 'Eliminar', peligro: true });
        if (motivo === null) return;
        await app.datos.eliminar('permisos', p._id, motivo); toast('Permiso eliminado.', 'ok'); app.sync.pedir();
      }
    });
    cont.addEventListener('input', (e) => {
      const f = e.target.closest('[data-f]'); if (!f) return;
      const r = filas.find((x) => x.k === f.closest('.pr').dataset.k); if (!r) return;
      const k = f.dataset.f; r[k] = f.value;
      if (k === 'inicio' && (!r.fin || r.fin < r.inicio || r._finIgual !== false)) { r.fin = r.inicio; const fin = $('[data-f="fin"]', f.closest('.pr')); if (fin) fin.value = r.fin; }
      if (k === 'fin') r._finIgual = false;
      if (k === 'turno') { const p = plazasDoc().find((x) => x.turno === r.turno); if (p) r.partida = p.forma_pago; pintarFilas(); return; }
      validar();
    });
    cont.addEventListener('keydown', (e) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') { e.preventDefault(); guardar(false); }
      else if (e.key === 'Enter' && e.target.matches('[data-f="obs"]')) { e.preventDefault(); filas.push(filaNueva()); pintarFilas(); const n = $$('#prows .pr', cont).pop(); $('select', n).focus(); }
      else if (e.key === 'Enter' && e.target.id === 'pq') { const p = $('#plist .d', cont); if (p) elegir(p.dataset.id); }
    });
    $('#pq', cont).addEventListener('input', (e) => { q = e.target.value; pintarLista(); });
  }
  const cargar = async () => {
    D = await cargarPersonal(app); if (!vivo) return;
    if (docId && !doc()) { docId = ''; filas = []; }
    if (!puedeEsc) return;
    pintarLista();
    if (!doc()) pintarPrincipal(); else if (doc()) { pintarGuardados(); validar(); const s = $('#psaldos', cont); if (!s) pintarPrincipal(); }
  };
  cargar();
  const off = bus.on('datos', cargar);
  return () => { vivo = false; off(); };
}, { modulo: 'permisos' });

// Validación inmediata al editar un permiso con el formulario general.
defRegla('permisos', async (app, datos, fila) => {
  const D = await cargarPersonal(app);
  const f = { ...(fila || {}), ...datos, _id: fila ? fila._id : 'nuevo' };
  const r = reglasPermiso({ fila: f, nuevo: !fila, permisos: D.permisos, docentes: D.docentes, plazas: D.plazas, tipos: D.tipos, feriados: D.feriadosSet, cfg: D.cfg, anio: D.anio });
  return { errores: r.errores, avisos: r.avisos };
});
