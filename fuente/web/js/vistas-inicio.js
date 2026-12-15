// Pantalla de inicio: resumen del día, alertas del personal y accesos rápidos.
import { defView } from './registro.js';
import { esc, bus, hoyISO, formatoFecha, icono } from './util.js';
import { alertasPersonal, fechaLarga, DIAS_NOMBRE } from './compartido/reglas-personal.js';
import { diaSemana } from './compartido/comun.js';
import { nombreDe, etiquetaTurno } from './personal-datos.js';
import { cargarAgenda } from './vistas-calendario.js';
import { proximos, avisoVigente } from './compartido/reglas-agenda.js';

defView('inicio', 'Inicio', (cont, app) => {
  const p = app.perfil();
  const h = new Date().getHours();
  const saludo = h < 12 ? 'Buenos días' : h < 19 ? 'Buenas tardes' : 'Buenas noches';
  let vivo = true;
  const verPersonal = app.puede('docentes', 'leer');
  const pintar = async () => {
    const [D, cola, rech] = await Promise.all([verPersonal ? cargarAgenda(app) : null, app.alm.cola(), app.alm.rechazados()]);
    if (!vivo) return;
    const kpi = (v, l, s = '', cls = '') => `<div class="card kpi"><div class="v ${cls}">${v}</div><div class="l">${esc(l)}</div><div class="s">${esc(s)}</div></div>`;
    let cuerpo = '<div class="card"><p class="muted" style="margin:0">Su rol no incluye el módulo de personal. Use el menú para ver lo que tiene disponible.</p></div>';
    if (D) {
      const hoy = hoyISO(), delAnio = hoy.startsWith(String(app.anio())) ? hoy : app.anio() + '-12-31';
      const activos = D.docentes.filter((d) => d.estado !== 'Inactivo');
      const permHoy = D.permisos.filter((x) => x.inicio <= delAnio && x.fin >= delAnio);
      const tardHoy = D.asistencia.filter((a) => a.fecha === delAnio && a.tipo === 'Llegada tardía');
      const inaHoy = D.asistencia.filter((a) => a.fecha === delAnio && a.tipo === 'Inasistencia');
      const alertas = app.puede('expedientes', 'leer') || app.puede('permisos', 'leer')
        ? alertasPersonal({ hoy, docentes: D.docentes, plazas: D.plazas, permisos: D.permisos, asistencias: D.asistencia, tipos: D.tipos, expedientes: D.expedientes, items: D.items, cfg: D.cfg, anio: app.anio() }) : [];
      const grupo = (nivel, titulo) => {
        const L = alertas.filter((a) => a.nivel === nivel);
        return L.length ? `<div class="card"><h4>${titulo} <span class="tag ${nivel}">${L.length}</span></h4><div class="alist">${L.slice(0, 12).map((a) => `<div class="al ${nivel}"><b>${esc(a.nombre)}</b> · ${esc(a.texto)}</div>`).join('')}${L.length > 12 ? `<div class="small muted">y ${L.length - 12} más…</div>` : ''}</div></div>` : '';
      };
      const prox = proximos({ hoy, dias: 14, feriados: D.feriados, eventos: D.eventos, entregas: D.entregas, estados: D.estados, docentes: D.docentes, plazas: D.plazas, expedientes: D.expedientes });
      const avs = D.avisos.filter((a) => avisoVigente(a, hoy)).sort((a, b) => (b.importancia === 'Urgente') - (a.importancia === 'Urgente') || b.fecha_inicio.localeCompare(a.fecha_inicio)).slice(0, 4);
      const lista = (arr, f) => arr.length ? arr.map(f).join('') : '<div class="muted small">Sin registros.</div>';
      cuerpo = `<div class="kpis">
          ${kpi(activos.length, 'Docentes activos', `Plazas: ${D.plazas.filter((x) => x.estado !== 'Inactiva' && x.turno === 'Matutino').length} matutinas · ${D.plazas.filter((x) => x.estado !== 'Inactiva' && x.turno === 'Vespertino').length} vespertinas`)}
          ${kpi(permHoy.length, 'Con permiso hoy', DIAS_NOMBRE[diaSemana(delAnio)] + ' ' + formatoFecha(delAnio))}
          ${kpi(tardHoy.length, 'Llegadas tardías hoy', inaHoy.length ? inaHoy.length + ' inasistencia(s)' : 'Sin inasistencias', tardHoy.length ? 'txt-warn' : '')}
          ${kpi(alertas.filter((a) => a.nivel === 'bad').length, 'Alertas críticas', alertas.filter((a) => a.nivel === 'warn').length + ' advertencias', alertas.some((a) => a.nivel === 'bad') ? 'txt-bad' : '')}
        </div>
        <div class="row" style="margin-bottom:14px">
          ${app.puede('permisos', 'escribir') ? `<a class="btn primary" href="#/permisos">${icono('permiso')} Registrar permisos</a>` : ''}
          ${app.puede('asistencia', 'escribir') ? `<a class="btn" href="#/asistencia">${icono('reloj')} Llegadas tardías</a>` : ''}
          ${app.puede('docentes', 'leer') ? `<a class="btn" href="#/saldos">${icono('saldo')} Saldos</a>` : ''}
        </div>
        <div class="grid g2" style="align-items:start"><div class="stack">${grupo('bad', 'Requieren atención')}${grupo('warn', 'Advertencias')}${grupo('ok', 'Cumpleaños de la semana') || ''}${!alertas.length ? '<div class="card"><p class="muted" style="margin:0">Sin alertas. Todo en orden.</p></div>' : ''}</div>
        <div class="stack"><div class="card"><h4>Permisos de hoy</h4>${lista(permHoy, (x) => `<div class="al"><b>${esc(nombreDe(D, x.docente))}</b> ${etiquetaTurno(x.turno)} · ${esc((D.tipos.find((t) => t._id === x.tipo) || {}).nombre || '')}</div>`)}</div>
        <div class="card"><h4>Próximos 14 días <a class="small" href="#/calendario">Calendario</a></h4>${lista(prox.slice(0, 8), (x) => `<div class="al ${x.tipo === 'entrega' ? 'warn' : ''}"><b>${formatoFecha(x.fecha)}</b> · ${esc(x.texto)}</div>`)}</div>
        ${avs.length ? `<div class="card"><h4>Avisos vigentes <a class="small" href="#/avisos">Ver todos</a></h4>${avs.map((a) => `<div class="al ${a.importancia === 'Urgente' ? 'bad' : ''}"><b>${esc(a.titulo)}</b></div>`).join('')}</div>` : ''}
        <div class="card"><h4>Llegadas tardías de hoy</h4>${lista(tardHoy, (a) => `<div class="al"><b>${esc(nombreDe(D, a.docente))}</b> ${etiquetaTurno(a.turno)} · ${a.minutos} min</div>`)}</div></div></div>`;
    }
    cont.innerHTML = `
      <div class="sectionHead"><div><h2 style="margin:0;font-size:20px">${saludo}, ${esc(p.usuario.nombre.split(' ')[0])}</h2>
        <p>${esc(p.config.escuela_nombre)} · ${esc(p.usuario.rol)}${p.usuario.cargo ? ' · ' + esc(p.usuario.cargo) : ''} · Año ${app.anio()} · ${esc(fechaLarga(hoyISO()))}</p></div>
        <span class="tag ${cola.length ? 'pend' : 'ok'}">${cola.length ? cola.length + ' cambio(s) por sincronizar' : 'Todo sincronizado'}</span></div>
      ${rech.length ? `<div class="alert warn" style="margin-bottom:14px"><b>${rech.length} cambio(s) no se guardaron en el servidor.</b> Revíselos en <a href="#/cuenta">Mi cuenta y sincronización</a>.</div>` : ''}
      ${cuerpo}`;
  };
  pintar();
  const off = [bus.on('datos', pintar), bus.on('estado', pintar)];
  return () => { vivo = false; off.forEach((f) => f()); };
});
