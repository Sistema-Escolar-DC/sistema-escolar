// Constructores de informes: convierten los datos en un modelo neutro que luego se muestra, se imprime o se exporta.
// Son funciones puras: reciben los datos ya cargados (D) y los parámetros, y devuelven el modelo (ver exportar.js).
import { MESES_NOMBRE, DIAS_NOMBRE, fmtFecha, fechaLarga, formatoTiempo, formatoHM, minutosPermiso, jornadaDePlaza, plazasDe, saldosDocente, revisionExpediente, bloquesDelDia, textoHorario, TURNOS, PARTIDA_NOMBRE } from './compartido/reglas-personal.js';
import { finDeMes, diaSemana } from './compartido/comun.js';
import { horasAsignadas, secNombre } from './compartido/reglas-academico.js';

export const INFORMES = [
  { clave: 'gestion', titulo: 'Gestión de permisos', ayuda: 'Permisos otorgados en un período, por docente.', params: ['rango', 'docente'], datos: 'permisos' },
  { clave: 'tardias', titulo: 'Llegadas tardías e inasistencias', ayuda: 'Detalle del mes con total de minutos por docente.', params: ['mes', 'turno'], datos: 'asistencia' },
  { clave: 'resumen_tardias', titulo: 'Resumen anual de llegadas tardías', ayuda: 'Minutos de atraso de cada docente mes por mes.', params: [], datos: 'asistencia' },
  { clave: 'control', titulo: 'Control diario de asistencia (hoja de firmas)', ayuda: 'Formato para imprimir y firmar a la entrada y a la salida.', params: ['fecha', 'turno'], datos: 'docentes' },
  { clave: 'saldos', titulo: 'Saldos de permisos', ayuda: 'Cuánto ha usado y cuánto le queda a cada docente de cada tipo.', params: ['turno'], datos: 'permisos' },
  { clave: 'nomina', titulo: 'Resumen mensual para planilla', ayuda: 'Permisos, llegadas tardías e inasistencias del mes por docente y partida.', params: ['mes', 'turno'], datos: 'permisos' },
  { clave: 'carga', titulo: 'Carga académica por docente', ayuda: 'Materias, secciones y horas semanales de cada docente.', params: ['turno'], datos: 'carga' },
  { clave: 'nomina_docentes', titulo: 'Nómina de docentes', ayuda: 'Listado de docentes con NIP, turno, partida, jornada y nombramiento.', params: ['turno'], datos: 'docentes' },
  { clave: 'expedientes', titulo: 'Revisión de expedientes', ayuda: 'Qué datos y documentos le faltan a cada expediente.', params: [], datos: 'expedientes' },
];

const ord = (a, b) => String(a).localeCompare(String(b), 'es');
const vivos = (l) => (l || []).filter((x) => !x._del);
const nombreDoc = (D, id) => (D.docentes.find((d) => d._id === id) || {}).nombre || '(eliminado)';
const nipDoc = (D, id) => (D.docentes.find((d) => d._id === id) || {}).nip || '';
const nombreTipo = (D, id) => (D.tipos.find((t) => t._id === id) || {}).nombre || '—';
const turnosDoc = (D, id) => plazasDe(D.plazas, id, true).map((p) => p.turno);
const delTurno = (D, id, turno) => !turno || turnosDoc(D, id).includes(turno);
const dias2 = (min, J) => Math.round((min / J) * 100) / 100;

function cabecera(config, titulo, subtitulo, orientacion, extra = {}) {
  const c = config || {};
  return {
    titulo, subtitulo, orientacion, fecha: extra.fecha || '',
    escuela: { nombre: c.escuela_nombre || 'Centro Escolar', lineas: [[c.escuela_direccion, c.escuela_municipio].filter(Boolean).join(', '), [c.escuela_distrito && 'Distrito ' + c.escuela_distrito, c.escuela_codigo && 'Código ' + c.escuela_codigo].filter(Boolean).join(' · ')] },
    bloques: [], firmas: extra.firmas || [],
  };
}
const firmaDirector = (c) => ({ nombre: (c && c.director_nombre) || '', cargo: (c && c.director_cargo) || 'Director(a)' });
const firmaSub = (c, turno) => (turno === 'Vespertino' ? { nombre: c.turno_vesp_subdirector || '', cargo: c.turno_vesp_cargo || 'Subdirector(a)' } : { nombre: c.turno_mat_subdirector || '', cargo: c.turno_mat_cargo || 'Subdirector(a)' });

