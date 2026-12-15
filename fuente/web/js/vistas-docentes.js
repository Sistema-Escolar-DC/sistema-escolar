// Personal: docentes (con sus plazas por turno), expedientes y saldos de permisos.
import { defView, defMenu, defRegla } from './registro.js';
import { $, $$, esc, toast, modal, confirmar, pedirTexto, icono, bus, debounce, hoyISO, formatoFecha, descargar } from './util.js';
import { MODULOS } from './compartido/esquema.js';
import { validarFila, normalizarHorario, normalizar, horaAMin } from './compartido/comun.js';
import {
  TURNOS, PARTIDAS, PARTIDA_NOMBRE, NOMBRAMIENTOS, DIAS_NOMBRE, EXP_CLASES_DOC, EXP_CLASES_HIST, EXP_NIVELES,
  plazasDe, minutosSemana, minutosBloques, textoHorario, formatoHM, formatoTiempo, saldosDocente, jornadaSaldo, revisionExpediente, alertasPersonal, fmtFecha, jornadaDePlaza,
} from './compartido/reglas-personal.js';
import { cargarPersonal, docDe, etiquetaTurno, chipSaldo, franjaSaldos } from './personal-datos.js';
import { validarTelefono, validarCorreo } from './contacto.js';
import { abrirFormulario } from './motor.js';
import { Sesion } from './sesion.js';
import { dialogoPlantilla, dialogoImportar } from './docentes-excel.js';
import { dialogoEnviarExpedientes, aBase64 } from './correo.js';
import { construirInforme, nombreArchivo } from './informes.js';
import { xlsxInforme } from './exportar.js';
import { imprimirInforme } from './imprimir.js';
import { botonesVacio, activarEjemplo, hayEjemplo, puedeQuitarEjemplo } from './ejemplo.js';

defMenu('Personal', [
  { ruta: 'docentes', titulo: 'Docentes', icono: 'docentes', modulo: 'docentes' },
  { ruta: 'permisos', titulo: 'Registrar permisos', icono: 'permiso', modulo: 'permisos' },
  { ruta: 'asistencia', titulo: 'Llegadas tardías', icono: 'reloj', modulo: 'asistencia' },
  { ruta: 'expediente', titulo: 'Expedientes', icono: 'libro', modulo: 'expedientes' },
  { ruta: 'saldos', titulo: 'Saldos de permisos', icono: 'saldo', modulo: 'permisos' },
]);

const NOMBRE_DIA = { 1: 'Lunes', 2: 'Martes', 3: 'Miércoles', 4: 'Jueves', 5: 'Viernes', 6: 'Sábado' };
const horasAMin = (h) => Math.round(Number(String(h).replace(',', '.')) * 60);
const minAHoras = (m) => String(Math.round((m / 60) * 100) / 100);

// ---------------------------------------------------------------- formulario de docente
function gridHorario(t, cfg, plaza) {
  let h = null;
  try { h = plaza && plaza.horario ? JSON.parse(plaza.horario) : null; } catch { h = null; }
  const tc = cfg.turnos[t];
  const filas = [1, 2, 3, 4, 5, 6].map((w) => {
    const B = (h && h[w]) || [];
    const v = (i, k) => esc((B[i] || [])[k] || '');
    return `<tr data-w="${w}"><td class="b">${NOMBRE_DIA[w]}</td><td class="center"><input type="checkbox" data-on ${B.length ? 'checked' : ''} aria-label="Labora el ${NOMBRE_DIA[w]}"></td>
      <td><input class="i" type="time" data-b="0i" value="${v(0, 0)}"></td><td><input class="i" type="time" data-b="0f" value="${v(0, 1)}"></td>
      <td><input class="i" type="time" data-b="1i" value="${v(1, 0)}"></td><td><input class="i" type="time" data-b="1f" value="${v(1, 1)}"></td></tr>`;
  }).join('');
  return `<div class="hg" data-hg="${t}" ${h ? '' : 'style="display:none"'}>
    <div class="tw"><table class="t"><thead><tr><th>Día</th><th class="center">Labora</th><th>Entrada</th><th>Salida</th><th title="Solo si ese día se va y regresa dentro del mismo turno">Regresa (opcional)</th><th>Sale</th></tr></thead><tbody>${filas}</tbody></table></div>
    <div class="row small" style="margin-top:6px"><span class="muted">Si deja las horas vacías se usa el horario del turno (${esc(tc.entrada)}–${esc(tc.salida)}).</span>
      <button class="btn sm" type="button" data-copiar="${t}">Copiar el primer día marcado a los demás marcados</button></div>
    <div class="small b" data-sem="${t}" style="margin-top:6px"></div></div>`;
}

function leerHorario(raiz, t, cfg) {
  if ($(`[data-hm="${t}"]`, raiz).value !== 'personal') return { texto: '' };
  const tc = cfg.turnos[t], dias = {};
  for (const tr of $$(`[data-hg="${t}"] tr[data-w]`, raiz)) {
    if (!$('[data-on]', tr).checked) continue;
    const g = (k) => $(`[data-b="${k}"]`, tr).value;
    const b = [[g('0i') || tc.entrada, g('0f') || tc.salida]];
    if (g('1i') && g('1f')) b.push([g('1i'), g('1f')]);
    dias[tr.dataset.w] = b;
  }
  if (!Object.keys(dias).length) return { error: `Turno ${t}: marque al menos un día de su horario propio, o elija «turno completo».` };
  const texto = normalizarHorario(dias);
  return texto === null ? { error: `Turno ${t}: revise las horas del horario (la salida debe ser posterior a la entrada y los bloques no se traslapan).` } : { texto };
}

