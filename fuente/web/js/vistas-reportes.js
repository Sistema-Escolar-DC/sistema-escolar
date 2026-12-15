// Reportes: se elige el informe, se ajustan los datos, se ve en pantalla y se imprime o descarga en PDF o Excel.
import { defView } from './registro.js';
import { $, esc, toast, descargar, bus, icono, hoyISO } from './util.js';
import { MESES_NOMBRE, TURNOS } from './compartido/reglas-personal.js';
import { cargarAcademico } from './academico-datos.js';
import { INFORMES, construirInforme, nombreArchivo } from './informes.js';
import { htmlInforme, pdfInforme, xlsxInforme } from './exportar.js';
import { Sesion } from './sesion.js';

defView('reportes', 'Reportes', (cont, app) => {
  let D = null, vivo = true, clave = 'gestion';
  const P = { desde: '', hasta: '', docente: '', mes: '', turno: Sesion.turno(), fecha: '' };
  const visibles = () => INFORMES.filter((i) => (i.datos === 'expedientes' ? app.puede('expedientes', 'leer') : app.puede(i.datos === 'carga' ? 'carga' : i.datos, 'leer')));

  const modelo = () => { try { return construirInforme(clave, { ...P }, D, app.perfil().config); } catch (e) { toast(e.message, 'err'); return null; } };

  const campos = (inf) => inf.params.map((k) => {
    if (k === 'rango') return `<label class="f">Desde<input class="i" type="date" data-p="desde" value="${esc(P.desde)}"></label><label class="f">Hasta<input class="i" type="date" data-p="hasta" value="${esc(P.hasta)}"></label>`;
    if (k === 'docente') return `<label class="f">Docente<select class="i" data-p="docente"><option value="">Todos</option>${D.docentes.map((d) => `<option value="${d._id}" ${d._id === P.docente ? 'selected' : ''}>${esc(d.nombre)}</option>`).join('')}</select></label>`;
    if (k === 'mes') return `<label class="f">Mes<input class="i" type="month" data-p="mes" value="${esc(P.mes)}"></label>`;
    if (k === 'fecha') return `<label class="f">Fecha<input class="i" type="date" data-p="fecha" value="${esc(P.fecha)}"></label>`;
    if (k === 'turno') return `<label class="f">Turno<select class="i" data-p="turno"><option value="">${inf.clave === 'control' ? '' : 'Ambos'}</option>${TURNOS.map((t) => `<option ${t === P.turno ? 'selected' : ''}>${t}</option>`).join('')}</select></label>`;
    return '';
  }).join('');

  const pintar = () => {
    if (!D) return;
    const lista = visibles();
    if (!lista.some((i) => i.clave === clave)) clave = (lista[0] || {}).clave;
    const inf = INFORMES.find((i) => i.clave === clave);
    if (!inf) { cont.innerHTML = '<div class="card"><div class="empty">Su rol no tiene reportes disponibles.</div></div>'; return; }
    if (!P.mes) P.mes = (hoyISO().startsWith(String(D.anio)) ? hoyISO() : D.anio + '-01-01').slice(0, 7);
    if (!P.fecha) P.fecha = hoyISO().startsWith(String(D.anio)) ? hoyISO() : D.anio + '-02-01';
    if (inf.clave === 'control' && !P.turno) P.turno = 'Matutino';
    const m = modelo();
    cont.innerHTML = `<div class="entry"><div class="card noprint"><h4>Informes</h4><div class="dlist">${lista.map((i) => `<div class="d ${i.clave === clave ? 'on' : ''}" data-clave="${i.clave}"><div><div class="n">${esc(i.titulo)}</div><div class="s">${esc(i.ayuda)}</div></div></div>`).join('')}</div></div>
      <div><div class="card noprint" style="margin-bottom:14px"><div class="row" style="align-items:flex-end">${campos(inf)}<span class="grow"></span>
        <button class="btn" data-imprimir ${m ? '' : 'disabled'}>${icono('imprimir')} Imprimir</button><button class="btn" data-pdf ${m ? '' : 'disabled'}>PDF</button><button class="btn" data-xlsx ${m ? '' : 'disabled'}>Excel</button></div></div>
      <div class="card informe-vista">${m ? htmlInforme(m) : ''}</div></div></div>`;
  };

  cont.addEventListener('click', (e) => {
    const t = e.target.closest('[data-clave],[data-imprimir],[data-pdf],[data-xlsx]'); if (!t || !D) return;
    if (t.dataset.clave) { clave = t.dataset.clave; pintar(); return; }
    const m = modelo(); if (!m) return;
    if (t.hasAttribute('data-imprimir')) window.print();
    else if (t.hasAttribute('data-pdf')) descargar(nombreArchivo(m, 'pdf'), pdfInforme(m), 'application/pdf');
    else if (t.hasAttribute('data-xlsx')) descargar(nombreArchivo(m, 'xlsx'), xlsxInforme(m), 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
  });
  cont.addEventListener('change', (e) => { if (e.target.dataset.p) { P[e.target.dataset.p] = e.target.value; pintar(); } });
  const cargar = async () => { D = await cargarAcademico(app); if (vivo) pintar(); };
  cargar();
  const off = bus.on('datos', cargar);
  return () => { vivo = false; off(); };
}, { modulo: 'permisos' });
