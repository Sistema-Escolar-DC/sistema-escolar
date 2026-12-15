// Calendario, entregas y avisos. Funciones puras: el servidor las exige y la web las usa para pintar.
import { sumarDias, diaSemana, diasEntre, finDeMes, horaAMin } from './comun.js';
import { TURNOS, proximoCumple } from './reglas-personal.js';

export const TIPOS_EVENTO = ['Reunión', 'Actividad', 'Evaluación', 'Capacitación', 'Acto cívico', 'Entrega de notas', 'Otro'];
export const DESTINOS = ['Todos', ...TURNOS];
export const ESTADOS_ENTREGA = ['Pendiente', 'Entregado', 'Tarde', 'No aplica'];
export const IMPORTANCIA = ['Normal', 'Urgente'];

const vivasAg = (l) => (l || []).filter((x) => !x._del);
const porIdAg = (l, id) => vivasAg(l).find((x) => x._id === id) || null;

// ---------------------------------------------------------------- eventos
export function reglasEvento({ fila, anio }) {
  const errores = [];
  if (fila.fecha && anio && Number(fila.fecha.slice(0, 4)) !== anio) errores.push('La fecha es de otro año; cambie el año de trabajo.');
  if (fila.hasta) {
    if (fila.hasta < fila.fecha) errores.push('La fecha final es anterior a la inicial.');
    else if (diasEntre(fila.fecha, fila.hasta) > 60) errores.push('Un evento no puede durar más de 60 días.');
    if (anio && Number(fila.hasta.slice(0, 4)) !== anio) errores.push('La fecha final es de otro año.');
  }
  const a = horaAMin(fila.inicio), z = horaAMin(fila.fin);
  if (fila.fin && !fila.inicio) errores.push('Indique la hora de inicio.');
  if (a !== null && z !== null && z <= a) errores.push('La hora final debe ser posterior a la inicial.');
  return { errores, avisos: [] };
}

// ---------------------------------------------------------------- entregas
// El estado «Entregado» pasa solo a «Tarde» si la fecha de entrega supera el límite.
export function reglasEntregaEstado({ fila, entrega, docentes }) {
  const errores = [], derivados = { estado: fila.estado };
  if (!entrega) errores.push('La entrega no existe.');
  const d = porIdAg(docentes, fila.docente);
  if (!d) errores.push('El docente no existe.');
  if (fila.estado === 'Entregado' || fila.estado === 'Tarde') {
    if (!fila.fecha_entrega) errores.push('Indique la fecha en que entregó.');
    else if (entrega) derivados.estado = fila.fecha_entrega > entrega.fecha_limite ? 'Tarde' : 'Entregado';
  } else if (fila.fecha_entrega) derivados.fecha_entrega = '';
  return { errores, avisos: [], derivados };
}

export function reglasAviso({ fila, anio }) {
  const errores = [];
  if (fila.fecha_fin && fila.fecha_fin < fila.fecha_inicio) errores.push('La fecha final es anterior a la inicial.');
  if (fila.fecha_inicio && anio && Number(fila.fecha_inicio.slice(0, 4)) !== anio) errores.push('La fecha de inicio es de otro año.');
  return { errores, avisos: [] };
}

// Docentes a quienes les toca una entrega (según el turno destinatario).
export function destinatarios({ destino, docentes, plazas }) {
  return vivasAg(docentes).filter((d) => d.estado !== 'Inactivo' && (destino === 'Todos' || !destino || vivasAg(plazas).some((p) => p.docente === d._id && p.estado !== 'Inactiva' && p.turno === destino)));
}

// Avance de una entrega: { total, entregadas, tarde, pendientes, noAplica, vencida, dias }
export function avanceEntrega({ entrega, estados, docentes, plazas, hoy }) {
  const dest = destinatarios({ destino: entrega.destino, docentes, plazas });
  const mios = vivasAg(estados).filter((e) => e.entrega === entrega._id);
  let ent = 0, tarde = 0, na = 0;
  const pend = [];
  for (const d of dest) {
    const e = mios.find((x) => x.docente === d._id);
    if (!e || e.estado === 'Pendiente') pend.push(d);
    else if (e.estado === 'Entregado') ent++;
    else if (e.estado === 'Tarde') tarde++;
    else na++;
  }
  const dias = diasEntre(hoy, entrega.fecha_limite);
  return { total: dest.length - na, entregadas: ent, tarde, pendientes: pend, noAplica: na, vencida: dias < 0 && entrega.estado !== 'Cerrada' && pend.length > 0, dias };
}

// ---------------------------------------------------------------- avisos
export const avisoVigente = (a, hoy) => a.fecha_inicio <= hoy && (!a.fecha_fin || a.fecha_fin >= hoy);

