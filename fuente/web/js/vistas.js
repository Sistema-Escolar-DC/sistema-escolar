// Pantallas base de la fase 1: inicio, cuenta, usuarios, bitácora, respaldo y configuración.
import { defView, defMenu } from './registro.js';
import { $, $$, esc, toast, modal, confirmar, descargar, icono, bus } from './util.js';
import { ROLES } from './compartido/comun.js';
import { CONFIG_CLAVES } from './compartido/esquema.js';
import { ErrorApi } from './api.js';
import { Plantilla } from './plantilla.js';

const mensajeDe = (e) => (e && e.message) || 'Ocurrió un error.';
const fechaHora = (ms) => (ms ? new Date(ms).toLocaleString('es-SV', { dateStyle: 'short', timeStyle: 'short' }) : 'nunca');

defMenu('Principal', [{ ruta: 'inicio', titulo: 'Inicio', icono: 'inicio' }]);
defMenu('Administración', [
  { ruta: 'usuarios', titulo: 'Usuarios y roles', icono: 'usuarios', roles: ['Director'] },
  { ruta: 'bitacora', titulo: 'Bitácora', icono: 'bitacora', roles: ['Director', 'Contador'] },
  { ruta: 'respaldo', titulo: 'Respaldo', icono: 'respaldo', roles: ['Director'] },
  { ruta: 'configuracion', titulo: 'Configuración', icono: 'ajustes', roles: ['Director'] },
]);
defMenu('Cuenta', [{ ruta: 'cuenta', titulo: 'Mi cuenta y sincronización', icono: 'cuenta' }]);

// ---------------------------------------------------------------- inicio
defView('inicio', 'Inicio', (cont, app) => {
  const p = app.perfil();
  const h = new Date().getHours();
  const saludo = h < 12 ? 'Buenos días' : h < 19 ? 'Buenas tardes' : 'Buenas noches';
  let vivo = true;
  const pintar = async () => {
    const [prov, rub, per, cola, rech] = await Promise.all([
      app.puede('proveedores', 'leer') ? app.datos.lista('proveedores') : [],
      app.puede('rubros', 'leer') ? app.datos.lista('rubros') : [],
      app.puede('periodos', 'leer') ? app.datos.lista('periodos') : [],
      app.alm.cola(), app.alm.rechazados(),
    ]);
    if (!vivo) return;
    const kpi = (v, l, s = '') => `<div class="card kpi"><div class="v">${v}</div><div class="l">${esc(l)}</div><div class="s">${esc(s)}</div></div>`;
    cont.innerHTML = `
      <div class="sectionHead"><div><h2 style="margin:0;font-size:20px">${saludo}, ${esc(p.usuario.nombre.split(' ')[0])}</h2>
        <p>${esc(p.config.escuela_nombre)} · ${esc(p.usuario.rol)}${p.usuario.cargo ? ' · ' + esc(p.usuario.cargo) : ''} · Año fiscal ${app.anio()}</p></div></div>
      <div class="kpis">
        ${kpi(cola.length, 'Cambios por sincronizar', cola.length ? 'Se enviarán al volver la conexión' : 'Todo al día')}
        ${app.puede('proveedores', 'leer') ? kpi(prov.filter((x) => x.estado === 'Activo').length, 'Proveedores activos') : ''}
        ${app.puede('rubros', 'leer') ? kpi(rub.filter((x) => x.estado === 'Activo').length, 'Rubros activos') : ''}
        ${app.puede('periodos', 'leer') ? kpi(per.filter((x) => x.estado === 'Abierto').length, 'Períodos abiertos', `Año ${app.anio()}`) : ''}
      </div>
      ${rech.length ? `<div class="alert warn" style="margin-bottom:14px"><b>${rech.length} cambio(s) no se guardaron en el servidor.</b> Revíselos en <a href="#/cuenta">Mi cuenta y sincronización</a>.</div>` : ''}
      <div class="card"><h3>Fase 1 · Cimientos</h3>
        <p class="muted" style="margin:0 0 8px">El sistema ya cuenta con acceso por usuario y rol, bitácora de cambios, trabajo sin conexión, sincronización segura y respaldos. Los módulos de negocio se agregan por fases:</p>
        <ol class="steps"><li>Ingresos y caja (recibos, arqueo, caja chica, depósitos)</li><li>Egresos y banco (compras, cheques, conciliación)</li><li>Contabilidad y presupuesto (partida doble, balance)</li><li>Inventario de bienes y bodega</li><li>Personal, documentos, avisos y manuales</li></ol></div>`;
  };
  pintar();
  const off = [bus.on('datos', pintar), bus.on('estado', pintar)];
  return () => { vivo = false; off.forEach((f) => f()); };
});

