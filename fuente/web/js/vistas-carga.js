// Carga académica: quién da cada materia en cada sección, con las horas del plan de estudios.
import { defView, defMenu } from './registro.js';
import { $, $$, esc, toast, bus, icono } from './util.js';
import { MODULOS } from './compartido/esquema.js';
import { horasAsignadas, secNombre, reglasCarga } from './compartido/reglas-academico.js';
import { plazasDe, TURNOS } from './compartido/reglas-personal.js';
import { cargarAcademico, matDe, docenteDeCarga } from './academico-datos.js';
import { abrirFormulario } from './motor.js';
import { Sesion } from './sesion.js';

defMenu('Académico', [
  { ruta: 'carga', titulo: 'Carga académica', icono: 'libro', modulo: 'carga', orden: 20 },
  { ruta: 'horario', titulo: 'Horario de clases', icono: 'grid', modulo: 'clases', orden: 30 },
  { ruta: 'aulas', titulo: 'Aulas y reservas', icono: 'aula', modulo: 'reservas', orden: 40 },
  { ruta: 'suplencias', titulo: 'Suplencias', icono: 'suplencia', modulo: 'suplencias', orden: 50 },
  { ruta: 'comisiones', titulo: 'Comités y comisiones', icono: 'grupo', modulo: 'comites', orden: 60 },
]);