// ---------------------------------------------------------------- campana de avisos
// Lo que la campana y la franja superior muestran: entregas por vencer, avisos urgentes, eventos de hoy y alertas críticas del personal.
// Cada elemento: { nivel: 'bad'|'warn'|'ok', tipo, texto, detalle, ruta }. Ordenados de lo más urgente a lo menos.
export function notificaciones({ hoy, turno, entregas, estados, docentes, plazas, avisos, eventos, alertas }) {
  const out = [];
  const delTurno = (d) => !turno || d === 'Todos' || !d || d === turno;
  for (const e of vivasAg(entregas)) {
    if (e.estado === 'Cerrada' || !delTurno(e.destino)) continue;
    const av = avanceEntrega({ entrega: e, estados, docentes, plazas, hoy });
    if (!av.pendientes.length || av.dias > 3) continue;
    const pend = av.pendientes.length + ' sin entregar';
    if (av.dias < 0) out.push({ nivel: 'bad', tipo: 'entrega', texto: 'Entrega vencida: ' + e.nombre, detalle: 'Venció hace ' + (-av.dias) + (av.dias === -1 ? ' día · ' : ' días · ') + pend, ruta: 'entregas', orden: 0 + av.dias / 1000 });
    else if (av.dias === 0) out.push({ nivel: 'bad', tipo: 'entrega', texto: 'Vence hoy: ' + e.nombre, detalle: pend, ruta: 'entregas', orden: 1 });
    else out.push({ nivel: 'warn', tipo: 'entrega', texto: 'Vence en ' + av.dias + (av.dias === 1 ? ' día: ' : ' días: ') + e.nombre, detalle: pend, ruta: 'entregas', orden: 2 + av.dias / 10 });
  }
  for (const a of vivasAg(avisos)) {
    if (!avisoVigente(a, hoy) || !delTurno(a.destino)) continue;
    if (a.importancia === 'Urgente') out.push({ nivel: 'bad', tipo: 'aviso', texto: 'Aviso urgente: ' + a.titulo, detalle: '', ruta: 'avisos', orden: 4 });
    else if (a.fecha_inicio === hoy) out.push({ nivel: 'ok', tipo: 'aviso', texto: 'Aviso nuevo: ' + a.titulo, detalle: '', ruta: 'avisos', orden: 8 });
  }
  for (const e of vivasAg(eventos)) {
    if (!delTurno(e.turno) || e.fecha > hoy || (e.hasta || e.fecha) < hoy) continue;
    out.push({ nivel: 'ok', tipo: 'evento', texto: 'Hoy: ' + e.titulo, detalle: [e.inicio && e.inicio + (e.fin ? '–' + e.fin : ''), e.lugar].filter(Boolean).join(' · '), ruta: 'calendario', orden: 9 });
  }
  for (const a of alertas || []) {
    if (a.nivel !== 'bad') continue;
    out.push({ nivel: 'bad', tipo: 'personal', texto: a.nombre, detalle: a.texto, ruta: a.clase === 'saldo' ? 'saldos' : 'expediente/' + a.docente, orden: 5 });
  }
  return out.sort((x, y) => x.orden - y.orden);
}

// ---------------------------------------------------------------- calendario
// Devuelve { 'AAAA-MM-DD': [{ tipo, texto, nivel, id }] } con todo lo que pasa en el mes.
// tipo: feriado | evento | entrega | permiso | cumple | aviso. Los permisos y cumpleaños solo se incluyen si se pasan los datos.
export function itemsDelMes({ anio, mes, feriados, eventos, entregas, permisos, docentes, expedientes, avisos, estados, plazas, hoy }) {
  const d0 = anio + '-' + String(mes).padStart(2, '0') + '-01', d1 = finDeMes(anio, mes);
  const out = {};
  const add = (f, o) => { (out[f] = out[f] || []).push(o); };
  for (const f of vivasAg(feriados)) if (f.fecha >= d0 && f.fecha <= d1) add(f.fecha, { tipo: 'feriado', texto: f.descripcion, nivel: 'warn', id: f._id });
  for (const e of vivasAg(eventos)) {
    const fin = e.hasta || e.fecha;
    if (fin < d0 || e.fecha > d1) continue;
    for (let f = e.fecha < d0 ? d0 : e.fecha; f <= fin && f <= d1; f = sumarDias(f, 1)) add(f, { tipo: 'evento', texto: (e.inicio ? e.inicio + ' ' : '') + e.titulo, nivel: e.tipo === 'Evaluación' ? 'bad' : 'info', id: e._id, turno: e.turno });
  }
  for (const en of vivasAg(entregas)) {
    if (en.fecha_limite < d0 || en.fecha_limite > d1) continue;
    const av = estados && docentes ? avanceEntrega({ entrega: en, estados, docentes, plazas, hoy: hoy || d0 }) : null;
    add(en.fecha_limite, { tipo: 'entrega', texto: 'Entrega: ' + en.nombre + (av ? ' (' + av.pendientes.length + ' pendientes)' : ''), nivel: av && av.pendientes.length && en.estado !== 'Cerrada' ? 'warn' : 'ok', id: en._id });
  }
  for (const p of vivasAg(permisos)) {
    if (p.fin < d0 || p.inicio > d1) continue;
    const nom = (porIdAg(docentes, p.docente) || {}).nombre || '?';
    for (let f = p.inicio < d0 ? d0 : p.inicio; f <= p.fin && f <= d1; f = sumarDias(f, 1)) { const w = diaSemana(f); if (w >= 1 && w <= 5) add(f, { tipo: 'permiso', texto: nom, nivel: 'muted', id: p._id }); }
  }
  for (const e of vivasAg(expedientes)) {
    if (!e.nacimiento) continue;
    const md = e.nacimiento.slice(5, 7);
    if (Number(md) !== mes) continue;
    const dia = e.nacimiento.slice(8, 10);
    const f = anio + '-' + md + '-' + (md === '02' && dia === '29' && !((anio % 4 === 0 && anio % 100 !== 0) || anio % 400 === 0) ? '28' : dia);
    add(f, { tipo: 'cumple', texto: 'Cumpleaños: ' + ((porIdAg(docentes, e.docente) || {}).nombre || '?'), nivel: 'ok', id: e._id });
  }
  for (const a of vivasAg(avisos)) {
    if (a.fecha_inicio >= d0 && a.fecha_inicio <= d1) add(a.fecha_inicio, { tipo: 'aviso', texto: 'Aviso: ' + a.titulo, nivel: a.importancia === 'Urgente' ? 'bad' : 'info', id: a._id });
  }
  return out;
}