// ---------------------------------------------------------------- mi cuenta
defView('cuenta', 'Mi cuenta y sincronización', (cont, app) => {
  const p = app.perfil();
  let vivo = true;
  const pintar = async () => {
    const [cola, rech] = await Promise.all([app.alm.cola(), app.alm.rechazados()]);
    if (!vivo || cont.querySelector('#pwForm :focus')) return;
    const e = app.sync.estado;
    const fase = { ok: 'Sincronizado', sync: 'Sincronizando…', offline: 'Sin conexión', error: 'Error', sesion: 'Sesión vencida', inactivo: '—' }[e.fase];
    cont.innerHTML = `
      <div class="grid g2">
        <div class="card stack"><h3>Mi cuenta</h3>
          <div><div class="b">${esc(p.usuario.nombre)}</div><div class="muted small">Usuario: ${esc(p.usuario.usuario)} · Rol: ${esc(p.usuario.rol)}</div></div>
          <form id="pwForm" class="stack" autocomplete="off"><h4 style="margin:6px 0 0">Cambiar contraseña</h4>
            <label class="f">Contraseña actual<input class="i" type="password" name="actual" autocomplete="current-password"></label>
            <label class="f">Nueva contraseña (mínimo 8 caracteres)<input class="i" type="password" name="nueva" autocomplete="new-password"></label>
            <label class="f">Repetir nueva contraseña<input class="i" type="password" name="nueva2" autocomplete="new-password"></label>
            <div class="alert bad hidden" data-msg></div><div><button class="btn primary" type="submit">Cambiar contraseña</button></div></form></div>
        <div class="card stack"><h3>Sincronización</h3>
          <div class="row"><span class="tag ${e.fase === 'ok' ? 'ok' : e.fase === 'sync' ? 'b2' : e.fase === 'offline' ? 'off' : 'bad'}">${fase}</span>
            <span class="small muted">Última vez: ${fechaHora(e.ultimo)}</span></div>
          ${e.mensaje ? `<div class="small" style="color:var(--bad)">${esc(e.mensaje)}</div>` : ''}
          <div>Cambios pendientes de envío: <b>${cola.length}</b></div>
          <div class="row"><button class="btn" data-sync>${icono('subir')} Sincronizar ahora</button><button class="btn" data-ping>Probar conexión</button></div>
          <div class="small muted pre" data-info>Servidor: ${esc(app.url() || '—')}\nVersión del servidor: ${esc(p.servidor || '—')}</div></div></div>
      ${rech.length ? `<div class="card" style="margin-top:14px"><div class="row between"><h3 style="margin:0">Cambios que el servidor no aceptó</h3><button class="btn sm" data-limpiar>Descartar lista</button></div>
        <div class="tw" style="margin-top:10px"><table class="t"><thead><tr><th>Cuándo</th><th>Módulo</th><th>Motivo</th></tr></thead><tbody>${rech.map((r) =>
          `<tr><td class="nowrap">${fechaHora(r.cuando)}</td><td>${esc(r.mod)}</td><td>${esc(r.mensaje)}</td></tr>`).join('')}</tbody></table></div></div>` : ''}`;
    $('[data-sync]', cont).onclick = () => app.sync.ejecutar();
    $('[data-ping]', cont).onclick = async () => {
      try { const r = await app.api('ping'); $('[data-info]', cont).textContent += `\nConexión correcta · API ${r.api} · servidor ${r.servidor}`; }
      catch (err) { $('[data-info]', cont).textContent += '\nSin conexión: ' + mensajeDe(err); }
    };
    const lim = $('[data-limpiar]', cont); if (lim) lim.onclick = async () => { await app.alm.limpiarRechazos(); pintar(); };
    $('#pwForm', cont).onsubmit = async (ev) => {
      ev.preventDefault();
      const f = ev.target, msg = $('[data-msg]', f);
      msg.classList.add('hidden');
      if (f.nueva.value !== f.nueva2.value) { msg.textContent = 'Las contraseñas nuevas no coinciden.'; msg.classList.remove('hidden'); return; }
      try { await app.cambiarClave(f.actual.value, f.nueva.value); toast('Contraseña cambiada', 'ok'); f.reset(); }
      catch (err) { msg.textContent = mensajeDe(err); msg.classList.remove('hidden'); }
    };
  };
  pintar();
  const off = bus.on('estado', pintar);
  return () => { vivo = false; off(); };
});