function formularioDocente(app, D, doc) {
  const nuevo = !doc;
  const d = doc || { estado: 'Activo', nombramiento: NOMBRAMIENTOS[0] };
  const puedeDui = app.puede('expedientes', 'escribir');
  const expActual = doc ? D.expedientes.find((e) => e.docente === doc._id && !e._del) : null;
  const duiActual = expActual && expActual.dui ? expActual.dui : '';
  const plazaDe = (t) => D.plazas.find((p) => p.docente === d._id && p.turno === t && !p._del);
  const cfg = D.cfg;
  const turnosHtml = TURNOS.map((t) => {
    const p = plazaDe(t), activa = p && p.estado !== 'Inactiva';
    const tc = cfg.turnos[t];
    return `<fieldset class="tz" data-turno="${t}"><legend><label class="chk"><input type="checkbox" data-on-t="${t}" ${activa || (nuevo && t === 'Matutino') ? 'checked' : ''}> Trabaja en el turno ${t.toLowerCase()}</label></legend>
      <div data-panel="${t}"><div class="small muted">Horario oficial del turno: ${esc(tc.entrada)}–${esc(tc.salida)}</div>
      <div class="grid g3" style="margin-top:8px">
        <label class="f">Partida (forma de pago)<select class="i" data-fp="${t}">${PARTIDAS.map((x) => `<option value="${x}" ${x === ((p && p.forma_pago) || 'SB') ? 'selected' : ''}>${x} · ${PARTIDA_NOMBRE[x]}</option>`).join('')}</select></label>
        <label class="f">Horas que equivalen a 1 día de permiso<input class="i num" data-j="${t}" inputmode="decimal" value="${minAHoras(p && p.jornada_min ? p.jornada_min : cfg.jornadaMin)}"></label>
        <label class="f">Horario<select class="i" data-hm="${t}"><option value="turno">Turno completo (L–V)</option><option value="personal" ${p && p.horario ? 'selected' : ''}>Horario propio (horas clase o medio tiempo)</option></select></label></div>
      ${gridHorario(t, cfg, p)}</div></fieldset>`;
  }).join('');
  const campo = (k, et, v, extra = '') => `<label class="f">${et}<input class="i" data-c="${k}" value="${esc(v || '')}" ${extra}><span class="small" data-h="${k}"></span></label>`;
  const m = modal({
    titulo: nuevo ? 'Nuevo docente' : 'Editar docente · ' + d.nombre, ancho: 'wide',
    cuerpo: `<div class="stack">
      <div class="grid g2">${campo('nip', 'NIP o código de empleado *', d.nip, 'maxlength="20" autocomplete="off"')}${campo('nombre', 'Nombre completo *', d.nombre, 'maxlength="120" autocomplete="off"')}</div>
      <div class="grid g3"><label class="f">Tipo de nombramiento<select class="i" data-c="nombramiento">${NOMBRAMIENTOS.map((n) => `<option ${n === d.nombramiento ? 'selected' : ''}>${esc(n)}</option>`).join('')}</select></label>
        <label class="f">Nombramiento vigente hasta (opcional)<input class="i" type="date" data-c="vigencia" value="${esc(d.vigencia || '')}"></label>
        <label class="f">Cubre a (si es interino)<input class="i" data-c="sustituye" value="${esc(d.sustituye || '')}" maxlength="120"></label></div>
      <div class="grid g3"><label class="f">Fecha de ingreso al centro<input class="i" type="date" data-c="ingreso" value="${esc(d.ingreso || '')}"></label>
        <label class="f" style="grid-column:span 2">Cargo, especialidad o grados<input class="i" data-c="cargo" value="${esc(d.cargo || '')}" maxlength="200"></label></div>
      ${puedeDui ? `<div class="grid g2"><label class="f">DUI<input class="i" data-dui value="${esc(duiActual)}" maxlength="10" inputmode="numeric" placeholder="00000000-0" autocomplete="off"><span class="small" data-h="dui"></span></label></div>` : ''}
      <div class="grid g2">${campo('telefono', 'Teléfono principal', d.telefono, 'inputmode="numeric" maxlength="14" placeholder="7123-4567"')}${campo('telefono2', 'Teléfono 2', d.telefono2, 'inputmode="numeric" maxlength="14"')}</div>
      <div class="grid g2">${campo('correo', 'Correo principal', d.correo, 'type="email" autocomplete="off" placeholder="nombre@clases.edu.sv"')}${campo('correo2', 'Correo 2', d.correo2, 'type="email" autocomplete="off"')}</div>
      <label class="f">Notas<input class="i" data-c="notas" value="${esc(d.notas || '')}" maxlength="500"></label>
      <h4 style="margin:6px 0 0">Plazas y horarios</h4>
      <p class="small muted" style="margin:0">Marque el turno (o los dos) en que trabaja. Cada turno tiene su partida, su jornada y su horario; con eso se calculan las llegadas tardías y los permisos.</p>
      ${turnosHtml}
      <div class="alert bad hidden" data-msg></div></div>`,
    pie: '<button class="btn" data-no>Cancelar</button><button class="btn primary" data-si>Guardar</button>',
  });
  const el = m.el;
  const ver = (t) => { $(`[data-panel="${t}"]`, el).style.display = $(`[data-on-t="${t}"]`, el).checked ? '' : 'none'; };
  const resumen = (t) => {
    const r = leerHorario(el, t, cfg), s = $(`[data-sem="${t}"]`, el);
    if (r.texto) { const min = minutosSemana({ horario: r.texto }), nd = Object.keys(JSON.parse(r.texto)).length; s.textContent = `${formatoHM(min)} h semanales en ${nd} día(s), promedio ${formatoHM(Math.round(min / nd))} h por día`; } else s.textContent = '';
  };
  for (const t of TURNOS) {
    ver(t); resumen(t);
    $(`[data-on-t="${t}"]`, el).onchange = () => ver(t);
    $(`[data-hm="${t}"]`, el).onchange = () => { $(`[data-hg="${t}"]`, el).style.display = $(`[data-hm="${t}"]`, el).value === 'personal' ? '' : 'none'; resumen(t); };
    $$(`[data-hg="${t}"] input`, el).forEach((i) => i.addEventListener('input', () => { const tr = i.closest('tr'); if (i.type === 'time' && i.value) $('[data-on]', tr).checked = true; resumen(t); }));
    $(`[data-copiar="${t}"]`, el).onclick = () => {
      const filas = $$(`[data-hg="${t}"] tr[data-w]`, el), src = filas.find((r) => $('[data-on]', r).checked);
      if (!src) return toast('Marque primero un día con su horario.', 'err');
      filas.forEach((r) => { if (r !== src && $('[data-on]', r).checked) $$('[data-b]', r).forEach((i) => { i.value = $(`[data-b="${i.dataset.b}"]`, src).value; }); });
      resumen(t);
    };
  }
  // teléfonos y correos: formato automático y sugerencias
  const revisar = () => {
    const res = { errores: [], avisos: [] };
    for (const [k, fn, nom] of [['telefono', validarTelefono, 'Teléfono principal'], ['telefono2', validarTelefono, 'Teléfono 2'], ['correo', validarCorreo, 'Correo principal'], ['correo2', validarCorreo, 'Correo 2']]) {
      const inp = $(`[data-c="${k}"]`, el), h = $(`[data-h="${k}"]`, el), r = fn(inp.value);
      if (r.vacio) { h.textContent = ''; inp.classList.remove('err'); continue; }
      if (!r.ok) { h.innerHTML = `<span style="color:var(--bad)">${esc(r.msg)}</span>${r.fix ? ` <a href="#" data-fix="${k}">Corregir</a>` : ''}`; inp.classList.add('err'); res.errores.push(nom + ': ' + r.msg); }
      else { h.innerHTML = '<span style="color:var(--ok)">✓</span>'; inp.classList.remove('err'); }
      const a = $('[data-fix]', h); if (a) a.onclick = (e) => { e.preventDefault(); inp.value = r.fix; revisar(); };
    }
    return res;
  };
  for (const k of ['telefono', 'telefono2']) $(`[data-c="${k}"]`, el).addEventListener('input', (e) => { const r = validarTelefono(e.target.value); if (r.ok && !r.vacio) e.target.value = r.val; revisar(); });
  for (const k of ['correo', 'correo2']) $(`[data-c="${k}"]`, el).addEventListener('blur', (e) => { e.target.value = e.target.value.trim().toLowerCase(); revisar(); });
  revisar();
  const duiInp = $('[data-dui]', el);
  if (duiInp) duiInp.addEventListener('input', () => { const d9 = duiInp.value.replace(/\D/g, '').slice(0, 9); duiInp.value = d9.length > 8 ? d9.slice(0, 8) + '-' + d9.slice(8) : d9; });

  $('[data-no]', el).onclick = m.cerrar;
  $('[data-si]', el).onclick = async () => {
    const msg = $('[data-msg]', el);
    const fallo = (t) => { msg.textContent = t; msg.classList.remove('hidden'); };
    msg.classList.add('hidden');
    const v = (k) => $(`[data-c="${k}"]`, el).value.trim();
    const datos = { nip: v('nip'), nombre: v('nombre').replace(/\s+/g, ' '), nombramiento: v('nombramiento'), vigencia: v('vigencia'), sustituye: v('sustituye'), ingreso: v('ingreso'), cargo: v('cargo'),
      telefono: validarTelefono(v('telefono')).val || '', telefono2: validarTelefono(v('telefono2')).val || '', correo: v('correo').toLowerCase(), correo2: v('correo2').toLowerCase(), notas: v('notas') };
    if (nuevo) datos.estado = 'Activo';
    const val = validarFila(MODULOS.docentes, datos, !nuevo);
    if (val.errores.length) return fallo(val.errores.map((e) => e.mensaje).join(' · '));
    const rev = revisar(); if (rev.errores.length) return fallo(rev.errores.join(' · '));
    const otro = D.docentes.find((x) => x._id !== d._id && normalizar(x.nip) === normalizar(datos.nip));
    if (otro) return fallo(`Ya existe un docente con el NIP ${datos.nip}: ${otro.nombre}. Si trabaja en los dos turnos, edítelo y marque ambos turnos.`);
    const dui = duiInp ? duiInp.value.trim() : '';
    if (dui && !/^\d{8}-\d$/.test(dui)) return fallo('El DUI debe tener el formato 00000000-0.');
    if (dui && D.expedientes.some((e) => !e._del && e.dui === dui && e.docente !== d._id)) return fallo('Ese DUI ya está en el expediente de otro docente.');
    const marcados = TURNOS.filter((t) => $(`[data-on-t="${t}"]`, el).checked);
    if (!marcados.length) return fallo('Marque al menos un turno en que trabaja.');
    const plazasNuevas = {};
    for (const t of marcados) {
      const h = leerHorario(el, t, cfg); if (h.error) return fallo(h.error);
      const j = horasAMin($(`[data-j="${t}"]`, el).value);
      if (!(j >= 30 && j <= 720)) return fallo(`Turno ${t}: las horas de un día de permiso deben estar entre 0.5 y 12.`);
      plazasNuevas[t] = { forma_pago: $(`[data-fp="${t}"]`, el).value, jornada_min: j, horario: h.texto, estado: 'Activa' };
    }
    const quitar = TURNOS.filter((t) => !marcados.includes(t) && plazaDe(t) && plazaDe(t).estado !== 'Inactiva');
    if (quitar.length && !(await confirmar(`${datos.nombre} dejará de trabajar en el turno ${quitar.join(' y ')} (la plaza queda inactiva y conserva su historial). ¿Continuar?`, { si: 'Continuar' }))) return;
    try {
      const r = await app.datos.guardar('docentes', d._id, datos);
      const id = r.id;
      for (const t of marcados) await app.datos.guardar('plazas', (plazaDe(t) || {})._id, { docente: id, turno: t, ...plazasNuevas[t] });
      for (const t of quitar) await app.datos.guardar('plazas', plazaDe(t)._id, { estado: 'Inactiva' });
      if (puedeDui && dui !== duiActual && (dui || expActual)) await app.datos.guardar('expedientes', expActual && expActual._id, { docente: id, dui });
      m.cerrar(); toast(nuevo ? 'Docente agregado' : 'Datos actualizados', 'ok'); app.sync.pedir();
    } catch (e) { fallo(e.message); }
  };
}