export function construirInforme(clave, p, D, config) {
  const J = D.cfg.jornadaMin, hoy = D.hoy, fecha = fmtFecha(hoy);
  const sufTurno = p.turno ? ' · Turno ' + p.turno.toLowerCase() : '';
  switch (clave) {
    case 'gestion': {
      const desde = p.desde || D.anio + '-01-01', hasta = p.hasta || D.anio + '-12-31';
      const L = vivos(D.permisos).filter((x) => x.fin >= desde && x.inicio <= hasta && (!p.docente || x.docente === p.docente)).sort((a, b) => ord(nombreDoc(D, a.docente), nombreDoc(D, b.docente)) || a.inicio.localeCompare(b.inicio));
      let tot = 0;
      const filas = L.map((x) => { const pl = plazasDe(D.plazas, x.docente).find((q) => q.turno === x.turno), m = minutosPermiso(x, x.jornada_min || jornadaDePlaza(pl, D.cfg)); tot += m / (x.jornada_min || jornadaDePlaza(pl, D.cfg)); return [nombreDoc(D, x.docente), nombreTipo(D, x.tipo), x.id_permiso || '', fmtFecha(x.inicio), fmtFecha(x.fin), formatoTiempo(m, x.jornada_min || jornadaDePlaza(pl, D.cfg), true), x.partida || '', x.obs || '']; });
      const m = cabecera(config, 'Gestión de permisos', `Del ${fmtFecha(desde)} al ${fmtFecha(hasta)}${p.docente ? ' · ' + nombreDoc(D, p.docente) : ''}`, 'h', { fecha, firmas: [firmaDirector(config)] });
      m.bloques.push({ columnas: [{ t: 'Docente', ancho: 3 }, { t: 'Tipo de permiso', ancho: 2.4 }, { t: 'ID', ancho: 0.9 }, { t: 'Inicio', ancho: 1.1 }, { t: 'Fin', ancho: 1.1 }, { t: 'Duración', ancho: 1.5 }, { t: 'Partida', ancho: 0.9 }, { t: 'Observación', ancho: 3 }], filas, total: [`${L.length} permiso(s)`, '', '', '', '', `${Math.round(tot * 100) / 100} jornadas`, '', ''] });
      return m;
    }
    case 'tardias': {
      const mes = p.mes || hoy.slice(0, 7), d0 = mes + '-01', d1 = finDeMes(Number(mes.slice(0, 4)), Number(mes.slice(5)));
      const L = vivos(D.asistencia).filter((a) => a.fecha >= d0 && a.fecha <= d1 && (!p.turno || a.turno === p.turno)).sort((a, b) => ord(nombreDoc(D, a.docente), nombreDoc(D, b.docente)) || a.fecha.localeCompare(b.fecha));
      const m = cabecera(config, 'Llegadas tardías e inasistencias', `${MESES_NOMBRE[Number(mes.slice(5)) - 1]} ${mes.slice(0, 4)}${sufTurno}`, 'v', { fecha, firmas: [firmaDirector(config)] });
      const minT = L.filter((a) => a.tipo === 'Llegada tardía').reduce((s, a) => s + (a.minutos || 0), 0);
      m.bloques.push({ titulo: 'Detalle', columnas: [{ t: 'Fecha', ancho: 1.1 }, { t: 'Docente', ancho: 3 }, { t: 'Turno', ancho: 1.1 }, { t: 'Tipo', ancho: 1.6 }, { t: 'Hora', ancho: 0.8 }, { t: 'Min.', ancho: 0.7, alin: 'd' }, { t: 'Justif.', ancho: 0.8, alin: 'c' }], filas: L.map((a) => [fmtFecha(a.fecha), nombreDoc(D, a.docente), a.turno, a.tipo, a.hora || '', a.tipo === 'Inasistencia' ? '' : a.minutos, a.justificada ? 'Sí' : 'No']), total: [`${L.length} registro(s)`, '', '', '', '', minT, ''] });
      const por = new Map();
      for (const a of L) { const r = por.get(a.docente) || { t: 0, mt: 0, i: 0, s: 0 }; if (a.tipo === 'Llegada tardía') { r.t++; r.mt += a.minutos || 0; } else if (a.tipo === 'Inasistencia') { r.i++; } else r.s++; por.set(a.docente, r); }
      m.bloques.push({ titulo: 'Resumen por docente', columnas: [{ t: 'Docente', ancho: 3 }, { t: 'Tardías', ancho: 0.9, alin: 'd' }, { t: 'Minutos', ancho: 0.9, alin: 'd' }, { t: 'Equivale a', ancho: 1.5 }, { t: 'Salidas temp.', ancho: 1, alin: 'd' }, { t: 'Inasist.', ancho: 0.9, alin: 'd' }],
        filas: [...por.entries()].sort((a, b) => b[1].mt - a[1].mt).map(([id, r]) => [nombreDoc(D, id), r.t, r.mt, r.mt ? formatoTiempo(r.mt, J, true) : '', r.s, r.i]) });
      return m;
    }
    case 'resumen_tardias': {
      const por = new Map();
      for (const a of vivos(D.asistencia)) { if (a.tipo !== 'Llegada tardía' || !a.fecha.startsWith(String(D.anio))) continue; const r = por.get(a.docente) || new Array(12).fill(0); r[Number(a.fecha.slice(5, 7)) - 1] += a.minutos || 0; por.set(a.docente, r); }
      const m = cabecera(config, 'Resumen anual de llegadas tardías', `Año ${D.anio} · minutos de atraso por mes`, 'h', { fecha, firmas: [firmaDirector(config)] });
      const tot = new Array(12).fill(0);
      const filas = [...por.entries()].sort((a, b) => ord(nombreDoc(D, a[0]), nombreDoc(D, b[0]))).map(([id, r]) => { r.forEach((v, i) => { tot[i] += v; }); const s = r.reduce((a, b) => a + b, 0); return [nombreDoc(D, id), ...r.map((v) => v || ''), s]; });
      m.bloques.push({ columnas: [{ t: 'Docente', ancho: 4 }, ...MESES_NOMBRE.map((n) => ({ t: n.slice(0, 3), ancho: 1, alin: 'd' })), { t: 'Total', ancho: 1.3, alin: 'd' }], filas, total: ['Total', ...tot.map((v) => v || ''), tot.reduce((a, b) => a + b, 0)] });
      return m;
    }
    case 'control': {
      const f = p.fecha || hoy, turno = p.turno || 'Matutino', tc = D.cfg.turnos[turno];
      const docs = D.docentes.filter((d) => d.estado !== 'Inactivo' && turnosDoc(D, d._id).includes(turno)).sort((a, b) => ord(a.nombre, b.nombre));
      const m = cabecera(config, 'Control diario de asistencia', `${DIAS_NOMBRE[diaSemana(f)]} ${fechaLarga(f)} · Turno ${turno.toLowerCase()} (${tc.entrada}–${tc.salida})`, 'h', { fecha, firmas: [firmaSub(config || {}, turno), firmaDirector(config)] });
      const filas = docs.map((d, i) => {
        const pl = plazasDe(D.plazas, d._id, true).find((q) => q.turno === turno), bl = bloquesDelDia(pl, D.cfg, f, D.feriadosSet);
        const per = vivos(D.permisos).find((x) => x.docente === d._id && x.inicio <= f && x.fin >= f);
        return [i + 1, d.nombre, bl.length ? bl.map((b) => b.join('–')).join(' / ') : 'No labora', '', '', '', '', per ? 'Permiso: ' + nombreTipo(D, per.tipo) : ''];
      });
      m.bloques.push({ columnas: [{ t: '#', ancho: 0.5 }, { t: 'Docente', ancho: 3.4 }, { t: 'Le toca', ancho: 1.5 }, { t: 'Hora de entrada', ancho: 1.3 }, { t: 'Firma de entrada', ancho: 2 }, { t: 'Hora de salida', ancho: 1.3 }, { t: 'Firma de salida', ancho: 2 }, { t: 'Observaciones', ancho: 2.2 }], filas });
      return m;
    }
    case 'saldos': {
      const tipos = D.tipos.filter((t) => t.estado !== 'Inactivo'), lim = tipos.filter((t) => t.limite_dias > 0), sin = tipos.filter((t) => !(t.limite_dias > 0));
      const docs = D.docentes.filter((d) => d.estado !== 'Inactivo' && plazasDe(D.plazas, d._id, true).length && delTurno(D, d._id, p.turno)).sort((a, b) => ord(a.nombre, b.nombre));
      const m = cabecera(config, 'Saldos de permisos', `Año ${D.anio}${sufTurno} · al ${fmtFecha(hoy)}`, 'h', { fecha, firmas: [firmaDirector(config)] });
      const filas = docs.map((d) => {
        const s = saldosDocente({ docenteId: d._id, anio: D.anio, permisos: D.permisos, tipos: D.tipos, plazas: D.plazas, cfg: D.cfg, turno: turnosDoc(D, d._id)[0] }), Jd = s.jornada;
        return [d.nombre, turnosDoc(D, d._id).map((t) => t[0]).join('/'), ...lim.flatMap((t) => { const r = s.tipos[t._id]; return [formatoTiempo(r.usado, Jd, true), formatoTiempo(r.saldo, Jd, true)]; }), ...sin.map((t) => s.tipos[t._id].cuenta)];
      });
      m.bloques.push({ columnas: [{ t: 'Docente', ancho: 3.6 }, { t: 'Turno', ancho: 0.7 }, ...lim.flatMap((t) => [{ t: `${t.nombre} · usado`, ancho: 1.4, alin: 'd' }, { t: `${t.nombre} · saldo (de ${t.limite_dias} d)`, ancho: 1.4, alin: 'd' }]), ...sin.map((t) => ({ t: t.nombre + ' (registros)', ancho: 1.2, alin: 'd' }))], filas });
      return m;
    }
    case 'nomina': {
      const mes = p.mes || hoy.slice(0, 7), d0 = mes + '-01', d1 = finDeMes(Number(mes.slice(0, 4)), Number(mes.slice(5)));
      const docs = D.docentes.filter((d) => d.estado !== 'Inactivo' && delTurno(D, d._id, p.turno)).sort((a, b) => ord(a.nombre, b.nombre));
      const m = cabecera(config, 'Resumen mensual para planilla', `${MESES_NOMBRE[Number(mes.slice(5)) - 1]} ${mes.slice(0, 4)}${sufTurno}`, 'h', { fecha, firmas: [firmaDirector(config), firmaSub(config || {}, p.turno || 'Matutino')] });
      let tPer = 0, tTar = 0, tMin = 0, tIna = 0;
      const filas = docs.map((d) => {
        const pls = plazasDe(D.plazas, d._id, true).filter((q) => !p.turno || q.turno === p.turno);
        let per = 0;
        for (const x of vivos(D.permisos)) { if (x.docente !== d._id || x.fin < d0 || x.inicio > d1) continue; if (x.inicio < d0 || x.fin > d1) continue; const pl = plazasDe(D.plazas, d._id).find((q) => q.turno === x.turno), jj = x.jornada_min || jornadaDePlaza(pl, D.cfg); per += minutosPermiso(x, jj) / jj; }
        const A = vivos(D.asistencia).filter((a) => a.docente === d._id && a.fecha >= d0 && a.fecha <= d1 && (!p.turno || a.turno === p.turno));
        const tar = A.filter((a) => a.tipo === 'Llegada tardía'), ina = A.filter((a) => a.tipo === 'Inasistencia' && !a.justificada), minT = tar.reduce((s, a) => s + (a.minutos || 0), 0);
        per = Math.round(per * 100) / 100; tPer += per; tTar += tar.length; tMin += minT; tIna += ina.length;
        return [d.nombre, d.nip, pls.map((q) => q.forma_pago).join('/'), pls.map((q) => q.turno[0]).join('/'), d.nombramiento, per || '', tar.length || '', minT || '', ina.length || ''];
      });
      m.bloques.push({ columnas: [{ t: 'Docente', ancho: 3.4 }, { t: 'NIP', ancho: 1 }, { t: 'Partida', ancho: 0.9 }, { t: 'Turno', ancho: 0.7 }, { t: 'Nombramiento', ancho: 1.8 }, { t: 'Permisos (jornadas)', ancho: 1.2, alin: 'd' }, { t: 'Tardías', ancho: 0.9, alin: 'd' }, { t: 'Min. tarde', ancho: 1, alin: 'd' }, { t: 'Inasist. sin justificar', ancho: 1.3, alin: 'd' }], filas, total: ['Total', '', '', '', '', Math.round(tPer * 100) / 100, tTar, tMin, tIna], nota: 'Partidas: ' + Object.keys(PARTIDA_NOMBRE).map((k) => `${k} = ${PARTIDA_NOMBRE[k]}`).join(' · ') });
      return m;
    }
    case 'carga': {
      const docs = D.docentes.filter((d) => d.estado !== 'Inactivo' && delTurno(D, d._id, p.turno)).sort((a, b) => ord(a.nombre, b.nombre));
      const m = cabecera(config, 'Carga académica por docente', `Año ${D.anio}${sufTurno} · horas por semana`, 'v', { fecha, firmas: [firmaDirector(config)] });
      const filas = [];
      let tot = 0;
      for (const d of docs) {
        const mias = D.carga.filter((c) => c.docente === d._id).map((c) => ({ s: D.secciones.find((x) => x._id === c.seccion), mat: D.materias.find((x) => x._id === c.materia), h: c.horas })).filter((x) => x.s && (!p.turno || x.s.turno === p.turno)).sort((a, b) => ord(secNombre(a.s), secNombre(b.s)));
        if (!mias.length) continue;
        mias.forEach((x, i) => filas.push([i === 0 ? d.nombre : '', secNombre(x.s), x.mat ? x.mat.nombre : '?', x.h]));
        const h = mias.reduce((s, x) => s + x.h, 0); tot += h;
        filas.push(['', '', 'Subtotal ' + d.nombre.split(' ')[0], h]);
      }
      m.bloques.push({ columnas: [{ t: 'Docente', ancho: 3 }, { t: 'Sección', ancho: 1.4 }, { t: 'Materia', ancho: 2.6 }, { t: 'Horas', ancho: 0.8, alin: 'd' }], filas, total: ['Total de horas', '', '', tot] });
      return m;
    }
    case 'nomina_docentes': {
      const verDui = (D.expedientes || []).length > 0;
      const dui = new Map(vivos(D.expedientes).map((e) => [e.docente, e.dui || '']));
      const docs = vivos(D.docentes).filter((d) => d.estado !== 'Inactivo' && delTurno(D, d._id, p.turno)).sort((a, b) => ord(a.nombre, b.nombre));
      const m = cabecera(config, 'Nómina de docentes', `Al ${fmtFecha(hoy)}${sufTurno}`, 'h', { fecha, firmas: [firmaDirector(config)] });
      const filas = docs.map((d, i) => {
        const pl = plazasDe(D.plazas, d._id, true).filter((q) => !p.turno || q.turno === p.turno);
        return [i + 1, d.nip, d.nombre, ...(verDui ? [dui.get(d._id) || ''] : []), pl.map((q) => q.turno).join(' y '), pl.map((q) => q.forma_pago).join('/'), pl.map((q) => formatoHM(jornadaDePlaza(q, D.cfg)) + ' h').join(' / '),
          [d.nombramiento, d.vigencia ? 'hasta ' + fmtFecha(d.vigencia) : '', pl[0] ? textoHorario(pl[0], D.cfg) : ''].filter(Boolean).join(' · ')];
      });
      m.bloques.push({ columnas: [{ t: '#', ancho: 0.5 }, { t: 'NIP', ancho: 1.1 }, { t: 'Nombre', ancho: 3.4 }, ...(verDui ? [{ t: 'DUI', ancho: 1.3 }] : []), { t: 'Turno', ancho: 1.5 }, { t: 'F. P.', ancho: 0.7 }, { t: 'Jornada', ancho: 1 }, { t: 'Nombramiento y horario', ancho: 3 }], filas, total: ['', '', docs.length + ' docente(s)', ...(verDui ? [''] : []), '', '', '', ''] });
      return m;
    }
    case 'expediente_docente': return informeExpedienteDocente(D, p.docente, config);
    case 'expedientes': {
      const m = cabecera(config, 'Revisión de expedientes', `Al ${fmtFecha(hoy)}`, 'h', { fecha, firmas: [firmaDirector(config)] });
      const filas = D.docentes.filter((d) => d.estado !== 'Inactivo').sort((a, b) => ord(a.nombre, b.nombre)).map((d) => {
        const r = revisionExpediente(d, D.expedientes.find((e) => e.docente === d._id), D.items.filter((i) => i.docente === d._id));
        return [d.nombre, r.pct + '%', r.checks.filter((c) => !c[1]).map((c) => c[0]).join(', ') || 'Completo'];
      });
      m.bloques.push({ columnas: [{ t: 'Docente', ancho: 3 }, { t: 'Completo', ancho: 0.9, alin: 'd' }, { t: 'Falta', ancho: 7 }], filas });
      return m;
    }
    default: throw new Error('Informe desconocido.');
  }
}

