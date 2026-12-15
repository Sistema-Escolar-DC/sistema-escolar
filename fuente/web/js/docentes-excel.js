// Pantallas de la plantilla de Excel y de la importación de docentes.
import { $, $$, esc, toast, modal, confirmar, descargar, icono, hoyISO } from './util.js';
import { crearXlsx, leerArchivoTabla } from './xlsx.js';
import { filasPlantilla, libroPlantilla, leerPlantilla, cruzar } from './docentes-importar.js';

const MIME_XLSX = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';

export function dialogoPlantilla(app, D) {
  const m = modal({
    titulo: 'Plantilla de docentes en Excel',
    cuerpo: `<div class="stack"><p style="margin:0">Excel con el formato exacto que lee el sistema: listas desplegables, NIP, DUI y teléfonos como texto (no se pierden los ceros), fechas validadas, hoja de horarios y una hoja de instrucciones.</p>
      <div class="grid g2"><button class="btn" data-vacia style="padding:16px;flex-direction:column;align-items:flex-start;white-space:normal;text-align:left"><b>Plantilla vacía</b><span class="small muted">Para dar de alta docentes nuevos.</span></button>
      <button class="btn primary" data-actual style="padding:16px;flex-direction:column;align-items:flex-start;white-space:normal;text-align:left"><b>Con los docentes actuales</b><span class="small" style="opacity:.85">Para corregir datos en bloque y volver a subirla.</span></button></div>
      <p class="small muted" style="margin:0">Para subirla: <b>Docentes → Importar Excel</b>. Antes de guardar nada verá un resumen de lo que se va a crear o cambiar.</p></div>`,
  });
  const bajar = (conDatos) => {
    const { filas, horarios } = conDatos ? filasPlantilla(D) : { filas: [], horarios: [] };
    const anio = new Date().getFullYear();
    const nombre = `Plantilla_Docentes_${conDatos ? 'actualizar_' : ''}${anio}.xlsx`;
    descargar(nombre, crearXlsx(libroPlantilla({ escuela: app.perfil().config.escuela_nombre, filas, horarios, anio })), MIME_XLSX);
    toast('Plantilla descargada: ' + nombre, 'ok'); m.cerrar();
  };
  $('[data-vacia]', m.el).onclick = () => bajar(false);
  $('[data-actual]', m.el).onclick = () => bajar(true);
}

