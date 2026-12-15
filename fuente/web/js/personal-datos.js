// Carga los datos del personal que el usuario puede ver y ofrece utilidades comunes a las pantallas.
import { configPersonal, conjuntoFeriados, plazasDe, TIPOS_PERMISO_BASE, saldosDocente, formatoTiempo, jornadaSaldo } from './compartido/reglas-personal.js';
import { esc, hoyISO } from './util.js';

const ORDEN_TIPOS = TIPOS_PERMISO_BASE.map((t) => t.codigo);

export async function cargarPersonal(app) {
  const L = (c) => (app.puede(c, 'leer') ? app.datos.lista(c) : Promise.resolve([]));
  const [docentes, plazas, tipos, feriados, permisos, asistencia, expedientes, items] = await Promise.all(
    ['docentes', 'plazas', 'tipos_permiso', 'feriados', 'permisos', 'asistencia', 'expedientes', 'expediente_items'].map(L));
  tipos.sort((a, b) => {
    const i = ORDEN_TIPOS.indexOf(a.codigo), j = ORDEN_TIPOS.indexOf(b.codigo);
    return (i < 0 ? 99 : i) - (j < 0 ? 99 : j) || String(a.nombre).localeCompare(String(b.nombre), 'es');
  });
  docentes.sort((a, b) => String(a.nombre).localeCompare(String(b.nombre), 'es'));
  return {
    docentes, plazas, tipos, feriados, feriadosSet: conjuntoFeriados(feriados), permisos, asistencia, expedientes, items,
    cfg: configPersonal(app.perfil().config), hoy: hoyISO(), anio: app.anio(),
    feriados_: feriados,
  };
}

export const docDe = (D, id) => D.docentes.find((d) => d._id === id) || null;
export const nombreDe = (D, id) => (docDe(D, id) || {}).nombre || '(eliminado)';
export const tipoDe = (D, id) => D.tipos.find((t) => t._id === id) || null;

// Docente activo en el turno: lista para los selectores.
export function docentesDelTurno(D, turno) {
  return D.docentes.filter((d) => d.estado !== 'Inactivo' && plazasDe(D.plazas, d._id, true).some((p) => !turno || p.turno === turno));
}

export function etiquetaTurno(t) { return `<span class="tag ${t === 'Matutino' ? 'mat' : 'ves'}">${t === 'Matutino' ? 'Matutino' : 'Vespertino'}</span>`; }

// "Chip" con el saldo de un tipo de permiso (por defecto el de motivos personales).
export function chipSaldo(D, docenteId, codigo = 'PER') {
  const tipo = D.tipos.find((t) => t.codigo === codigo);
  if (!tipo || !(tipo.limite_dias > 0)) return '';
  const turno = (plazasDe(D.plazas, docenteId, true)[0] || {}).turno;
  const s = saldosDocente({ docenteId, anio: D.anio, permisos: D.permisos, tipos: D.tipos, plazas: D.plazas, cfg: D.cfg, turno });
  const r = s.tipos[tipo._id];
  const cls = r.saldo <= 0 ? 'bad' : r.saldo <= D.cfg.alertaSaldoDias * s.jornada ? 'warn' : 'ok';
  return `<span class="tag ${cls}" title="${esc(tipo.nombre)}: usado ${formatoTiempo(r.usado, s.jornada, true)} de ${tipo.limite_dias} días">${formatoTiempo(r.saldo, s.jornada, true)}</span>`;
}

// Franja de saldos por tipo; `extra` son permisos aún no guardados para mostrar cómo quedaría el saldo.
export function franjaSaldos(D, docenteId, turno, extra) {
  const base = { docenteId, anio: D.anio, permisos: D.permisos, tipos: D.tipos, plazas: D.plazas, cfg: D.cfg, turno };
  const J = jornadaSaldo(docenteId, D.plazas, D.cfg, turno);
  const ahora = saldosDocente(base), despues = extra && extra.length ? saldosDocente({ ...base, extra }) : null;
  return '<div class="sstrip">' + D.tipos.filter((t) => t.estado !== 'Inactivo').map((t) => {
    const r = ahora.tipos[t._id], a = despues && despues.tipos[t._id];
    if (!r.lim) return `<div class="si"><div class="sl">${esc(t.nombre)}</div><div class="sv">${r.cuenta} registro(s)${a && a.cuenta !== r.cuenta ? ` <span class="nx">→ ${a.cuenta}</span>` : ''}</div></div>`;
    const cls = r.saldo <= 0 ? 'bad' : r.pct > 70 ? 'warn' : '';
    const nx = a && a.usado !== r.usado ? `<span class="nx ${a.saldo < 0 ? 'neg' : ''}">→ ${formatoTiempo(a.saldo, J, true)}</span>` : '';
    return `<div class="si" title="Límite ${t.limite_dias} días · usado ${formatoTiempo(r.usado, J, true)}"><div class="sl">${esc(t.nombre)} <span class="muted">· ${t.limite_dias} d</span></div>
      <div class="sv">${formatoTiempo(r.saldo, J, true)} ${nx}</div><div class="bar ${cls}"><i style="width:${100 - r.pct}%"></i></div></div>`;
  }).join('') + '</div>';
}
