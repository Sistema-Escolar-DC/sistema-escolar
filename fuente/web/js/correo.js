// Enviar expedientes (permisos, saldos y asistencia del año) a cada docente por correo, con su PDF adjunto.
import { $, $$, esc, toast, modal, descargar } from './util.js';
import { plazasDe } from './compartido/reglas-personal.js';
import { informeExpedienteDocente, nombreArchivo } from './informes.js';
import { pdfInforme, crearZip } from './exportar.js';
import { validarCorreo } from './contacto.js';

const ASUNTO = 'Su expediente de permisos y asistencia {año}';
const MENSAJE = `Estimado(a) {nombre}:

Le compartimos su expediente de permisos, llegadas tardías y saldos del año {año}, con corte a hoy. Se adjunta en PDF.

Si encuentra algún dato que no coincida con sus registros, responda a este correo para revisarlo.

Atentamente,
{remitente}
{escuela}`;

export const llenar = (txt, v) => String(txt).replace(/\{(nombre|año|escuela|remitente)\}/g, (_, k) => v[k] || '');

// Convierte bytes en base64 por trozos (evita desbordar la pila con archivos grandes).
export function aBase64(bytes) {
  let s = '';
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
  return btoa(s);
}

export async function dialogoEnviarExpedientes(app, D) {
  if (!navigator.onLine) return toast('Enviar correos requiere conexión con el servidor.', 'err');
  const cfg = app.perfil().config || {};
  const lista = D.docentes.filter((d) => d.estado !== 'Inactivo' && plazasDe(D.plazas, d._id, true).length)
    .map((d) => ({ d, ok: validarCorreo(d.correo || '').ok && !validarCorreo(d.correo || '').vacio }));
  const con = lista.filter((x) => x.ok).length;
  let cuota = null;
  try { cuota = (await app.api('correo.cuota')).cuota; } catch { /* sin dato de cuota */ }
  const m = modal({
    titulo: 'Enviar expedientes por correo', ancho: 'wide',
    cuerpo: `<div class="stack">
      <div class="alert info small">Cada docente recibe <b>su propio</b> PDF (datos de trabajo, saldos, permisos y llegadas tardías de ${D.anio}) en el correo que tiene guardado. No incluye DUI, dirección ni otros datos personales. El correo sale de la cuenta de Google que instaló el sistema${cuota !== null ? `; hoy quedan <b>${cuota}</b> envíos disponibles` : ''}.</div>
      <label class="f">Asunto<input class="i" data-asu maxlength="150" value="${esc(ASUNTO)}"></label>
      <label class="f">Mensaje<textarea class="i" data-msj rows="8" maxlength="3000">${esc(MENSAJE)}</textarea><span class="small muted">Se reemplaza {nombre}, {año}, {escuela} y {remitente}.</span></label>
      <div class="row between"><b>Docentes (<span data-n>0</span> marcados de ${con} con correo)</b><label class="small row"><input type="checkbox" data-todos checked> Marcar todos</label></div>
      <div class="tw" style="max-height:240px"><table class="t"><tbody>${lista.map(({ d, ok }) => `<tr><td style="width:30px"><input type="checkbox" data-d="${d._id}" ${ok ? 'checked' : 'disabled'} aria-label="Enviar a ${esc(d.nombre)}"></td>
        <td class="b">${esc(d.nombre)}</td><td class="small">${ok ? esc(d.correo) : '<span class="tag warn">Sin correo válido</span>'}</td><td class="small muted" data-est="${d._id}"></td></tr>`).join('')}</tbody></table></div>
      <div data-prog></div></div>`,
    pie: '<button class="btn" data-no>Cerrar</button><button class="btn" data-zip>Descargar PDFs (ZIP)</button><button class="btn primary" data-si>Enviar</button>',
  });
  const el = m.el;
  const marcados = () => $$('[data-d]:checked', el).map((c) => c.dataset.d);
  const contar = () => { $('[data-n]', el).textContent = marcados().length; };
  $$('[data-d]', el).forEach((c) => { c.onchange = contar; });
  $('[data-todos]', el).onchange = (e) => { $$('[data-d]:not(:disabled)', el).forEach((c) => { c.checked = e.target.checked; }); contar(); };
  contar();
  $('[data-no]', el).onclick = m.cerrar;
  const datosCorreo = (d) => ({ nombre: d.nombre, 'año': String(D.anio), escuela: cfg.escuela_nombre || '', remitente: ((app.perfil().usuario || {}).nombre || '') });
  const pdfDe = (d) => { const mod = informeExpedienteDocente(D, d._id, cfg); return { bytes: pdfInforme(mod), nombre: nombreArchivo(mod, 'pdf') }; };

  $('[data-zip]', el).onclick = () => {
    const ids = $$('[data-d]', el).filter((c) => c.checked || !c.disabled).map((c) => c.dataset.d);
    const sel = marcados().length ? marcados() : ids;
    if (!sel.length) return toast('No hay docentes para descargar.', 'err');
    const usados = new Set(), arch = [];
    for (const id of sel) {
      const d = D.docentes.find((x) => x._id === id), p = pdfDe(d);
      let n = p.nombre; for (let k = 2; usados.has(n); k++) n = p.nombre.replace(/\.pdf$/, `-${k}.pdf`);
      usados.add(n); arch.push({ nombre: n, datos: p.bytes });
    }
    descargar(`expedientes-${D.anio}.zip`, crearZip(arch), 'application/zip');
    toast(`ZIP con ${arch.length} PDF(s) descargado`, 'ok');
  };

  let enviando = false;
  $('[data-si]', el).onclick = async () => {
    if (enviando) return;
    const ids = marcados();
    if (!ids.length) return toast('Marque al menos un docente.', 'err');
    const asu = $('[data-asu]', el).value.trim(), msj = $('[data-msj]', el).value;
    if (!asu || !msj.trim()) return toast('Escriba el asunto y el mensaje.', 'err');
    if (cuota !== null && ids.length > cuota) return toast(`Hoy solo puede enviar ${cuota} correo(s); desmarque a ${ids.length - cuota}.`, 'err', 6000);
    enviando = true; $('[data-si]', el).disabled = true;
    const prog = $('[data-prog]', el);
    let bien = 0, mal = 0;
    for (let i = 0; i < ids.length; i++) {
      const d = D.docentes.find((x) => x._id === ids[i]), est = $(`[data-est="${d._id}"]`, el);
      prog.innerHTML = `<div class="small">Enviando ${i + 1} de ${ids.length}…</div><div class="progreso"><i style="width:${Math.round((i / ids.length) * 100)}%"></i></div>`;
      try {
        const v = datosCorreo(d), p = pdfDe(d);
        await app.api('expedientes.enviar', { docente: d._id, asunto: llenar(asu, v), mensaje: llenar(msj, v), archivo: p.nombre, pdf: aBase64(p.bytes) });
        est.innerHTML = '<span class="tag ok">Enviado</span>'; bien++;
      } catch (e) { est.innerHTML = `<span class="tag bad" title="${esc(e.message)}">Falló</span> ${esc(e.message)}`; mal++; if (e.codigo === 'CUOTA') break; }
    }
    prog.innerHTML = `<div class="alert ${mal ? 'warn' : 'ok'}">${bien} enviado(s)${mal ? `, ${mal} con error (vea la lista)` : ''}. Cada envío quedó en la bitácora.</div>`;
    enviando = false; $('[data-si]', el).disabled = false;
  };
}