// Lo que viene en los próximos `dias` días, ordenado (para el inicio).
export function proximos({ hoy, dias, feriados, eventos, entregas, estados, docentes, plazas, expedientes }) {
  const out = [];
  const fin = sumarDias(hoy, dias);
  for (const f of vivasAg(feriados)) if (f.fecha >= hoy && f.fecha <= fin) out.push({ fecha: f.fecha, tipo: 'feriado', texto: f.descripcion });
  for (const e of vivasAg(eventos)) { const f = e.hasta && e.fecha < hoy && e.hasta >= hoy ? hoy : e.fecha; if (f >= hoy && f <= fin) out.push({ fecha: f, tipo: 'evento', texto: (e.inicio ? e.inicio + ' ' : '') + e.titulo }); }
  for (const en of vivasAg(entregas)) {
    if (en.estado === 'Cerrada' || en.fecha_limite < hoy || en.fecha_limite > fin) continue;
    const av = avanceEntrega({ entrega: en, estados, docentes, plazas, hoy });
    if (av.pendientes.length) out.push({ fecha: en.fecha_limite, tipo: 'entrega', texto: en.nombre + ': ' + av.pendientes.length + ' sin entregar' });
  }
  for (const e of vivasAg(expedientes)) { const c = proximoCumple(e.nacimiento, hoy); if (c && c.dias <= dias) out.push({ fecha: c.fecha, tipo: 'cumple', texto: 'Cumpleaños de ' + ((porIdAg(docentes, e.docente) || {}).nombre || '?') }); }
  return out.sort((a, b) => a.fecha.localeCompare(b.fecha) || a.tipo.localeCompare(b.tipo));
}

// ---------------------------------------------------------------- exportar a .ics (Google Calendar, Outlook, teléfono)
const icsTxt = (s) => String(s).replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\r?\n/g, '\\n');
const icsFecha = (f) => f.replace(/-/g, '');
export function crearIcs({ nombre, eventos, feriados, entregas }) {
  const L = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Sistema escolar//Agenda//ES', 'CALSCALE:GREGORIAN', 'X-WR-CALNAME:' + icsTxt(nombre || 'Agenda escolar')];
  const dia = (uid, ini, fin, titulo, desc) => {
    L.push('BEGIN:VEVENT', 'UID:' + uid + '@sistema-escolar', 'DTSTAMP:20000101T000000Z', 'DTSTART;VALUE=DATE:' + icsFecha(ini), 'DTEND;VALUE=DATE:' + icsFecha(sumarDias(fin, 1)), 'SUMMARY:' + icsTxt(titulo));
    if (desc) L.push('DESCRIPTION:' + icsTxt(desc));
    L.push('END:VEVENT');
  };
  for (const e of vivasAg(eventos)) {
    if (e.inicio) {
      const fin = e.fin || e.inicio;
      L.push('BEGIN:VEVENT', 'UID:' + e._id + '@sistema-escolar', 'DTSTAMP:20000101T000000Z', 'DTSTART:' + icsFecha(e.fecha) + 'T' + e.inicio.replace(':', '') + '00', 'DTEND:' + icsFecha(e.hasta || e.fecha) + 'T' + fin.replace(':', '') + '00', 'SUMMARY:' + icsTxt(e.titulo));
      if (e.lugar) L.push('LOCATION:' + icsTxt(e.lugar));
      if (e.descripcion) L.push('DESCRIPTION:' + icsTxt(e.descripcion));
      L.push('END:VEVENT');
    } else dia(e._id, e.fecha, e.hasta || e.fecha, e.titulo, e.descripcion);
  }
  for (const f of vivasAg(feriados)) dia('fer' + f._id, f.fecha, f.fecha, f.descripcion);
  for (const en of vivasAg(entregas)) dia('ent' + en._id, en.fecha_limite, en.fecha_limite, 'Entrega: ' + en.nombre, en.descripcion);
  L.push('END:VCALENDAR');
  return L.join('\r\n') + '\r\n';
}
