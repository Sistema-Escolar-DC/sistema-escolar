// Estadísticas del año: permisos, llegadas tardías, inasistencias, carga horaria y suplencias.
import { defView } from './registro.js';
import { esc, bus } from './util.js';
import { MESES_NOMBRE, resumenAnual, formatoHM } from './compartido/reglas-personal.js';
import { horasAsignadas } from './compartido/reglas-academico.js';
import { cargarAcademico } from './academico-datos.js';
import { barras, barrasH, leyenda, tablaDatos, PALETA } from './graficos.js';

const MES3 = MESES_NOMBRE.map((m) => m.slice(0, 3));

defView('estadisticas', 'Estadísticas', (cont, app) => {
  let vivo = true;
  const pintar = async () => {
    const A = await cargarAcademico(app); if (!vivo) return;
    const R = resumenAnual({ anio: A.anio, permisos: A.permisos, asistencias: A.asistencia, plazas: A.plazas, tipos: A.tipos, cfg: A.cfg, docentes: A.docentes });
    const J = A.cfg.jornadaMin, dias = (m) => Math.round((m / J) * 10) / 10;
    const kpi = (v, l, s = '') => `<div class="card kpi"><div class="v">${v}</div><div class="l">${esc(l)}</div><div class="s">${esc(s)}</div></div>`;
    const tiposAct = A.tipos.filter((t) => R.porTipoMes[t._id] && R.porTipoMes[t._id].some((x) => x > 0));
    const serP = tiposAct.map((t, i) => ({ nombre: t.nombre, color: t.color && /^#[0-9a-f]{6}$/i.test(t.color) ? t.color : PALETA[i % PALETA.length], valores: R.porTipoMes[t._id].map(dias) }));
    const serT = [{ nombre: 'Llegadas tardías', color: PALETA[1], valores: R.tardiasMes }];
    const supMes = new Array(12).fill(0);
    for (const s of A.suplencias) if (s.fecha.startsWith(String(A.anio))) supMes[Number(s.fecha.slice(5, 7)) - 1]++;
    const serS = [{ nombre: 'Suplencias', color: PALETA[2], valores: supMes }];
    const hs = A.docentes.filter((d) => d.estado !== 'Inactivo').map((d) => ({ etiqueta: d.nombre, valor: horasAsignadas(A.carga, d._id) })).filter((x) => x.valor > 0).sort((a, b) => b.valor - a.valor).slice(0, 15);
    const porTipo = R.porTipo.map((x, i) => ({ etiqueta: x.tipo.nombre, valor: dias(x.minutos), color: serP.find((s) => s.nombre === x.tipo.nombre) ? serP.find((s) => s.nombre === x.tipo.nombre).color : PALETA[i % 8] }));
    const card = (t, sub, cuerpo) => `<div class="card"><h4 style="margin-bottom:2px">${t}</h4><div class="small muted" style="margin-bottom:8px">${sub}</div>${cuerpo}</div>`;
    cont.innerHTML = `<div class="sectionHead"><div><h2 style="margin:0;font-size:20px">Estadísticas ${A.anio}</h2><p>Todo se calcula con los datos del año seleccionado arriba.</p></div></div>
      <div class="kpis">${kpi(R.permisosN, 'Permisos registrados', `${R.docentesConPermiso} docente(s) los usaron`)}${kpi(dias(R.permisosMin), 'Días de permiso (equivalentes)', `1 día = ${formatoHM(J)} h`)}
        ${kpi(R.tardias, 'Llegadas tardías', `${R.minTarde} min en total`)}${kpi(R.inasist, 'Inasistencias', `${R.inasistSin} sin justificar`)}${kpi(A.suplencias.filter((s) => s.fecha.startsWith(String(A.anio))).length, 'Suplencias')}</div>
      <div class="grid g2" style="align-items:start">
        ${card('Permisos por mes', 'En días equivalentes, por tipo de permiso', tiposAct.length ? leyenda(serP) + barras({ etiquetas: MES3, series: serP, unidad: ' d' }) + tablaDatos({ etiquetas: MES3, series: serP, unidad: ' d' }) : '<div class="empty small">Sin permisos registrados.</div>')}
        ${card('Llegadas tardías por mes', 'Cantidad de registros', R.tardias ? barras({ etiquetas: MES3, series: serT }) + tablaDatos({ etiquetas: MES3, series: serT }) : '<div class="empty small">Sin llegadas tardías.</div>')}
        ${card('Quiénes más han llegado tarde', 'Minutos acumulados en el año (los 10 con más)', R.top.length ? barrasH({ items: R.top.map((x) => ({ etiqueta: x.nombre, valor: x.minutos })), color: PALETA[1], unidad: ' min' }) : '<div class="empty small">Sin datos.</div>')}
        ${card('Permisos por tipo', 'Días equivalentes usados en el año', porTipo.length ? barrasH({ items: porTipo, unidad: ' d' }) : '<div class="empty small">Sin datos.</div>')}
        ${card('Horas de clase por docente', 'A la semana, según la carga académica (los 15 con más)', hs.length ? barrasH({ items: hs, color: PALETA[0], unidad: ' h' }) : '<div class="empty small">Todavía no hay carga académica.</div>')}
        ${card('Suplencias por mes', 'Clases cubiertas por otro docente', supMes.some((x) => x) ? barras({ etiquetas: MES3, series: serS }) + tablaDatos({ etiquetas: MES3, series: serS }) : '<div class="empty small">Sin suplencias.</div>')}
      </div>`;
  };
  pintar();
  const off = bus.on('datos', pintar);
  return () => { vivo = false; off(); };
}, { modulo: 'permisos' });