export function dialogoImportar(app, D) {
  const puedeDui = app.puede('expedientes', 'escribir');
  const m = modal({
    titulo: 'Importar docentes desde Excel', ancho: 'wide',
    cuerpo: `<div data-paso><label class="drop" style="display:block"><input type="file" accept=".xlsx,.csv" data-arch style="display:none"><div style="font-size:15px;font-weight:600">Elija el archivo de la plantilla (.xlsx)</div><div class="small muted">También se acepta .csv. No se guarda nada hasta que usted confirme.</div></label>
      <p class="small muted" style="margin-bottom:0">¿Aún no tiene la plantilla? Descárguela en <b>Plantilla Excel</b>.</p></div>`,
    pie: '<button class="btn" data-no>Cerrar</button><button class="btn primary hidden" data-si>Importar</button>',
  });
  const el = m.el, paso = $('[data-paso]', el), btnSi = $('[data-si]', el);
  $('[data-no]', el).onclick = m.cerrar;
  let items = [], ocupado = false;

  const previsualizar = async (archivo) => {
    paso.innerHTML = '<div class="small muted">Leyendo el archivo…</div>';
    let lectura;
    try {
      const { hojas } = await leerArchivoTabla(archivo);
      lectura = leerPlantilla(hojas, D.cfg);
    } catch (e) { paso.innerHTML = `<div class="alert bad">${esc(e.message)}</div>`; return; }
    const cr = cruzar({ ...lectura, sistema: { docentes: D.docentes, plazas: D.plazas, expedientes: D.expedientes }, cfg: D.cfg, puedeDui });
    items = cr.items;
    const problemas = [...lectura.problemas, ...cr.problemas];
    const errores = problemas.filter((x) => x.nivel === 'error'), avisos = problemas.filter((x) => x.nivel === 'aviso');
    if (!items.length) { paso.innerHTML = `<div class="alert warn">No encontré docentes para importar.</div>${errores.map((x) => `<div class="prob error">${esc(x.texto)}</div>`).join('')}`; return; }
    paso.innerHTML = `<div class="row" style="margin-bottom:10px"><span class="tag nuevo">${cr.resumen.nuevos} nuevo(s)</span><span class="tag cambia">${cr.resumen.cambios} con cambios</span><span class="tag">${cr.resumen.iguales} sin cambios</span>
        ${errores.length ? `<span class="tag bad">${errores.length} fila(s) omitida(s)</span>` : ''}${avisos.length ? `<span class="tag warn">${avisos.length} aviso(s)</span>` : ''}</div>
      ${cr.resumen.cambios ? '<label class="row small" style="margin-bottom:8px"><input type="checkbox" data-act checked> Actualizar también a los docentes que ya existen</label>' : ''}
      <div class="tw" style="max-height:320px"><table class="t"><thead><tr><th>Fila</th><th>Docente</th><th>NIP</th><th>Turno</th><th>Qué pasa</th></tr></thead><tbody>
      ${items.map((i) => `<tr><td class="muted">${i.fila}</td><td class="b">${esc(i.nombre)}</td><td>${esc(i.nip)}</td><td class="small">${i.turnos.map((t) => t[0] === 'M' ? 'Mat.' : 'Vesp.').join(' + ')}</td>
        <td class="small">${i.accion === 'nuevo' ? '<span class="tag nuevo">Nuevo</span>' : i.accion === 'igual' ? '<span class="muted">Sin cambios</span>' : `<span class="tag cambia">Actualiza</span> ${esc(i.cambios.join(', '))}`}</td></tr>`).join('')}</tbody></table></div>
      ${problemas.length ? `<details style="margin-top:10px" ${errores.length ? 'open' : ''}><summary class="small b">Observaciones (${problemas.length})</summary><div style="max-height:160px;overflow:auto">${problemas.map((x) => `<div class="prob ${x.nivel}">${x.fila ? 'Fila ' + x.fila + ': ' : ''}${esc(x.texto)}</div>`).join('')}</div></details>` : ''}
      <div class="small muted" style="margin-top:10px">Importar no elimina docentes ni quita turnos. Cada cambio queda en la bitácora y el servidor vuelve a validarlo.</div><div data-prog style="margin-top:10px"></div>`;
    const quedan = () => items.filter((i) => i.accion === 'nuevo' || (i.accion === 'actualizar' && (!$('[data-act]', el) || $('[data-act]', el).checked))).length;
    const rotular = () => { const n = quedan(); btnSi.textContent = n ? `Importar ${n} docente(s)` : 'Nada que importar'; btnSi.disabled = !n; };
    const act = $('[data-act]', el); if (act) act.onchange = rotular;
    btnSi.classList.remove('hidden'); rotular();
  };

  $('[data-arch]', el).onchange = (e) => { if (e.target.files[0]) previsualizar(e.target.files[0]); };
  btnSi.onclick = async () => {
    if (ocupado) return; ocupado = true; btnSi.disabled = true;
    const act = $('[data-act]', el), actualizar = !act || act.checked;
    const lista = items.filter((i) => i.accion === 'nuevo' || (i.accion === 'actualizar' && actualizar));
    const prog = $('[data-prog]', el);
    const fallos = [];
    let hechos = 0;
    for (const it of lista) {
      prog.innerHTML = `<div class="small">Guardando ${hechos + 1} de ${lista.length}: <b>${esc(it.nombre)}</b></div><div class="progreso"><i style="width:${Math.round((hechos / lista.length) * 100)}%"></i></div>`;
      try {
        let id = it.docenteId;
        if (Object.keys(it.datos).length) { const r = await app.datos.guardar('docentes', id, it.datos); id = r.id || id; }
        for (const t of Object.keys(it.plazas)) { const pz = it.plazas[t]; await app.datos.guardar('plazas', pz.id, pz.id ? pz.datos : { docente: id, turno: t, ...pz.datos }); }
        if (it.expediente) await app.datos.guardar('expedientes', it.expediente.id, it.expediente.id ? { dui: it.expediente.dui } : { docente: id, dui: it.expediente.dui });
      } catch (e) { fallos.push(`${it.nombre}: ${e.message}`); }
      hechos++;
    }
    app.sync.pedir();
    prog.innerHTML = `<div class="alert ${fallos.length ? 'warn' : 'ok'}">${lista.length - fallos.length} docente(s) importado(s)${fallos.length ? ` y ${fallos.length} con error: ` + esc(fallos.slice(0, 3).join(' · ')) : ''}. Se están enviando al servidor.</div>`;
    btnSi.classList.add('hidden'); $('[data-no]', el).textContent = 'Listo';
    toast(`Importación terminada: ${lista.length - fallos.length} docente(s)`, fallos.length ? '' : 'ok');
    ocupado = false;
  };
}
