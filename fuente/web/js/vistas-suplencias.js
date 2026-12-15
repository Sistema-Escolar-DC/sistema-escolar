// Suplencias: las clases que quedan sin docente un día (por permiso o inasistencia) y quién las puede cubrir.
import { defView, defRegla } from './registro.js';
import { $, $$, esc, toast, confirmar, bus, icono, hoyISO, formatoFecha } from './util.js';
import { MODULOS } from './compartido/esquema.js';
import { diaSemana, sumarDias } from './compartido/comun.js';
import { DIAS_NOMBRE, fechaLarga } from './compartido/reglas-personal.js';
import { clasesSinCubrir, candidatosSuplente, reglasSuplencia, secNombre, nombreBloque, MOTIVOS_SUPLENCIA } from './compartido/reglas-academico.js';
import { cargarAcademico, matDe, docenteDeCarga } from './academico-datos.js';
import { abrirFormulario } from './motor.js';

const ctx = (A) => ({ clases: A.clases, carga: A.carga, bloques: A.bloques_horario, docentes: A.docentes, plazas: A.plazas, permisos: A.permisos, asistencia: A.asistencia, suplencias: A.suplencias, secciones: A.secciones, noDisp: A.no_disponible });

defView('suplencias', 'Suplencias', (cont, app) => {
  let A = null, vivo = true, fecha = '', mes = '', tab = 'dia';
  const puedeEsc = app.puede('suplencias', 'escribir'), puedeDel = app.puede('suplencias', 'eliminar');
  const fechaPorDefecto = () => (hoyISO().startsWith(String(app.anio())) ? hoyISO() : app.anio() + '-02-01');

  const pintarDia = () => {
    const f = fecha, dia = diaSemana(f), fer = A.feriados.find((x) => x.fecha === f);
    const lista = clasesSinCubrir({ fecha: f, ...ctx(A), feriados: A.feriadosSet });
    const sin = lista.filter((x) => !x.suplencia), con = lista.filter((x) => x.suplencia);
    const cab = `<div class="card"><div class="row"><button class="btn sm" data-d="-1" aria-label="Día anterior">‹</button><input class="i" type="date" data-fecha value="${f}" min="${app.anio()}-01-01" max="${app.anio()}-12-31"><button class="btn sm" data-d="1" aria-label="Día siguiente">›</button><button class="btn sm ghost" data-hoy>Hoy</button>
      <span class="b">${DIAS_NOMBRE[dia]} ${esc(fechaLarga(f))}</span>${fer ? `<span class="tag warn">Feriado: ${esc(fer.descripcion)}</span>` : ''}<span class="grow"></span>
      <span class="tag ${sin.length ? 'warn' : 'ok'}">${sin.length} sin cubrir</span><span class="tag b2">${con.length} cubiertas</span></div>
      <div class="small muted" style="margin-top:6px">Se listan las clases de quienes tienen un permiso registrado o una inasistencia ese día. Si falta alguien que no aparece, registre antes su <a href="#/permisos">permiso</a> o <a href="#/asistencia">inasistencia</a>, o agregue la suplencia a mano.</div></div>`;
    const fila = (x) => {
      const m = matDe(A, x.carga.materia), aus = A.docentes.find((d) => d._id === x.ausente);
      const base = `<td class="nowrap b">${esc(x.bloque.inicio)}–${esc(x.bloque.fin)}</td><td>${esc(secNombre(x.seccion))}<div class="small muted">${esc(x.seccion.turno)}</div></td><td>${esc(m ? m.nombre : '?')}</td><td>${esc(aus ? aus.nombre : '?')}<div class="small"><span class="tag warn">${esc(x.motivo)}</span></div></td>`;
      if (x.suplencia) {
        const sup = A.docentes.find((d) => d._id === x.suplencia.suplente);
        return `<tr data-sid="${x.suplencia._id}">${base}<td><span class="tag ok">Cubre</span> <b>${esc(sup ? sup.nombre : '?')}</b>${x.suplencia._pend ? ' <span class="tag pend">Pendiente</span>' : ''}</td><td class="acts">${puedeDel ? `<button class="ib del" data-quitar aria-label="Quitar suplencia" title="Quitar">${icono('borrar')}</button>` : ''}</td></tr>`;
      }
      const cand = candidatosSuplente({ fecha: f, clase: x.clase._id, ...ctx(A) });
      const opts = cand.map((c) => `<option value="${c.docente._id}" ${c.libre ? '' : 'disabled'}>${esc(c.docente.nombre)} — ${c.libre ? (c.mismoTurno ? 'libre' : 'libre (otro turno)') : esc(c.razon)}${c.libre ? ` · ${c.hechasMes} este mes` : ''}</option>`).join('');
      return `<tr data-cid="${x.clase._id}">${base}<td>${puedeEsc ? `<select class="i" data-sup><option value="">— elegir suplente —</option>${opts}</select>` : '<span class="muted">Sin cubrir</span>'}</td><td class="acts">${puedeEsc ? '<button class="btn sm primary" data-asignar>Asignar</button>' : ''}</td></tr>`;
    };
    return cab + `<div class="tw" style="margin-top:14px"><table class="t"><thead><tr><th>Hora</th><th>Sección</th><th>Materia</th><th>Docente ausente</th><th>Suplente</th><th></th></tr></thead><tbody>${lista.length ? lista.map(fila).join('') : `<tr><td colspan="6" class="empty">${fer || dia === 0 || dia === 6 ? 'Ese día no hay clases.' : 'Ningún docente con clases tiene permiso ni inasistencia ese día.'}</td></tr>`}</tbody></table></div>`;
  };

  const pintarMes = () => {
    const L = A.suplencias.filter((s) => s.fecha.slice(0, 7) === mes).sort((a, b) => b.fecha.localeCompare(a.fecha));
    const por = {};
    for (const s of L) por[s.suplente] = (por[s.suplente] || 0) + 1;
    const ranking = Object.keys(por).map((id) => ({ d: A.docentes.find((x) => x._id === id), n: por[id] })).sort((a, b) => b.n - a.n);
    return `<div class="toolbar"><input class="i" type="month" data-mes value="${mes}"><span class="tag b2">${L.length} suplencia(s)</span><span class="grow"></span>${puedeEsc ? `<button class="btn" data-nueva>${icono('mas')} Agregar suplencia manual</button>` : ''}</div>
      <div class="grid g2" style="align-items:start"><div class="tw"><table class="t"><thead><tr><th>Fecha</th><th>Clase</th><th>Ausente</th><th>Suplente</th><th>Motivo</th><th></th></tr></thead><tbody>
      ${L.length ? L.map((s) => { const cl = A.clases.find((c) => c._id === s.clase), ca = cl ? A.carga.find((c) => c._id === cl.carga) : null, m = ca ? matDe(A, ca.materia) : null, aus = A.docentes.find((d) => d._id === (ca ? ca.docente : s.ausente)), sup = A.docentes.find((d) => d._id === s.suplente), b = cl ? A.bloques_horario.find((x) => x._id === cl.bloque) : null;
        return `<tr data-sid="${s._id}"><td class="nowrap">${formatoFecha(s.fecha)}</td><td class="small">${esc(m ? m.nombre : '?')} · ${esc(cl ? secNombre(A.secciones.find((x) => x._id === cl.seccion)) : '')}<div class="muted">${b ? esc(b.inicio + '–' + b.fin) : ''}</div></td><td>${esc(aus ? aus.nombre : '?')}</td><td>${esc(sup ? sup.nombre : '?')}</td><td>${esc(s.motivo)}</td><td class="acts">${puedeDel ? `<button class="ib del" data-quitar aria-label="Eliminar">${icono('borrar')}</button>` : ''}</td></tr>`; }).join('') : '<tr><td colspan="6" class="empty">Sin suplencias en el mes.</td></tr>'}</tbody></table></div>
      <div class="card"><h4>Quién ha cubierto más</h4>${ranking.length ? ranking.map((r) => `<div class="row between small" style="padding:3px 0"><span>${esc(r.d ? r.d.nombre : '?')}</span><b>${r.n}</b></div>`).join('') : '<div class="muted small">Sin datos.</div>'}<div class="small muted" style="margin-top:8px">Al sugerir suplentes, el sistema prefiere a quien ha cubierto menos en el mes.</div></div></div>`;
  };

  const pintar = () => {
    if (!A) return;
    if (!fecha || !fecha.startsWith(String(app.anio()))) fecha = fechaPorDefecto();
    if (!mes || !mes.startsWith(String(app.anio()))) mes = fecha.slice(0, 7);
    cont.innerHTML = `<div class="tabs"><button data-tab="dia" class="${tab === 'dia' ? 'on' : ''}">Suplencias del día</button><button data-tab="mes" class="${tab === 'mes' ? 'on' : ''}">Historial del mes</button></div>` + (tab === 'dia' ? pintarDia() : pintarMes());
  };

  cont.addEventListener('click', async (e) => {
    const t = e.target.closest('[data-tab],[data-d],[data-hoy],[data-asignar],[data-quitar],[data-nueva]'); if (!t || !A) return;
    if (t.dataset.tab) { tab = t.dataset.tab; pintar(); }
    else if (t.dataset.d) { fecha = sumarDias(fecha, Number(t.dataset.d)); pintar(); }
    else if (t.hasAttribute('data-hoy')) { fecha = fechaPorDefecto(); pintar(); }
    else if (t.hasAttribute('data-nueva')) abrirFormulario(app, MODULOS.suplencias, null, { inicial: { fecha } });
    else if (t.hasAttribute('data-asignar')) {
      const tr = t.closest('tr'), sup = $('[data-sup]', tr).value;
      if (!sup) return toast('Elija el docente que cubrirá la clase.');
      const cl = tr.dataset.cid, datos = { fecha, clase: cl, suplente: sup, motivo: 'Permiso' };
      const x = clasesSinCubrir({ fecha, ...ctx(A), feriados: A.feriadosSet }).find((y) => y.clase._id === cl);
      datos.motivo = x && x.motivo === 'Inasistencia' ? 'Inasistencia' : 'Permiso';
      const r = reglasSuplencia({ ...ctx(A), fila: { ...datos, _id: 'nuevo', ausente: x ? x.ausente : '' }, nuevo: true });
      if (r.errores.length) return toast(r.errores.join(' '), 'err', 6000);
      try { await app.datos.guardar('suplencias', null, { ...datos, ausente: x ? x.ausente : '', obs: '' }); toast('Suplencia asignada.', 'ok'); app.sync.pedir(); } catch (err) { toast(err.message, 'err'); }
    }
    else if (t.hasAttribute('data-quitar')) {
      if (await confirmar('¿Quitar esta suplencia?', { si: 'Quitar', peligro: true })) { await app.datos.eliminar('suplencias', t.closest('tr').dataset.sid, 'Suplencia quitada'); app.sync.pedir(); }
    }
  });
  cont.addEventListener('change', (e) => {
    if (e.target.matches('[data-fecha]')) { fecha = e.target.value || fecha; pintar(); } else if (e.target.matches('[data-mes]')) { mes = e.target.value || mes; pintar(); }
  });
  const cargar = async () => { A = await cargarAcademico(app); if (vivo) pintar(); };
  cargar();
  const off = bus.on('datos', cargar);
  return () => { vivo = false; off(); };
}, { modulo: 'suplencias' });

defRegla('suplencias', async (app, datos, fila) => {
  const A = await cargarAcademico(app);
  const r = reglasSuplencia({ ...ctx(A), fila: { ...(fila || {}), ...datos, _id: fila ? fila._id : 'nuevo' }, nuevo: !fila });
  return { errores: r.errores, avisos: r.avisos };
});