// ---------------------------------------------------------------- lista de docentes
defView('docentes', 'Docentes', (cont, app) => {
  let D = null, vivo = true;
  const est = { q: Sesion.tomarBusqueda(), estado: 'act', turno: Sesion.turno(), orden: 'nombre', dir: 1 };
  const puedeEsc = app.puede('docentes', 'escribir'), puedeDel = app.puede('docentes', 'eliminar'), verExp = app.puede('expedientes', 'leer');
  const verSaldo = app.puede('permisos', 'leer'), puedeCorreo = app.puede('expedientes', 'escribir');
  const nCols = 9 + (verSaldo ? 1 : 0) + (verExp ? 1 : 0);

  const filtrados = () => {
    const q = normalizar(est.q);
    const L = D.docentes.filter((d) => !d._del && (est.estado === 'all' || (est.estado === 'act' ? d.estado !== 'Inactivo' : d.estado === 'Inactivo'))
      && (!est.turno || plazasDe(D.plazas, d._id, true).some((p) => p.turno === est.turno))
      && (!q || normalizar(d.nombre + ' ' + d.nip + ' ' + (d.cargo || '')).includes(q)));
    const k = est.orden === 'nip' ? (d) => String(d.nip) : (d) => String(d.nombre);
    return L.sort((a, b) => est.dir * k(a).localeCompare(k(b), 'es', { numeric: true }));
  };
  const duiDe = (id) => { const e = D.expedientes.find((x) => x.docente === id && !x._del); return e && e.dui ? e.dui : ''; };

  const pintar = () => {
    if (!D) return;
    const L = filtrados();
    $$('[data-ord]', cont).forEach((th) => { th.classList.toggle('asc', th.dataset.ord === est.orden && est.dir === 1); th.classList.toggle('desc', th.dataset.ord === est.orden && est.dir === -1); });
    $('#dtb', cont).innerHTML = L.length ? L.map((d, i) => {
      const pl = plazasDe(D.plazas, d._id, true);
      const porPlaza = (f) => pl.map((p) => `<div class="nowrap">${f(p)}</div>`).join('') || '<span class="muted">—</span>';
      return `<tr data-id="${d._id}" class="${d.estado === 'Inactivo' ? 'off' : ''}"><td class="muted">${i + 1}</td><td class="nowrap">${esc(d.nip)}</td>
        <td><div class="b">${esc(d.nombre)}${d._pend ? ' <span class="tag pend">Pendiente</span>' : ''}</div><div class="small muted">${esc(d.cargo || '')}</div></td>
        ${verExp ? `<td class="nowrap small">${esc(duiDe(d._id)) || '<span class="muted">—</span>'}</td>` : ''}
        <td>${pl.length ? porPlaza((p) => etiquetaTurno(p.turno)) : '<span class="muted">Sin plaza</span>'}</td>
        <td class="small">${porPlaza((p) => esc(p.forma_pago))}</td>
        <td class="small nowrap">${porPlaza((p) => minAHoras(jornadaDePlaza(p, D.cfg)) + ' h')}</td>
        <td class="small">${esc(d.nombramiento)}${d.vigencia ? `<div class="muted">hasta ${formatoFecha(d.vigencia)}</div>` : ''}${pl[0] ? `<div class="muted">${esc(textoHorario(pl[0], D.cfg))}</div>` : ''}</td>
        ${verSaldo ? `<td>${d.estado === 'Inactivo' ? '' : chipSaldo(D, d._id)}</td>` : ''}
        <td><span class="tag ${d.estado === 'Inactivo' ? 'off' : 'ok'}">${d.estado === 'Inactivo' ? 'Deshabilitado' : 'Activo'}</span></td>
        <td class="acts">${verExp ? `<button class="ib" data-exp title="Expediente" aria-label="Expediente">${icono('libro')}</button>` : ''}${puedeEsc ? `<button class="ib" data-edit title="Editar" aria-label="Editar">${icono('editar')}</button><button class="ib" data-estado title="${d.estado === 'Inactivo' ? 'Reactivar' : 'Deshabilitar'}" aria-label="Cambiar estado">${icono('reloj')}</button>` : ''}${puedeDel ? `<button class="ib del" data-del title="Eliminar" aria-label="Eliminar">${icono('borrar')}</button>` : ''}</td></tr>`;
    }).join('') : `<tr><td colspan="${nCols}" class="empty">${D.docentes.length ? 'Nada coincide con la búsqueda o los filtros.' : `Aún no hay docentes. Use “Nuevo docente” o “Importar Excel”, o cargue datos de ejemplo para practicar.${botonesVacio(app, { aqui: true })}`}</td></tr>`;
    $('#dn', cont).textContent = `${L.length} de ${D.docentes.length}`;
    const q = $('[data-ej="quitar"]', cont); if (q) q.classList.toggle('hidden', !hayEjemplo(D.docentes));
  };
  const cargar = async () => { D = await cargarPersonal(app); if (vivo) pintar(); };

  const modeloNomina = () => construirInforme('nomina_docentes', { turno: est.turno }, D, app.perfil().config);

  cont.innerHTML = `<div class="sectionHead"><div><h2 style="margin:0;font-size:18px">Docentes</h2><p>Cada docente tiene una plaza por turno (partida, jornada y horario). Al deshabilitarlo conserva su historial.</p></div>
    <div class="row" style="flex-wrap:wrap;justify-content:flex-end">
      ${puedeEsc ? `<button class="btn primary" data-nuevo>${icono('mas')} Nuevo docente</button><button class="btn" data-plantilla>Plantilla Excel</button><button class="btn" data-importar>Importar Excel</button>` : ''}
      ${puedeCorreo ? '<button class="btn" data-correo>Enviar expedientes</button>' : ''}
      ${puedeQuitarEjemplo(app) ? '<button class="btn hidden" data-ej="quitar" type="button">Quitar datos de ejemplo</button>' : ''}
      <button class="btn" data-exportar>Exportar</button><button class="btn" data-imprimir>Imprimir nómina</button></div></div>
    <div class="toolbar"><div class="search"><input class="i" type="search" placeholder="Buscar por nombre, NIP o cargo…" aria-label="Buscar" data-q></div>
      <select class="i" data-estado-f aria-label="Estado"><option value="act">Activos</option><option value="ina">Deshabilitados</option><option value="all">Todos</option></select>
      <select class="i" data-turno-f aria-label="Turno"><option value="">Ambos turnos</option>${TURNOS.map((t) => `<option>${t}</option>`).join('')}</select>
      <span class="small muted" id="dn"></span></div>
    <div class="tw"><table class="t"><thead><tr><th>#</th><th class="sort" data-ord="nip">NIP</th><th class="sort" data-ord="nombre">Nombre</th>${verExp ? '<th>DUI</th>' : ''}<th>Turno</th><th title="Forma de pago (partida)">F.P.</th><th title="Horas que equivalen a un día de permiso">Jornada</th><th>Nombramiento y horario</th>${verSaldo ? '<th title="Saldo de permisos personales">Saldo</th>' : ''}<th>Estado</th><th></th></tr></thead><tbody id="dtb"></tbody></table></div>`;
  $('[data-q]', cont).value = est.q;
  $('[data-turno-f]', cont).value = est.turno || '';
  activarEjemplo(cont, app);
  $('[data-q]', cont).addEventListener('input', debounce((e) => { est.q = e.target.value; pintar(); }, 150));
  $('[data-estado-f]', cont).onchange = (e) => { est.estado = e.target.value; pintar(); };
  $('[data-turno-f]', cont).onchange = (e) => { est.turno = e.target.value; pintar(); };
  cont.addEventListener('click', async (e) => {
    const th = e.target.closest('[data-ord]');
    if (th) { est.dir = est.orden === th.dataset.ord ? -est.dir : 1; est.orden = th.dataset.ord; return pintar(); }
    const t = e.target.closest('[data-nuevo],[data-edit],[data-exp],[data-estado],[data-del],[data-plantilla],[data-importar],[data-correo],[data-exportar],[data-imprimir]'); if (!t || !D) return;
    const id = t.closest('tr') && t.closest('tr').dataset.id, d = id && docDe(D, id);
    if (t.hasAttribute('data-nuevo')) formularioDocente(app, D, null);
    else if (t.hasAttribute('data-plantilla')) dialogoPlantilla(app, D);
    else if (t.hasAttribute('data-importar')) dialogoImportar(app, D);
    else if (t.hasAttribute('data-correo')) dialogoEnviarExpedientes(app, D);
    else if (t.hasAttribute('data-exportar')) { try { const m = modeloNomina(); descargar(nombreArchivo(m, 'xlsx'), xlsxInforme(m), 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'); } catch (err) { toast(err.message, 'err'); } }
    else if (t.hasAttribute('data-imprimir')) { try { imprimirInforme(modeloNomina()); } catch (err) { toast(err.message, 'err'); } }
    else if (t.hasAttribute('data-edit')) formularioDocente(app, D, d);
    else if (t.hasAttribute('data-exp')) location.hash = '#/expediente/' + id;
    else if (t.hasAttribute('data-estado')) {
      const activo = d.estado !== 'Inactivo';
      const motivo = await pedirTexto(activo ? 'Deshabilitar docente' : 'Reactivar docente',
        activo ? `Motivo para deshabilitar a ${d.nombre} (traslado, jubilación, licencia…). Su historial se conserva.` : `Motivo para reactivar a ${d.nombre}:`, { si: activo ? 'Deshabilitar' : 'Reactivar' });
      if (motivo === null) return;
      await app.datos.guardar('docentes', id, { estado: activo ? 'Inactivo' : 'Activo', motivo_estado: motivo, fecha_estado: hoyISO() });
      toast(activo ? 'Docente deshabilitado' : 'Docente reactivado', 'ok'); app.sync.pedir();
    } else if (t.hasAttribute('data-del')) {
      const usos = D.permisos.filter((p) => p.docente === id).length + D.asistencia.filter((a) => a.docente === id).length;
      if (usos) return toast(`No se puede eliminar: tiene ${usos} registro(s) de permisos o asistencia en ${D.anio}. Deshabilítelo en su lugar.`, 'err', 7000);
      if (!(await confirmar(`¿Eliminar definitivamente a ${d.nombre}? Se borran también sus plazas y su expediente. Quedará registrado en la bitácora.`, { si: 'Eliminar', peligro: true }))) return;
      for (const p of D.plazas.filter((x) => x.docente === id)) await app.datos.eliminar('plazas', p._id, 'Se elimina el docente');
      for (const x of D.expedientes.filter((x) => x.docente === id)) await app.datos.eliminar('expedientes', x._id, 'Se elimina el docente');
      for (const x of D.items.filter((x) => x.docente === id)) await app.datos.eliminar('expediente_items', x._id, 'Se elimina el docente');
      await app.datos.eliminar('docentes', id, 'Eliminado sin registros');
      toast('Docente eliminado', 'ok'); app.sync.pedir();
    }
  });
  cargar();
  const off = bus.on('datos', cargar);
  return () => { vivo = false; off(); };
}, { modulo: 'docentes' });

// ---------------------------------------------------------------- saldos de permisos
defView('saldos', 'Saldos de permisos', (cont, app) => {
  let D = null, vivo = true;
  const est = { q: '', bajo: false, hasta: '', orden: 'nombre', turno: Sesion.turno() };
  const pintar = () => {
    if (!D) return;
    const y = D.anio, hasta = est.hasta || y + '-12-31', q = normalizar(est.q);
    const T = D.tipos.filter((t) => t.limite_dias > 0 && t.estado !== 'Inactivo');
    let L = D.docentes.filter((d) => d.estado !== 'Inactivo' && (!est.turno || plazasDe(D.plazas, d._id, true).some((p) => p.turno === est.turno)) && (!q || normalizar(d.nombre + ' ' + d.nip).includes(q))).map((d) => {
      const turno = (plazasDe(D.plazas, d._id, true)[0] || {}).turno;
      return { d, s: saldosDocente({ docenteId: d._id, anio: y, permisos: D.permisos, tipos: D.tipos, plazas: D.plazas, cfg: D.cfg, turno, hasta }) };
    });
    if (est.bajo) L = L.filter((x) => T.some((t) => x.s.tipos[t._id].saldo <= D.cfg.alertaSaldoDias * x.s.jornada));
    if (est.orden !== 'nombre') L.sort((a, b) => a.s.tipos[est.orden].saldo - b.s.tipos[est.orden].saldo);
    $('#sn', cont).textContent = `${L.length} docente(s) · 1 día = jornada de cada docente (${formatoHM(D.cfg.jornadaMin)} h por defecto)`;
    $('#stb', cont).innerHTML = L.length ? L.map(({ d, s }) => `<tr data-id="${d._id}" class="click"><td><div class="b">${esc(d.nombre)}</div><div class="small muted">NIP ${esc(d.nip)}</div></td>
      ${T.map((t) => { const r = s.tipos[t._id]; const cls = r.saldo <= 0 ? 'bad' : r.saldo <= D.cfg.alertaSaldoDias * s.jornada ? 'warn' : '';
        return `<td class="center"><div class="small muted">${r.usado ? formatoTiempo(r.usado, s.jornada, true) : '—'}</div><div class="b ${cls ? 'txt-' + cls : ''}">${formatoTiempo(r.saldo, s.jornada, true)}</div></td>`; }).join('')}</tr>`).join('')
      : `<tr><td colspan="${T.length + 1}" class="empty">Sin docentes.</td></tr>`;
    $('#sth', cont).innerHTML = `<tr><th class="sort ${est.orden === 'nombre' ? 'asc' : ''}" data-o="nombre">Docente</th>${T.map((t) => `<th class="center sort ${est.orden === t._id ? 'asc' : ''}" data-o="${t._id}" title="Ordenar por menor saldo">${esc(t.nombre)}<div class="small muted">${t.limite_dias} días · usado / disponible</div></th>`).join('')}</tr>`;
  };
  const cargar = async () => { D = await cargarPersonal(app); if (vivo) pintar(); };
  cont.innerHTML = `<div class="sectionHead"><div><h2 style="margin:0;font-size:18px">Saldos de permisos</h2><p>Lo que cada docente ha usado y le queda en el año de trabajo. Haga clic en un docente para ver su expediente.</p></div></div>
    <div class="toolbar"><div class="search"><input class="i" type="search" placeholder="Buscar docente…" aria-label="Buscar" data-q></div>
      <label class="small row">Saldos al <input class="i" type="date" data-hasta></label>
      <label class="small row"><input type="checkbox" data-bajo> Solo saldo bajo o agotado</label><span class="small muted" id="sn"></span></div>
    <div class="tw"><table class="t"><thead id="sth"></thead><tbody id="stb"></tbody></table></div>`;
  $('[data-q]', cont).addEventListener('input', debounce((e) => { est.q = e.target.value; pintar(); }, 150));
  $('[data-bajo]', cont).onchange = (e) => { est.bajo = e.target.checked; pintar(); };
  $('[data-hasta]', cont).onchange = (e) => { est.hasta = e.target.value; pintar(); };
  cont.addEventListener('click', (e) => {
    const th = e.target.closest('[data-o]'); if (th) { est.orden = th.dataset.o; return pintar(); }
    const tr = e.target.closest('tr[data-id]'); if (tr && app.puede('expedientes', 'leer')) location.hash = '#/expediente/' + tr.dataset.id;
  });
  cargar();
  const off = bus.on('datos', cargar);
  return () => { vivo = false; off(); };
}, { modulo: 'permisos' });

// ---------------------------------------------------------------- expediente
const FORM_ITEM = {
  'Título': { et: 'Título', clases: [], nivel: true, vence: false },
  'Capacitación': { et: 'Capacitación', clases: [], nivel: false, vence: true },
  'Documento': { et: 'Documento', clases: EXP_CLASES_DOC, nivel: false, vence: true },
  'Historial': { et: 'Evento laboral', clases: EXP_CLASES_HIST, nivel: false, vence: true },
};

function formularioItem(app, docenteId, tipo, item, alGuardar) {
  const f = FORM_ITEM[tipo];
  const puedeArchivo = tipo !== 'Historial' && app.puede('expedientes', 'escribir');
  const m = modal({
    titulo: (item ? 'Editar ' : 'Agregar ') + f.et.toLowerCase(),
    cuerpo: `<div class="fgrid">
      ${f.clases.length ? `<label class="f">Clase<select class="i" data-c="clase">${f.clases.map((c) => `<option ${c === (item && item.clase) ? 'selected' : ''}>${esc(c)}</option>`).join('')}</select></label>` : ''}
      <label class="f ${f.clases.length ? '' : 'full'}">Nombre o descripción *<input class="i" data-c="nombre" value="${esc(item ? item.nombre : '')}" maxlength="150"></label>
      <label class="f">Institución o emisor<input class="i" data-c="entidad" value="${esc(item ? item.entidad : '')}" maxlength="150"></label>
      ${f.nivel ? `<label class="f">Nivel<select class="i" data-c="nivel"><option value=""></option>${EXP_NIVELES.map((n) => `<option ${n === (item && item.nivel) ? 'selected' : ''}>${esc(n)}</option>`).join('')}</select></label>` : ''}
      <label class="f">Fecha<input class="i" type="date" data-c="fecha" value="${esc(item ? item.fecha : '')}"></label>
      ${f.vence ? `<label class="f">${tipo === 'Historial' ? 'Termina' : 'Vence'}<input class="i" type="date" data-c="vence" value="${esc(item ? item.vence : '')}"></label>` : ''}
      ${puedeArchivo ? `<div class="f full"><span>Archivo escaneado (PDF, JPG o PNG, hasta 8 MB)</span>
        <div class="row" style="gap:8px;flex-wrap:wrap">${item && item.archivo_id ? `<span class="tag ok" data-actual>${esc(item.archivo_nombre || 'archivo')}</span><label class="small row"><input type="checkbox" data-quitar-arch> Quitar el archivo guardado</label>` : ''}
        <input class="i" type="file" accept=".pdf,.jpg,.jpeg,.png,application/pdf,image/jpeg,image/png" data-arch style="max-width:320px"></div>
        <span class="small muted">Se guarda en la carpeta privada del sistema en Drive. Requiere conexión.</span></div>` : ''}
      <label class="f full">Enlace al archivo escaneado (https, opcional)<input class="i" type="url" data-c="enlace" value="${esc(item ? item.enlace : '')}" placeholder="https://" maxlength="500"></label>
      <label class="f chk"><input type="checkbox" data-c="sin_archivo" ${item && item.sin_archivo ? 'checked' : ''}> Existe solo en papel (sin archivo digital)</label>
      <label class="f full">Observaciones<input class="i" data-c="obs" value="${esc(item ? item.obs : '')}" maxlength="500"></label></div>
      <div class="alert warn hidden" data-msg style="margin-top:12px"></div>`,
    pie: '<button class="btn" data-no>Cancelar</button><button class="btn primary" data-si>Guardar</button>',
  });
  $('[data-no]', m.el).onclick = m.cerrar;
  $('[data-si]', m.el).onclick = async () => {
    const g = (k) => { const x = $(`[data-c="${k}"]`, m.el); return x ? (x.type === 'checkbox' ? x.checked : x.value.trim()) : (k === 'sin_archivo' ? false : ''); };
    const datos = { docente: docenteId, tipo, clase: f.clases.length ? g('clase') : '', nombre: g('nombre'), entidad: g('entidad'), nivel: f.nivel ? g('nivel') : '', fecha: g('fecha'), vence: f.vence ? g('vence') : '', enlace: g('enlace'), sin_archivo: g('sin_archivo'), obs: g('obs') };
    const v = validarFila(MODULOS.expediente_items, datos, false);
    const msg = $('[data-msg]', m.el);
    if (v.errores.length) { msg.textContent = v.errores.map((e) => e.mensaje).join(' · '); msg.classList.remove('hidden'); return; }
    if (datos.fecha && datos.vence && datos.vence < datos.fecha) { msg.textContent = 'La fecha final es anterior a la inicial.'; msg.classList.remove('hidden'); return; }
    const inp = $('[data-arch]', m.el), btn = $('[data-si]', m.el);
    let subido = null;
    try {
      if (inp && inp.files[0]) {
        const a = inp.files[0];
        if (a.size > 8 * 1024 * 1024) throw new Error('El archivo supera los 8 MB.');
        if (!navigator.onLine) throw new Error('Subir un archivo requiere conexión con el servidor.');
        btn.disabled = true; btn.textContent = 'Subiendo…';
        const r = await app.api('archivos.subir', { docente: docenteId, nombre: a.name, datos: aBase64(new Uint8Array(await a.arrayBuffer())) });
        subido = r;
        Object.assign(datos, { archivo_id: r.id, archivo_nombre: r.nombre, archivo_tam: r.tam, sin_archivo: false });
      } else if (item && item.archivo_id) {
        const quitar = $('[data-quitar-arch]', m.el) && $('[data-quitar-arch]', m.el).checked;
        Object.assign(datos, quitar ? { archivo_id: '', archivo_nombre: '', archivo_tam: 0 } : { archivo_id: item.archivo_id, archivo_nombre: item.archivo_nombre, archivo_tam: item.archivo_tam });
      }
      await app.datos.guardar('expediente_items', item && item._id, datos); m.cerrar(); toast('Guardado', 'ok'); app.sync.pedir(); if (alGuardar) alGuardar();
    } catch (e) {
      if (subido) app.api('archivos.eliminar', { id: subido.id }).catch(() => {});
      btn.disabled = false; btn.textContent = 'Guardar';
      msg.textContent = e.message; msg.classList.remove('hidden');
    }
  };
}

defView('expediente', 'Expediente del docente', (cont, app, partes) => {
  let D = null, vivo = true, docId = partes && partes[0] || '', tab = 'datos';
  const puedeEsc = app.puede('expedientes', 'escribir');
  const T = [['datos', 'Datos y revisión'], ['formacion', 'Formación'], ['documentos', 'Documentos'], ['historial', 'Historial laboral'], ['permisos', 'Permisos y asistencia']];

  const tablaItems = (d, tipo, cols) => {
    const L = D.items.filter((i) => i.docente === d._id && i.tipo === tipo).sort((a, b) => String(b.fecha || '').localeCompare(String(a.fecha || '')));
    const venceTag = (v) => { if (!v) return ''; const n = Math.round((new Date(v + 'T00:00:00Z') - new Date(D.hoy + 'T00:00:00Z')) / 864e5); return n < 0 ? `<span class="tag bad">Vencido ${formatoFecha(v)}</span>` : n <= 30 ? `<span class="tag warn">Vence ${formatoFecha(v)} (${n} d)</span>` : `<span class="tag ok">Hasta ${formatoFecha(v)}</span>`; };
    return `<div class="row between"><h3 style="margin:0">${FORM_ITEM[tipo].et}s (${L.length})</h3>${puedeEsc ? `<button class="btn sm primary" data-add="${tipo}">${icono('mas')} Agregar</button>` : ''}</div>
      <div class="tw" style="margin-top:10px"><table class="t"><thead><tr>${cols.map((c) => `<th>${c[0]}</th>`).join('')}<th></th></tr></thead><tbody>${L.length ? L.map((i) => `<tr data-item="${i._id}">${cols.map((c) => `<td>${c[1](i, venceTag)}</td>`).join('')}
        <td class="acts">${puedeEsc ? `<button class="ib" data-edit-item title="Editar" aria-label="Editar">${icono('editar')}</button><button class="ib del" data-del-item title="Eliminar" aria-label="Eliminar">${icono('borrar')}</button>` : ''}</td></tr>`).join('') : `<tr><td colspan="${cols.length + 1}" class="empty">Sin registros.</td></tr>`}</tbody></table></div>`;
  };
  const archivo = (i) => i.archivo_id ? `<button class="btn sm" data-abrir-arch="${esc(i.archivo_id)}" data-nombre="${esc(i.archivo_nombre || 'archivo')}">Descargar</button>` : (i.enlace && /^https:\/\//i.test(i.enlace) ? `<a href="${esc(i.enlace)}" target="_blank" rel="noopener noreferrer">Abrir archivo</a>` : i.sin_archivo ? '<span class="muted">Solo en papel</span>' : '<span class="muted">Sin archivo</span>');

  const cuerpo = (d) => {
    const ex = D.expedientes.find((e) => e.docente === d._id) || null;
    if (tab === 'datos') {
      const rev = revisionExpediente(d, ex, D.items.filter((i) => i.docente === d._id));
      const campo = (et, v) => `<div><div class="small muted">${et}</div><div class="b">${v ? esc(v) : '<span class="muted">—</span>'}</div></div>`;
      return `<div class="grid g2"><div class="card"><div class="row between"><h3 style="margin:0">Datos personales y laborales</h3>${puedeEsc ? `<button class="btn sm" data-edit-exp>${icono('editar')} ${ex ? 'Editar' : 'Completar'}</button>` : ''}</div>
        <div class="grid g2" style="margin-top:12px;gap:12px">${campo('DUI', ex && ex.dui)}${campo('Fecha de nacimiento', ex && ex.nacimiento ? formatoFecha(ex.nacimiento) : '')}${campo('NUP', ex && ex.nup)}${campo('Afiliación ISSS', ex && ex.isss)}${campo('Previsional', ex && ex.afp)}
        ${campo('Escalafón', ex && [ex.esc_nivel, ex.esc_categoria, ex.esc_numero].filter(Boolean).join(' · '))}${campo('Teléfono', d.telefono)}${campo('Correo', d.correo)}
        <div style="grid-column:1/-1">${campo('Dirección', ex && ex.direccion)}</div><div style="grid-column:1/-1">${campo('Contacto de emergencia', ex && [ex.emergencia_nombre, ex.emergencia_parentesco, ex.emergencia_telefono].filter(Boolean).join(' · '))}</div>
        <div style="grid-column:1/-1">${campo('Especialidades', ex && ex.especialidades)}</div></div></div>
        <div class="card"><h3>Revisión del expediente · ${rev.pct}%</h3><div class="bar ${rev.pct < 50 ? 'bad' : rev.pct < 100 ? 'warn' : ''}"><i style="width:${rev.pct}%"></i></div>
          <ul class="checks">${rev.checks.map((c) => `<li class="${c[1] ? 'ok' : 'falta'}">${c[1] ? '✓' : '○'} ${esc(c[0])}</li>`).join('')}</ul></div></div>`;
    }
    if (tab === 'formacion') {
      return `<div class="card">${tablaItems(d, 'Título', [['Título', (i) => `<span class="b">${esc(i.nombre)}</span>`], ['Nivel', (i) => esc(i.nivel)], ['Institución', (i) => esc(i.entidad)], ['Fecha', (i) => formatoFecha(i.fecha)], ['Archivo', archivo]])}</div>
        <div class="card" style="margin-top:14px">${tablaItems(d, 'Capacitación', [['Capacitación', (i) => `<span class="b">${esc(i.nombre)}</span>`], ['Institución', (i) => esc(i.entidad)], ['Fecha', (i) => formatoFecha(i.fecha)], ['Vigencia', (i, v) => v(i.vence)], ['Archivo', archivo]])}</div>`;
    }
    if (tab === 'documentos') return `<div class="card">${tablaItems(d, 'Documento', [['Clase', (i) => `<span class="b">${esc(i.clase)}</span>`], ['Descripción', (i) => esc(i.nombre)], ['Fecha', (i) => formatoFecha(i.fecha)], ['Vigencia', (i, v) => v(i.vence)], ['Archivo', archivo]])}</div>`;
    if (tab === 'historial') return `<div class="card">${tablaItems(d, 'Historial', [['Evento', (i) => `<span class="b">${esc(i.clase)}</span>`], ['Detalle', (i) => esc(i.nombre)], ['Desde', (i) => formatoFecha(i.fecha)], ['Hasta', (i, v) => v(i.vence)], ['Observaciones', (i) => esc(i.obs)]])}</div>`;
    const turno = (plazasDe(D.plazas, d._id, true)[0] || {}).turno;
    const perm = D.permisos.filter((p) => p.docente === d._id).sort((a, b) => b.inicio.localeCompare(a.inicio));
    const asis = D.asistencia.filter((a) => a.docente === d._id).sort((a, b) => b.fecha.localeCompare(a.fecha));
    const J = jornadaSaldo(d._id, D.plazas, D.cfg, turno);
    const nomT = (id) => (D.tipos.find((t) => t._id === id) || {}).nombre || '—';
    return `<div class="card">${franjaSaldos(D, d._id, turno)}</div>
      <div class="grid g2" style="margin-top:14px"><div class="card"><h3>Permisos de ${D.anio} (${perm.length})</h3><div class="tw"><table class="t"><thead><tr><th>Tipo</th><th>Inicio</th><th>Fin</th><th>Duración</th></tr></thead><tbody>${perm.length ? perm.map((p) => `<tr><td>${esc(nomT(p.tipo))}${p.id_permiso ? `<div class="small muted">ID ${esc(p.id_permiso)}</div>` : ''}</td><td>${formatoFecha(p.inicio)}</td><td>${formatoFecha(p.fin)}</td><td class="b">${formatoTiempo((p.dias || 0) * (p.jornada_min || J) + (p.horas || 0) * 60 + (p.minutos || 0), p.jornada_min || J, true)}</td></tr>`).join('') : '<tr><td colspan="4" class="empty">Sin permisos.</td></tr>'}</tbody></table></div></div>
        <div class="card"><h3>Llegadas tardías e inasistencias de ${D.anio} (${asis.length})</h3><div class="tw"><table class="t"><thead><tr><th>Fecha</th><th>Tipo</th><th>Minutos</th><th>Justificada</th></tr></thead><tbody>${asis.length ? asis.map((a) => `<tr><td>${formatoFecha(a.fecha)}</td><td>${esc(a.tipo)}</td><td>${a.tipo === 'Inasistencia' ? '' : a.minutos}</td><td>${a.justificada ? 'Sí' : 'No'}</td></tr>`).join('') : '<tr><td colspan="4" class="empty">Sin registros.</td></tr>'}</tbody></table></div></div></div>`;
  };

  const pintarElegir = () => {
    cont.innerHTML = `<div class="sectionHead"><div><h2 style="margin:0;font-size:18px">Expedientes</h2><p>Elija un docente para ver y completar su expediente.</p></div></div>
      <div class="toolbar"><div class="search"><input class="i" type="search" placeholder="Buscar docente…" data-q></div></div><div class="tw"><table class="t"><thead><tr><th>Docente</th><th>NIP</th><th>Expediente completo</th><th></th></tr></thead><tbody id="etb"></tbody></table></div>`;
    const lista = () => {
      const q = normalizar($('[data-q]', cont).value);
      $('#etb', cont).innerHTML = D.docentes.filter((d) => d.estado !== 'Inactivo' && (!q || normalizar(d.nombre + d.nip).includes(q))).map((d) => {
        const r = revisionExpediente(d, D.expedientes.find((e) => e.docente === d._id), D.items.filter((i) => i.docente === d._id));
        return `<tr class="click" data-id="${d._id}"><td class="b">${esc(d.nombre)}</td><td>${esc(d.nip)}</td><td><div class="bar ${r.pct < 50 ? 'bad' : r.pct < 100 ? 'warn' : ''}" style="min-width:110px"><i style="width:${r.pct}%"></i></div><span class="small muted">${r.pct}%</span></td><td></td></tr>`;
      }).join('') || '<tr><td colspan="4" class="empty">Sin docentes.</td></tr>';
    };
    $('[data-q]', cont).addEventListener('input', debounce(lista, 150)); lista();
  };

  const pintar = () => {
    if (!D || !vivo) return;
    const d = docId && docDe(D, docId);
    if (!d) return pintarElegir();
    const rev = revisionExpediente(d, D.expedientes.find((e) => e.docente === d._id), D.items.filter((i) => i.docente === d._id));
    const alertas = alertasPersonal({ hoy: D.hoy, docentes: [d], plazas: D.plazas, permisos: app.puede('permisos', 'leer') ? D.permisos : null, asistencias: app.puede('asistencia', 'leer') ? D.asistencia : null, tipos: D.tipos, expedientes: D.expedientes, items: D.items, cfg: D.cfg, anio: D.anio });
    cont.innerHTML = `<div class="sectionHead"><div><a href="#/expediente" class="small">‹ Todos los expedientes</a><h2 style="margin:4px 0 0;font-size:20px">${esc(d.nombre)} <span class="tag ${d.estado === 'Inactivo' ? 'off' : 'ok'}">${d.estado === 'Inactivo' ? 'Deshabilitado' : 'Activo'}</span></h2>
      <p>NIP ${esc(d.nip)} · ${esc(d.nombramiento)}${d.cargo ? ' · ' + esc(d.cargo) : ''}</p>
      <div class="row small">${plazasDe(D.plazas, d._id, true).map((p) => `${etiquetaTurno(p.turno)} <span class="muted">${esc(p.forma_pago)} · ${esc(textoHorario(p, D.cfg))}</span>`).join(' &nbsp; ')}</div></div>
      <div class="muted small">Expediente ${rev.pct}% completo</div></div>
      ${alertas.length ? `<div class="stack" style="gap:6px;margin-bottom:14px">${alertas.map((a) => `<div class="alert ${a.nivel === 'bad' ? 'bad' : a.nivel === 'warn' ? 'warn' : 'info'} small">${esc(a.texto)}</div>`).join('')}</div>` : ''}
      <div class="tabs">${T.map(([k, n]) => `<button data-tab="${k}" class="${k === tab ? 'on' : ''}">${n}</button>`).join('')}</div><div id="eb">${cuerpo(d)}</div>`;
  };
  const cargar = async () => { D = await cargarPersonal(app); pintar(); };

  cont.addEventListener('click', async (e) => {
    const t = e.target.closest('[data-tab],[data-add],[data-edit-item],[data-del-item],[data-edit-exp],[data-abrir-arch],tr.click'); if (!t || !D) return;
    if (t.hasAttribute('data-abrir-arch')) {
      if (!navigator.onLine) return toast('Abrir archivos requiere conexión con el servidor.', 'err');
      t.disabled = true;
      try {
        const r = await app.api('archivos.obtener', { id: t.dataset.abrirArch });
        const bin = atob(r.datos), b = new Uint8Array(bin.length); for (let k = 0; k < bin.length; k++) b[k] = bin.charCodeAt(k);
        descargar(t.dataset.nombre || r.nombre, b, r.mime);
      } catch (err) { toast(err.message, 'err'); }
      t.disabled = false; return;
    }
    if (t.matches('tr.click')) { location.hash = '#/expediente/' + t.dataset.id; return; }
    const d = docDe(D, docId);
    if (t.dataset.tab) { tab = t.dataset.tab; pintar(); }
    else if (t.dataset.add) formularioItem(app, docId, t.dataset.add, null);
    else if (t.hasAttribute('data-edit-item')) { const i = D.items.find((x) => x._id === t.closest('tr').dataset.item); formularioItem(app, docId, i.tipo, i); }
    else if (t.hasAttribute('data-del-item')) {
      const i = D.items.find((x) => x._id === t.closest('tr').dataset.item);
      if (await confirmar(`¿Eliminar “${i.nombre}” del expediente de ${d.nombre}?`, { si: 'Eliminar', peligro: true })) { await app.datos.eliminar('expediente_items', i._id, 'Eliminado desde el expediente'); app.sync.pedir(); }
    } else if (t.hasAttribute('data-edit-exp')) {
      const ex = D.expedientes.find((x) => x.docente === docId) || null;
      abrirFormulario(app, MODULOS.expedientes, ex, { inicial: { docente: docId }, ocultos: ['docente'] });
    }
  });
  cargar();
  const off = bus.on('datos', cargar);
  return () => { vivo = false; off(); };
}, { modulo: 'expedientes' });

// Aviso inmediato si el DUI ya está en otro expediente (el servidor lo exige de todos modos)
defRegla('expedientes', async (app, datos, fila) => {
  const errores = [];
  if (datos.dui) {
    const todos = await app.datos.lista('expedientes');
    const otro = todos.find((e) => e.dui === datos.dui && (!fila || e._id !== fila._id));
    if (otro) errores.push('Ya existe otro expediente con ese DUI.');
  }
  return { errores };
});