// ---------------------------------------------------------------- usuarios
defView('usuarios', 'Usuarios y roles', async (cont, app) => {
  const cargar = async () => {
    let usuarios;
    try { usuarios = (await app.api('usuarios.listar')).usuarios; } catch (e) { cont.innerHTML = `<div class="alert bad">${esc(mensajeDe(e))}</div>`; return; }
    cont.innerHTML = `<div class="sectionHead"><div><h2 style="margin:0;font-size:18px">Usuarios y roles</h2><p>Cada persona entra con su propio usuario. Todo cambio queda en la bitácora con su nombre.</p></div>
      <button class="btn primary" data-nuevo>${icono('mas')} Nuevo usuario</button></div>
      <div class="tw"><table class="t"><thead><tr><th>Usuario</th><th>Nombre</th><th>Cargo</th><th>Rol</th><th>Estado</th><th></th></tr></thead><tbody>${usuarios.map((u) =>
        `<tr data-id="${u.id}"><td class="b">${esc(u.usuario)}</td><td>${esc(u.nombre)}</td><td>${esc(u.cargo)}</td><td><span class="tag b2">${esc(u.rol)}</span></td>
        <td><span class="tag ${u.activo ? 'ok' : 'off'}">${u.activo ? 'Activo' : 'Inactivo'}</span></td><td class="acts"><button class="ib" data-edit aria-label="Editar">${icono('editar')}</button></td></tr>`).join('')}</tbody></table></div>
      <div class="card flat" style="margin-top:14px"><h4>Qué puede hacer cada rol</h4><ul class="steps small">
        <li><b>Director</b>: todo, incluidos usuarios, respaldos y configuración.</li><li><b>Contador</b>: catálogos contables, consulta de bitácora y eliminación de proveedores.</li>
        <li><b>Tesorero</b>: crea y edita proveedores; en las próximas fases, caja y depósitos.</li><li><b>Digitador</b>: consulta; en las próximas fases, digita recibos.</li><li><b>Consulta</b>: solo ve información.</li></ul></div>`;
    const abrir = (u) => {
      const m = modal({
        titulo: u ? 'Editar usuario' : 'Nuevo usuario',
        cuerpo: `<div class="fgrid">
          <label class="f">Usuario (para entrar)<input class="i" id="u_usuario" value="${esc(u ? u.usuario : '')}" autocomplete="off" placeholder="ej. maria.lopez"></label>
          <label class="f">Nombre completo<input class="i" id="u_nombre" value="${esc(u ? u.nombre : '')}" autocomplete="off"></label>
          <label class="f">Cargo<input class="i" id="u_cargo" value="${esc(u ? u.cargo : '')}" autocomplete="off"></label>
          <label class="f">Rol<select class="i" id="u_rol">${ROLES.concat(Plantilla.rolesPropios()).map((r) => `<option ${u && u.rol === r ? 'selected' : ''}>${esc(r)}</option>`).join('')}</select></label>
          <label class="f">${u ? 'Nueva contraseña (vacío = no cambiar)' : 'Contraseña inicial (mínimo 8 caracteres)'}<input class="i" id="u_clave" type="password" autocomplete="new-password"></label>
          <label class="f chk" style="align-self:end"><input type="checkbox" id="u_activo" ${!u || u.activo ? 'checked' : ''}> Usuario activo</label></div>
          <div class="alert bad hidden" data-msg style="margin-top:12px"></div>
          <p class="small muted" style="margin-bottom:0">Al cambiar el rol, el estado o la contraseña se cierran las sesiones abiertas de esa persona.</p>`,
        pie: '<button class="btn" data-no>Cancelar</button><button class="btn primary" data-si>Guardar</button>',
      });
      m.el.querySelector('[data-no]').onclick = m.cerrar;
      m.el.querySelector('[data-si]').onclick = async () => {
        const v = (id) => m.el.querySelector('#u_' + id);
        try {
          await app.api('usuarios.guardar', { id: u && u.id, usuario: v('usuario').value, nombre: v('nombre').value, cargo: v('cargo').value, rol: v('rol').value, clave: v('clave').value, activo: v('activo').checked });
          m.cerrar(); toast('Usuario guardado', 'ok'); cargar();
        } catch (e) { const a = m.el.querySelector('[data-msg]'); a.textContent = mensajeDe(e); a.classList.remove('hidden'); }
      };
    };
    $('[data-nuevo]', cont).onclick = () => abrir(null);
    $$('[data-edit]', cont).forEach((b) => { b.onclick = () => abrir(usuarios.find((x) => x.id === b.closest('tr').dataset.id)); });
  };
  await cargar();
}, { roles: ['Director'] });