export const nombreArchivo = (m, ext) => (m.titulo + '-' + (m.subtitulo || '')).normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-zA-Z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 70).toLowerCase() + '.' + ext;

// Expediente de un docente para entregárselo (o enviárselo): sus datos de trabajo, saldos, permisos y llegadas tardías del año.
// No incluye DUI, dirección ni otros datos personales.
export function informeExpedienteDocente(D, docenteId, config) {
  const d = vivos(D.docentes).find((x) => x._id === docenteId);
  if (!d) throw new Error('El docente no existe.');
  const hoy = D.hoy, J = D.cfg.jornadaMin, pls = plazasDe(D.plazas, d._id, true);
  const m = cabecera(config, 'Expediente de permisos y asistencia', `${d.nombre} · Año ${D.anio}`, 'v', { fecha: fmtFecha(hoy), firmas: [firmaDirector(config)] });
  m.bloques.push({ titulo: 'Datos de trabajo', columnas: [{ t: 'Dato', ancho: 1.6 }, { t: 'Detalle', ancho: 4 }], filas: [
    ['NIP', d.nip], ['Turno', pls.map((q) => q.turno).join(' y ') || '—'], ['Partida', pls.map((q) => q.forma_pago + ' (' + (PARTIDA_NOMBRE[q.forma_pago] || '') + ')').join(' / ') || '—'],
    ['Jornada', pls.map((q) => formatoHM(jornadaDePlaza(q, D.cfg)) + ' h = 1 día de permiso').join(' / ') || '—'], ['Nombramiento', d.nombramiento + (d.vigencia ? ' · vigente hasta ' + fmtFecha(d.vigencia) : '')]] });
  const s = saldosDocente({ docenteId: d._id, anio: D.anio, permisos: D.permisos, tipos: D.tipos, plazas: D.plazas, cfg: D.cfg, turno: (pls[0] || {}).turno });
  const Jd = s.jornada || J;
  m.bloques.push({ titulo: 'Saldos de permisos', columnas: [{ t: 'Tipo', ancho: 3 }, { t: 'Límite anual', ancho: 1.2, alin: 'd' }, { t: 'Usado', ancho: 1.4, alin: 'd' }, { t: 'Saldo', ancho: 1.4, alin: 'd' }],
    filas: D.tipos.filter((t) => t.estado !== 'Inactivo').map((t) => { const r = s.tipos[t._id]; return r.lim ? [t.nombre, t.limite_dias + ' d', formatoTiempo(r.usado, Jd, true), formatoTiempo(r.saldo, Jd, true)] : [t.nombre, 'sin límite', r.cuenta + ' registro(s)', '—']; }) });
  const perm = vivos(D.permisos).filter((x) => x.docente === d._id).sort((a, b) => a.inicio.localeCompare(b.inicio));
  m.bloques.push({ titulo: 'Permisos del año', columnas: [{ t: 'Tipo', ancho: 2.6 }, { t: 'Inicio', ancho: 1.2 }, { t: 'Fin', ancho: 1.2 }, { t: 'Duración', ancho: 1.4 }, { t: 'Observación', ancho: 2.6 }],
    filas: perm.map((x) => { const pl = pls.find((q) => q.turno === x.turno); return [nombreTipo(D, x.tipo), fmtFecha(x.inicio), fmtFecha(x.fin), formatoTiempo(minutosPermiso(x, x.jornada_min || jornadaDePlaza(pl, D.cfg)), x.jornada_min || jornadaDePlaza(pl, D.cfg), true), x.obs || '']; }) });
  const asis = vivos(D.asistencia).filter((a) => a.docente === d._id).sort((a, b) => a.fecha.localeCompare(b.fecha));
  m.bloques.push({ titulo: 'Llegadas tardías e inasistencias', columnas: [{ t: 'Fecha', ancho: 1.2 }, { t: 'Tipo', ancho: 1.8 }, { t: 'Hora', ancho: 0.8 }, { t: 'Min.', ancho: 0.8, alin: 'd' }, { t: 'Justificada', ancho: 1.1 }, { t: 'Observación', ancho: 2.6 }],
    filas: asis.map((a) => [fmtFecha(a.fecha), a.tipo, a.hora || '', a.minutos || '', a.justificada ? 'Sí' : 'No', a.obs || '']) });
  return m;
}
