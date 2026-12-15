// Publicar eventos y fechas límite de entregas en un Google Calendar (lo hace el servidor con la cuenta que instaló el sistema).
import { $, esc, toast, modal, confirmar } from './util.js';

export const puedeGoogleCalendar = (app) => ['Director', 'Contador'].includes((app.perfil().usuario || {}).rol);

export async function dialogoGoogleCalendar(app) {
  if (!navigator.onLine) return toast('Google Calendar requiere conexión con el servidor.', 'err');
  const anio = app.anio(), esDirector = (app.perfil().usuario || {}).rol === 'Director';
  const m = modal({
    titulo: 'Google Calendar', cuerpo: '<div data-c><div class="small muted">Consultando…</div></div>',
    pie: '<button class="btn" data-no>Cerrar</button>',
  });
  $('[data-no]', m.el).onclick = m.cerrar;
  const cuerpo = $('[data-c]', m.el);
  const pintar = async () => {
    let e;
    try { e = await app.api('calendar.estado', { anio }); } catch (err) { cuerpo.innerHTML = `<div class="alert bad">${esc(err.message)}</div>`; return; }
    if (!e.activo) { cuerpo.innerHTML = `<div class="alert warn">La publicación en Google Calendar está desactivada.${esDirector ? ' Actívela en <b>Configuración → Datos y respaldos → Google Calendar</b>.' : ' Pida al Director que la active en Configuración.'}</div>`; return; }
    cuerpo.innerHTML = `<div class="stack"><p style="margin:0">Se publican los <b>eventos</b> y las <b>fechas límite de entregas</b> de ${anio} en el calendario «${esc(e.nombre)}» de la cuenta de Google que instaló el sistema. Puede volver a publicar cuando quiera: crea lo nuevo, actualiza lo que cambió y quita lo eliminado.</p>
      <div class="row"><span class="tag ok">${e.publicados} publicado(s)</span><span class="tag ${e.pendientes ? 'warn' : ''}">${e.pendientes} pendiente(s)</span></div>
      <label class="small row"><input type="checkbox" data-inv> Invitar por correo a los docentes que correspondan a los eventos <b>nuevos</b> (según su turno y correo guardado)</label>
      <div class="row"><button class="btn primary" data-pub>${e.publicados ? 'Actualizar calendario' : 'Publicar en Google Calendar'}</button>${esDirector && e.publicados ? '<button class="btn danger" data-quitar>Quitar lo publicado</button>' : ''}</div>
      <div data-res></div></div>`;
    $('[data-pub]', cuerpo).onclick = async (ev) => {
      ev.target.disabled = true; $('[data-res]', cuerpo).innerHTML = '<div class="small muted">Publicando… puede tardar un momento.</div>';
      try {
        const r = await app.api('calendar.publicar', { anio, invitar: $('[data-inv]', cuerpo).checked });
        await pintar();
        $('[data-res]', cuerpo).innerHTML = `<div class="alert ${r.errores ? 'warn' : 'ok'}">${r.creados} creado(s), ${r.actualizados} actualizado(s), ${r.quitados} quitado(s)${r.errores ? `, ${r.errores} con error` : ''}${r.pendientes ? `. Quedan ${r.pendientes}: pulse de nuevo para continuar` : ''}.</div>`;
      } catch (err) { ev.target.disabled = false; $('[data-res]', cuerpo).innerHTML = `<div class="alert bad">${esc(err.message)}</div>`; }
    };
    const q = $('[data-quitar]', cuerpo);
    if (q) q.onclick = async () => {
      if (!(await confirmar(`Se borrarán de Google Calendar los ${e.publicados} eventos publicados por el sistema. Los datos del sistema no se tocan.`, { si: 'Quitar', peligro: true }))) return;
      try { const r = await app.api('calendar.quitar', { anio }); toast(`${r.quitados} evento(s) quitado(s) de Google Calendar`, 'ok'); pintar(); } catch (err) { toast(err.message, 'err'); }
    };
  };
  pintar();
}
