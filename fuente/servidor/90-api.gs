// ---------- Entrada web ----------
// POST con cuerpo de texto JSON (sin preflight CORS). El token viaja en el cuerpo, nunca en la URL.

var ACCIONES_ = {
  ping: { publica: true, fn: function (ctx) { return accionPing_(ctx); } },
  setup: { publica: true, fn: function (ctx, p) { return accionSetup_(ctx, p); } },
  login: { publica: true, fn: function (ctx, p) { return accionLogin_(ctx, p); } },
  'clave.recuperar': { publica: true, fn: function (ctx, p) { return accionClaveRecuperar_(ctx, p); } },
  'clave.restablecer': { publica: true, fn: function (ctx, p) { return accionClaveRestablecer_(ctx, p); } },
  sesion: { fn: function (ctx) { return accionSesion_(ctx); } },
  sync: { fn: function (ctx, p) { return accionSync_(ctx, p); } },
  'cuenta.cambiarClave': { fn: function (ctx, p) { return accionCambiarClave_(ctx, p); } },
  'usuarios.listar': { roles: ['Director'], fn: function (ctx) { return accionUsuariosListar_(ctx); } },
  'usuarios.restablecerClave': { roles: ['Director'], fn: function (ctx, p) { return accionUsuariosRestablecerClave_(ctx, p); } },
  'usuarios.guardar': { roles: ['Director'], fn: function (ctx, p) { return accionUsuariosGuardar_(ctx, p); } },
  'config.guardar': { roles: ['Director'], fn: function (ctx, p) { return accionConfigGuardar_(ctx, p); } },
  'config.historial': { roles: ['Director'], fn: function (ctx, p) { return accionConfigHistorial_(ctx, p); } },
  'anios.crear': { roles: ['Director'], fn: function (ctx, p) { return accionAniosCrear_(ctx, p); } },
  'bitacora.listar': { roles: ['Director', 'Contador'], fn: function (ctx, p) { return accionBitacoraListar_(ctx, p); } },
  'respaldo.listar': { roles: ['Director'], fn: function (ctx) { return accionRespaldoListar_(ctx); } },
  'respaldo.crear': { roles: ['Director'], fn: function (ctx) { return accionRespaldoCrear_(ctx); } },
  'correo.cuota': { roles: ['Director', 'Contador'], fn: function (ctx) { return accionCorreoCuota_(ctx); } },
  'archivos.subir': { roles: ['Director', 'Contador'], fn: function (ctx, p) { return accionArchivosSubir_(ctx, p); } },
  'archivos.obtener': { roles: ['Director', 'Contador'], fn: function (ctx, p) { return accionArchivosObtener_(ctx, p); } },
  'archivos.eliminar': { roles: ['Director', 'Contador'], fn: function (ctx, p) { return accionArchivosEliminar_(ctx, p); } },
  'calendar.estado': { roles: ['Director', 'Contador'], fn: function (ctx, p) { return accionCalendarEstado_(ctx, p); } },
  'calendar.publicar': { roles: ['Director', 'Contador'], fn: function (ctx, p) { return accionCalendarPublicar_(ctx, p); } },
  'calendar.quitar': { roles: ['Director'], fn: function (ctx, p) { return accionCalendarQuitar_(ctx, p); } },
  'expedientes.enviar': { roles: ['Director', 'Contador'], fn: function (ctx, p) { return accionExpedientesEnviar_(ctx, p); } },
};

function accionPing_(ctx) {
  var instalado = !!prop_('ID_GLOBAL');
  var configurado = false;
  if (instalado) configurado = !prop_('CODIGO_INSTALACION');
  return { sistema: 'sistema-escolar', api: API_VERSION, servidor: SERVIDOR_VERSION, instalado: instalado, configurado: configurado };
}

function json_(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);
}

function ejecutar_(texto) {
  PROPS_ = null;
  cargarPlantilla_();
  var ctx = nuevoCtx_();
  var salida;
  try {
    if (texto && texto.length > 12000000) throw Err_('DATOS', 'La solicitud es demasiado grande.');
    var p = JSON.parse(texto || '{}');
    var def = ACCIONES_[p.accion];
    if (!def) throw Err_('DATOS', 'Acción desconocida.');
    if (texto && texto.length > 1500000 && p.accion !== 'archivos.subir') throw Err_('DATOS', 'La solicitud es demasiado grande.');
    ctx.disp = String(p.disp || '').slice(0, 80);
    if (!def.publica) {
      ctx.usuario = usuarioDeToken_(ctx, p.token);
      ctx.rol = ctx.usuario.rol;
      if (def.roles && def.roles.indexOf(ctx.rol) < 0) {
        bit_(ctx, 'permiso_denegado', '', '', { accion: p.accion });
        throw Err_('PERMISO', 'Su rol (' + ctx.rol + ') no tiene permiso para esta acción.');
      }
    }
    salida = def.fn(ctx, p);
    salida.ok = true;
  } catch (e) {
    if (!e.codigoSE) { console.error(e && e.stack || e); e = Err_('ERROR', 'Error interno del servidor.'); }
    salida = { ok: false, codigo: e.codigoSE, mensaje: e.message };
  }
  try { volcarBitacora_(ctx); } catch (e2) { console.error('bitácora: ' + (e2 && e2.stack || e2)); }
  return salida;
}

function doPost(e) {
  return json_(ejecutar_(e && e.postData ? e.postData.contents : ''));
}

function doGet() {
  PROPS_ = null;
  cargarPlantilla_();
  var s;
  try { s = accionPing_(nuevoCtx_()); s.ok = true; } catch (e) { s = { ok: false, mensaje: 'Error interno del servidor.' }; }
  return json_(s);
}