// ---------------------------------------------------------------- bitácora
defView('bitacora', 'Bitácora', async (cont, app) => {
  let pagina = 0, q = '';
  const cargar = async () => {
    cont.innerHTML = '<div class="empty">Cargando…</div>';
    let r;
    try { r = await app.api('bitacora.listar', { pagina, tam: 100 }); } catch (e) { cont.innerHTML = `<div class="alert bad">${esc(mensajeDe(e))}</div>`; return; }
    const tipo = (a) => (/fallido|denegado|bloqueado|conflicto/.test(a) ? 'bad' : /eliminar/.test(a) ? 'warn' : /login|respaldo/.test(a) ? 'off' : 'b2');
    cont.innerHTML = `<div class="sectionHead"><div><h2 style="margin:0;font-size:18px">Bitácora</h2><p>Registro de quién hizo qué y cuándo. Solo se agrega: no se puede editar ni borrar desde el sistema. ${r.total} eventos en total.</p></div></div>
      <div class="toolbar"><div class="search"><input class="i" type="search" placeholder="Filtrar esta página…" data-q value="${esc(q)}"></div><span class="grow"></span>
        <button class="btn sm" data-pg="1" ${r.hayMas ? '' : 'disabled'}>‹ Más antiguos</button><span class="small muted">Página ${pagina + 1}</span><button class="btn sm" data-pg="-1" ${pagina ? '' : 'disabled'}>Más recientes ›</button></div>
      <div class="tw"><table class="t"><thead><tr><th>Fecha</th><th>Usuario</th><th>Acción</th><th>Módulo</th><th>Detalle</th><th>Equipo</th></tr></thead><tbody></tbody></table></div>`;
    const pintar = () => {
      const t = q.toLowerCase();
      const ev = r.eventos.filter((e) => !t || JSON.stringify(e).toLowerCase().includes(t));
      $('tbody', cont).innerHTML = ev.length ? ev.map((e, i) => `<tr><td class="nowrap">${esc(e.fecha)}</td><td>${esc(e.usuario || '—')}<div class="small muted">${esc(e.rol)}</div></td>
        <td><span class="tag ${tipo(e.accion)}">${esc(e.accion)}</span></td><td>${esc(e.modulo)}</td>
        <td class="small" style="max-width:360px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap" title="${esc(e.detalle)}">${esc(e.detalle)}</td><td class="small muted">${esc(e.dispositivo)}</td></tr>`).join('')
        : '<tr><td colspan="6" class="empty">Sin eventos.</td></tr>';
    };
    pintar();
    $('[data-q]', cont).oninput = (e) => { q = e.target.value; pintar(); };
    $$('[data-pg]', cont).forEach((b) => { b.onclick = () => { pagina += Number(b.dataset.pg); cargar(); }; });
  };
  await cargar();
}, { roles: ['Director', 'Contador'] });