defView('carga', 'Carga académica', (cont, app) => {
  let A = null, vivo = true, tab = 'secciones', turno = Sesion.turno(), grado = '';
  const puedeEsc = app.puede('carga', 'escribir');

  const docentesDe = (t) => A.docentes.filter((d) => d.estado !== 'Inactivo' && plazasDe(A.plazas, d._id, true).some((p) => p.turno === t));
  const materiasDelGrado = (g) => A.plan.filter((p) => p.grado === g).map((p) => ({ p, m: matDe(A, p.materia) })).filter((x) => x.m).sort((a, b) => a.m.nombre.localeCompare(b.m.nombre, 'es'));

  const guardar = async (sec, mat, docente, horas, ca) => {
    try {
      if (!docente) { if (ca) await app.datos.eliminar('carga', ca._id, 'Se quitó la asignación'); }
      else {
        const fila = { _id: ca ? ca._id : 'nuevo', docente, seccion: sec._id, materia: mat._id, horas };
        const r = reglasCarga({ fila, nuevo: !ca, carga: A.carga, secciones: A.secciones, materias: A.materias, docentes: A.docentes, plazas: A.plazas, plan: A.plan, bloques: A.bloques_horario });
        if (r.errores.length) { toast(r.errores.join(' '), 'err', 7000); return pintar(); }
        await app.datos.guardar('carga', ca ? ca._id : null, { docente, seccion: sec._id, materia: mat._id, horas });
        if (r.avisos.length) toast(r.avisos[0], '', 6000);
      }
      app.sync.pedir();
    } catch (e) { toast(e.message, 'err', 7000); pintar(); }
  };

  const pintarSecciones = () => {
    const grados = [...new Set(A.secciones.filter((s) => (!turno || s.turno === turno) && s.estado !== 'Inactiva').map((s) => s.grado))];
    const gr = grado && grados.includes(grado) ? grado : '';
    const bloques = grados.filter((g) => !gr || g === gr).map((g) => {
      const mats = materiasDelGrado(g), secs = A.secciones.filter((s) => s.grado === g && (!turno || s.turno === turno) && s.estado !== 'Inactiva');
      if (!mats.length) return `<div class="card" style="margin-bottom:14px"><h4>${esc(g)}</h4><div class="small muted">Este grado no tiene materias en el <a href="#/m/plan_estudios">plan de estudios</a>.</div></div>`;
      return `<div class="card" style="margin-bottom:14px"><h4>${esc(g)} <span class="small muted">· ${secs.length} sección(es)</span></h4><div class="tw"><table class="t"><thead><tr><th>Sección</th>${mats.map(({ p, m }) => `<th><span class="swatch" style="background:${esc(m.color)}"></span>${esc(m.nombre)} <span class="muted">${p.horas_semana} h</span></th>`).join('')}</tr></thead><tbody>
      ${secs.map((s) => `<tr><td class="nowrap b">${esc(secNombre(s))}<div class="small muted">${esc(s.turno)}</div></td>${mats.map(({ p, m }) => {
        const ca = A.carga.find((c) => c.seccion === s._id && c.materia === m._id);
        const ds = docentesDe(s.turno);
        const opts = ds.map((d) => `<option value="${d._id}" ${ca && ca.docente === d._id ? 'selected' : ''}>${esc(d.nombre)} (${horasAsignadas(A.carga, d._id)} h)</option>`).join('');
        const huerfano = ca && !ds.some((d) => d._id === ca.docente) ? `<option value="${ca.docente}" selected>${esc((docenteDeCarga(A, ca) || {}).nombre || '(eliminado)')}</option>` : '';
        return `<td><select class="i" data-s="${s._id}" data-m="${m._id}" data-h="${p.horas_semana}" ${puedeEsc ? '' : 'disabled'}><option value="">— sin asignar —</option>${huerfano}${opts}</select>${ca && ca.horas !== p.horas_semana ? `<div class="small txt-warn">${ca.horas} h (el plan pide ${p.horas_semana})</div>` : ''}${ca && ca._pend ? '<span class="tag pend">Pendiente</span>' : ''}</td>`;
      }).join('')}</tr>`).join('')}</tbody></table></div></div>`;
    }).join('');
    return `<div class="toolbar"><select class="i" data-turno><option value="">Ambos turnos</option>${TURNOS.map((t) => `<option ${t === turno ? 'selected' : ''}>${t}</option>`).join('')}</select>
      <select class="i" data-grado><option value="">Todos los grados</option>${grados.map((g) => `<option ${g === gr ? 'selected' : ''}>${esc(g)}</option>`).join('')}</select><span class="grow"></span>
      ${puedeEsc ? `<button class="btn" data-extra>${icono('mas')} Materia fuera del plan</button>` : ''}</div>
      <div class="small muted" style="margin-bottom:10px">Elija el docente de cada materia; se guarda al instante con las horas del plan. Entre paréntesis, las horas que ya tiene asignadas.</div>
      ${bloques || '<div class="card"><div class="empty">No hay secciones activas. Créelas en <a href="#/m/secciones">Secciones</a> y defina el <a href="#/m/plan_estudios">plan de estudios</a>.</div></div>'}`;
  };

  const pintarDocentes = () => {
    const filas = A.docentes.filter((d) => d.estado !== 'Inactivo').map((d) => {
      const mias = A.carga.filter((c) => c.docente === d._id), h = horasAsignadas(A.carga, d._id);
      return { d, mias, h };
    }).sort((a, b) => b.h - a.h || a.d.nombre.localeCompare(b.d.nombre, 'es'));
    const total = filas.reduce((s, x) => s + x.h, 0);
    return `<div class="card"><div class="row between"><h3 style="margin:0">Horas por docente</h3><span class="tag b2">${total} horas en total</span></div><div class="tw" style="margin-top:10px"><table class="t"><thead><tr><th>Docente</th><th>Turnos</th><th class="right">Horas</th><th>Detalle</th></tr></thead><tbody>
      ${filas.map(({ d, mias, h }) => `<tr><td class="b">${esc(d.nombre)}</td><td class="small">${plazasDe(A.plazas, d._id, true).map((p) => p.turno).join(' · ') || '—'}</td><td class="right b ${h === 0 ? 'muted' : ''}">${h}</td>
        <td class="small">${mias.length ? mias.map((c) => { const s = A.secciones.find((x) => x._id === c.seccion), m = matDe(A, c.materia); return `${esc(m ? m.nombre : '?')} · ${esc(secNombre(s))} (${c.horas} h)`; }).join('<br>') : '<span class="muted">Sin carga asignada</span>'}</td></tr>`).join('')}</tbody></table></div></div>`;
  };

  const pintarPendientes = () => {
    const faltan = [], difs = [];
    for (const s of A.secciones.filter((x) => x.estado !== 'Inactiva')) for (const { p, m } of materiasDelGrado(s.grado)) {
      const ca = A.carga.find((c) => c.seccion === s._id && c.materia === m._id);
      if (!ca) faltan.push({ s, m, p }); else if (ca.horas !== p.horas_semana) difs.push({ s, m, p, ca });
    }
    return `<div class="grid g2" style="align-items:start"><div class="card"><h3>Materias sin docente <span class="tag ${faltan.length ? 'warn' : 'ok'}">${faltan.length}</span></h3>
      ${faltan.length ? `<div class="alist">${faltan.slice(0, 80).map(({ s, m, p }) => `<div class="al warn"><b>${esc(secNombre(s))}</b> (${esc(s.turno)}) · ${esc(m.nombre)} · ${p.horas_semana} h</div>`).join('')}${faltan.length > 80 ? `<div class="small muted">y ${faltan.length - 80} más…</div>` : ''}</div>` : '<div class="muted">Todas las materias del plan tienen docente.</div>'}</div>
      <div class="card"><h3>Horas distintas al plan <span class="tag ${difs.length ? 'warn' : 'ok'}">${difs.length}</span></h3>
      ${difs.length ? `<div class="alist">${difs.map(({ s, m, p, ca }) => `<div class="al warn"><b>${esc(secNombre(s))}</b> · ${esc(m.nombre)}: ${ca.horas} h asignadas, el plan pide ${p.horas_semana} h</div>`).join('')}</div>` : '<div class="muted">Las horas coinciden con el plan.</div>'}</div></div>`;
  };

  const pintar = () => {
    if (!A) return;
    cont.innerHTML = `<div class="tabs"><button data-tab="secciones" class="${tab === 'secciones' ? 'on' : ''}">Por sección</button><button data-tab="docentes" class="${tab === 'docentes' ? 'on' : ''}">Por docente</button><button data-tab="pend" class="${tab === 'pend' ? 'on' : ''}">Pendientes</button></div>`
      + (tab === 'secciones' ? pintarSecciones() : tab === 'docentes' ? pintarDocentes() : pintarPendientes());
  };

  cont.addEventListener('click', (e) => {
    const t = e.target.closest('[data-tab],[data-extra]'); if (!t || !A) return;
    if (t.dataset.tab) { tab = t.dataset.tab; pintar(); } else abrirFormulario(app, MODULOS.carga, null);
  });
  cont.addEventListener('change', (e) => {
    const t = e.target;
    if (t.matches('[data-turno]')) { turno = t.value; pintar(); } else if (t.matches('[data-grado]')) { grado = t.value; pintar(); }
    else if (t.matches('select[data-s]')) {
      const sec = A.secciones.find((s) => s._id === t.dataset.s), mat = matDe(A, t.dataset.m), ca = A.carga.find((c) => c.seccion === sec._id && c.materia === mat._id);
      guardar(sec, mat, t.value, ca ? ca.horas : Number(t.dataset.h), ca);
    }
  });
  const cargar = async () => { A = await cargarAcademico(app); if (vivo) pintar(); };
  cargar();
  const off = bus.on('datos', cargar);
  return () => { vivo = false; off(); };
}, { modulo: 'carga' });
