// Comités, comisiones y cargos; guías de sección y turnos de vigilancia.
import { defView } from './registro.js';
import { $, esc, toast, confirmar, bus, icono } from './util.js';
import { MODULOS } from './compartido/esquema.js';
import { DIAS_NOMBRE, TURNOS } from './compartido/reglas-personal.js';
import { DIAS_CLASE, secNombre } from './compartido/reglas-academico.js';
import { cargarAcademico } from './academico-datos.js';
import { abrirFormulario } from './motor.js';

defView('comisiones', 'Comités y comisiones', (cont, app) => {
  let A = null, vivo = true, tab = 'comites';
  const puedeEsc = app.puede('comites', 'escribir');
  const nombre = (id) => (A.docentes.find((d) => d._id === id) || {}).nombre || '(eliminado)';

  const pintarComites = () => {
    const orden = { 'Coordinador(a)': 0, 'Secretario(a)': 1, 'Tesorero(a)': 2, Vocal: 3, Miembro: 4 };
    return `<div class="toolbar"><span class="muted small">Cada comité, comisión o cargo con sus integrantes del año ${app.anio()}.</span><span class="grow"></span>${puedeEsc ? `<button class="btn primary" data-nuevo>${icono('mas')} Nuevo comité o cargo</button>` : ''}</div>
      <div class="grid g2" style="align-items:start">${A.comites.length ? A.comites.map((c) => {
        const ints = A.comite_integrantes.filter((i) => i.comite === c._id).sort((a, b) => (orden[a.cargo] ?? 9) - (orden[b.cargo] ?? 9) || nombre(a.docente).localeCompare(nombre(b.docente), 'es'));
        return `<div class="card" data-id="${c._id}"><div class="row between"><div><b>${esc(c.nombre)}</b> <span class="tag b2">${esc(c.tipo)}</span>${c.estado === 'Inactivo' ? ' <span class="tag off">Inactivo</span>' : ''}</div>
          ${puedeEsc ? `<div class="row" style="gap:2px"><button class="ib" data-edit aria-label="Editar">${icono('editar')}</button><button class="ib del" data-del aria-label="Eliminar">${icono('borrar')}</button></div>` : ''}</div>
          ${c.funciones ? `<div class="small muted" style="margin:4px 0 8px">${esc(c.funciones)}</div>` : ''}
          <div class="alist">${ints.length ? ints.map((i) => `<div class="al" data-iid="${i._id}"><div class="row between"><span><b>${esc(nombre(i.docente))}</b> · ${esc(i.cargo)}${i._pend ? ' <span class="tag pend">Pendiente</span>' : ''}</span>${puedeEsc ? `<button class="ib del" data-quitar aria-label="Quitar integrante">${icono('borrar')}</button>` : ''}</div></div>`).join('') : '<div class="small muted">Sin integrantes.</div>'}</div>
          ${puedeEsc ? `<div style="margin-top:8px"><button class="btn sm" data-integrante>${icono('mas')} Agregar integrante</button></div>` : ''}</div>`;
      }).join('') : '<div class="card"><div class="empty">Todavía no hay comités. Cree el primero (por ejemplo «Comité de disciplina» o el cargo «Orientador(a)»).</div></div>'}</div>`;
  };

  const pintarVigilancia = () => {
    const mia = (t, d) => A.vigilancia.filter((v) => v.turno === t && v.dia === d).sort((a, b) => String(a.inicio).localeCompare(String(b.inicio)));
    return `<div class="toolbar"><span class="muted small">Quién vigila qué lugar cada día.</span><span class="grow"></span>${puedeEsc ? `<button class="btn primary" data-vnuevo>${icono('mas')} Agregar turno de vigilancia</button>` : ''}</div>
      ${TURNOS.map((t) => `<div class="card" style="margin-bottom:14px"><h4>${t}</h4><div class="tw"><table class="t"><thead><tr>${DIAS_CLASE.map((d) => `<th>${DIAS_NOMBRE[d]}</th>`).join('')}</tr></thead><tbody><tr>${DIAS_CLASE.map((d) => `<td style="vertical-align:top;min-width:150px">${mia(t, d).map((v) => `<div class="al" data-vid="${v._id}"><b>${esc(nombre(v.docente))}</b><div class="small muted">${esc(v.lugar)}${v.inicio ? ' · ' + esc(v.inicio) + (v.fin ? '–' + esc(v.fin) : '') : ''}</div>${puedeEsc ? `<button class="ib" data-vedit aria-label="Editar">${icono('editar')}</button><button class="ib del" data-vdel aria-label="Quitar">${icono('borrar')}</button>` : ''}</div>`).join('') || '<span class="muted small">—</span>'}</td>`).join('')}</tr></tbody></table></div></div>`).join('')}`;
  };

  const pintarPorDocente = () => {
    const filas = A.docentes.filter((d) => d.estado !== 'Inactivo').map((d) => ({
      d, com: A.comite_integrantes.filter((i) => i.docente === d._id).map((i) => `${(A.comites.find((c) => c._id === i.comite) || {}).nombre || '?'} (${i.cargo})`),
      guia: A.secciones.filter((s) => s.tutor === d._id).map(secNombre), vig: A.vigilancia.filter((v) => v.docente === d._id).length,
    }));
    return `<div class="tw"><table class="t"><thead><tr><th>Docente</th><th>Comités y cargos</th><th>Guía de</th><th class="right">Turnos de vigilancia</th></tr></thead><tbody>${filas.map(({ d, com, guia, vig }) => `<tr><td class="b">${esc(d.nombre)}</td><td class="small">${com.length ? com.map(esc).join('<br>') : '<span class="muted">—</span>'}</td><td>${guia.length ? guia.map(esc).join(', ') : '<span class="muted">—</span>'}</td><td class="right">${vig || ''}</td></tr>`).join('')}</tbody></table></div>`;
  };

  const pintar = () => {
    if (!A) return;
    cont.innerHTML = `<div class="tabs"><button data-tab="comites" class="${tab === 'comites' ? 'on' : ''}">Comités y cargos</button><button data-tab="vig" class="${tab === 'vig' ? 'on' : ''}">Vigilancia semanal</button><button data-tab="doc" class="${tab === 'doc' ? 'on' : ''}">Por docente</button></div>`
      + (tab === 'comites' ? pintarComites() : tab === 'vig' ? pintarVigilancia() : pintarPorDocente());
  };

  cont.addEventListener('click', async (e) => {
    const t = e.target.closest('[data-tab],[data-nuevo],[data-edit],[data-del],[data-integrante],[data-quitar],[data-vnuevo],[data-vedit],[data-vdel]'); if (!t || !A) return;
    const cid = t.closest('[data-id]') && t.closest('[data-id]').dataset.id;
    if (t.dataset.tab) { tab = t.dataset.tab; pintar(); }
    else if (t.hasAttribute('data-nuevo')) abrirFormulario(app, MODULOS.comites, null);
    else if (t.hasAttribute('data-edit')) abrirFormulario(app, MODULOS.comites, A.comites.find((c) => c._id === cid));
    else if (t.hasAttribute('data-del')) {
      const c = A.comites.find((x) => x._id === cid), n = A.comite_integrantes.filter((i) => i.comite === cid).length;
      if (await confirmar(`¿Eliminar “${c.nombre}”?${n ? ` Tiene ${n} integrante(s) que se deben quitar primero.` : ''}`, { si: 'Eliminar', peligro: true })) { try { await app.datos.eliminar('comites', cid, 'Comité eliminado'); app.sync.pedir(); } catch (err) { toast(err.message, 'err'); } }
    }
    else if (t.hasAttribute('data-integrante')) abrirFormulario(app, MODULOS.comite_integrantes, null, { inicial: { comite: cid }, ocultos: ['comite'] });
    else if (t.hasAttribute('data-quitar')) { await app.datos.eliminar('comite_integrantes', t.closest('[data-iid]').dataset.iid, 'Integrante quitado'); app.sync.pedir(); }
    else if (t.hasAttribute('data-vnuevo')) abrirFormulario(app, MODULOS.vigilancia, null);
    else if (t.hasAttribute('data-vedit')) abrirFormulario(app, MODULOS.vigilancia, A.vigilancia.find((v) => v._id === t.closest('[data-vid]').dataset.vid));
    else if (t.hasAttribute('data-vdel')) { await app.datos.eliminar('vigilancia', t.closest('[data-vid]').dataset.vid, 'Turno de vigilancia quitado'); app.sync.pedir(); }
  });
  const cargar = async () => { A = await cargarAcademico(app); if (vivo) pintar(); };
  cargar();
  const off = bus.on('datos', cargar);
  return () => { vivo = false; off(); };
}, { modulo: 'comites' });