// ---------------------------------------------------------------- respaldo
defView('respaldo', 'Respaldo', async (cont, app) => {
  const cargar = async () => {
    let lista = [];
    try { lista = (await app.api('respaldo.listar')).respaldos; } catch (e) { toast(mensajeDe(e), 'err'); }
    cont.innerHTML = `<div class="sectionHead"><div><h2 style="margin:0;font-size:18px">Respaldo</h2><p>Dos capas: copias en Google Drive y una copia que usted guarda fuera de Google.</p></div></div>
      <div class="grid g2"><div class="card stack"><h3>1. Copias en Google Drive</h3>
        <p class="muted" style="margin:0">Cada noche el sistema copia todos los archivos de Sheets a la carpeta <b>SISTEMA ESCOLAR / Respaldos</b> y conserva las últimas 30.</p>
        <div><button class="btn primary" data-crear>${icono('respaldo')} Crear copia ahora</button></div>
        <div class="small"><b>Copias existentes (${lista.length}):</b><div class="pre" style="max-height:200px;overflow:auto;margin-top:4px">${lista.length ? lista.map(esc).join('\n') : 'Todavía no hay copias.'}</div></div></div>
        <div class="card stack"><h3>2. Copia fuera de Google (archivo)</h3>
        <p class="muted" style="margin:0">Descargue un archivo .json con todos los datos de <b>${app.anio()}</b> y los catálogos, y guárdelo en una memoria USB o en otra cuenta. Se recomienda hacerlo cada mes y al cerrar el año.</p>
        <div><button class="btn primary" data-bajar>${icono('bajar')} Descargar respaldo</button></div>
        <hr style="border:0;border-top:1px solid var(--line);width:100%">
        <p class="muted" style="margin:0"><b>Restaurar:</b> agrega lo que falte a partir de un archivo de respaldo. Nunca reemplaza datos existentes, y todo pasa por las mismas validaciones y la bitácora.</p>
        <div><label class="btn">${icono('subir')} Elegir archivo…<input type="file" accept="application/json,.json" data-subir class="sr-only"></label></div></div></div>`;
    $('[data-crear]', cont).onclick = async (ev) => {
      ev.target.disabled = true;
      try { const r = await app.api('respaldo.crear'); toast('Copia creada: ' + r.nombre, 'ok'); cargar(); } catch (e) { toast(mensajeDe(e), 'err'); ev.target.disabled = false; }
    };
    $('[data-bajar]', cont).onclick = async () => {
      const cola = (await app.alm.cola()).length;
      if (cola && !(await confirmar(`Hay ${cola} cambio(s) sin sincronizar que NO estarán en el archivo. ¿Descargar de todos modos?`, { si: 'Descargar' }))) return;
      const r = await app.datos.exportar(app.perfil());
      descargar(`respaldo-escuela-${r.anio}-${new Date().toISOString().slice(0, 10)}.json`, JSON.stringify(r, null, 1));
      toast(`Respaldo descargado (${r.total} registros)`, 'ok');
    };
    $('[data-subir]', cont).onchange = async (ev) => {
      const f = ev.target.files[0]; if (!f) return;
      try {
        const r = await app.datos.importar(JSON.parse(await f.text()), app.perfil());
        toast(`Restauración: ${r.agregadas} agregados, ${r.existentes} ya existían, ${r.invalidas} inválidos${r.sinPermiso ? ', ' + r.sinPermiso + ' sin permiso' : ''}`, r.agregadas ? 'ok' : '', 8000);
        app.sync.pedir(0);
      } catch (e) { toast(mensajeDe(e), 'err', 8000); }
      ev.target.value = '';
    };
  };
  await cargar();
}, { roles: ['Director'] });

// ---------------------------------------------------------------- configuración
defView('configuracion', 'Configuración', async (cont, app) => {
  const p = app.perfil();
  const pintar = () => {
    const p2 = app.perfil();
    cont.innerHTML = `<div class="grid g2"><div class="card stack"><h3>Datos de la escuela</h3><p class="muted small" style="margin:0">Aparecen en el membrete de los reportes y formatos.</p>
      <form id="cfgForm" class="stack">${CONFIG_CLAVES.map((c) => `<label class="f">${esc(c.et)}<input class="i" name="${c.k}" value="${esc(p2.config[c.k] || '')}" maxlength="200"></label>`).join('')}
      <div><button class="btn primary" type="submit">Guardar</button></div></form></div>
      <div class="card stack"><h3>Años fiscales</h3><p class="muted small" style="margin:0">Cada año tiene su propio archivo de Sheets para lo transaccional (recibos, egresos, asientos). Los catálogos son compartidos.</p>
      <div class="row">${p2.anios.map((a) => `<span class="tag ${a === app.anio() ? 'b2' : ''}">${a}</span>`).join('')}</div>
      <form id="anioForm" class="row"><input class="i" name="anio" type="number" min="2020" max="${new Date().getFullYear() + 1}" value="${Math.max(...p2.anios) + 1}" style="width:110px"><button class="btn" type="submit">Crear año</button></form></div></div>`;
    $('#cfgForm', cont).onsubmit = async (ev) => {
      ev.preventDefault();
      const config = Object.fromEntries(new FormData(ev.target));
      try { const r = await app.api('config.guardar', { config }); await app.actualizarPerfil({ config: r.config }); toast('Configuración guardada', 'ok'); } catch (e) { toast(mensajeDe(e), 'err'); }
    };
    $('#anioForm', cont).onsubmit = async (ev) => {
      ev.preventDefault();
      const anio = Number(ev.target.anio.value);
      if (!(await confirmar(`¿Crear el año fiscal ${anio}? Se crea un archivo nuevo en Google Drive.`, { si: 'Crear año' }))) return;
      try { const r = await app.api('anios.crear', { anio }); await app.actualizarPerfil({ anios: r.anios }); toast('Año creado', 'ok'); pintar(); } catch (e) { toast(mensajeDe(e), 'err'); }
    };
  };
  pintar();
}, { roles: ['Director'] });
