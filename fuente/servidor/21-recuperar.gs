// ---------- Recuperación de contraseña por correo ----------
// La persona pide un código de 8 dígitos de un solo uso; llega al correo guardado en su usuario y vence en 15 minutos.
// Solo se guarda el hash del código (con sal propia y la pimienta del script) en la caché del script: si la caché lo
// pierde, el código simplemente deja de servir y se pide otro. Con el código correcto se fija una contraseña nueva,
// se cierran todas las sesiones abiertas y se levanta el bloqueo por intentos fallidos.
// Nunca se revela si el usuario existe: la respuesta de «pedir código» es siempre la misma.

var REC_VIGENCIA_MS = 15 * 60000;   // vida del código
var REC_ESPERA_SEG = 60;            // mínimo entre dos pedidos del mismo usuario
var REC_MAX_PEDIDOS = 3;            // pedidos por usuario y hora
var REC_MAX_DIA = 40;               // pedidos de toda la escuela por día (protege la cuota de correos)
var REC_RESERVA_CUOTA = 20;         // correos diarios que no se tocan para otros usos (expedientes, avisos)
var REC_MENSAJE = 'Si el usuario existe y tiene un correo registrado, le enviamos un código de 8 dígitos. Vence en 15 minutos.';

function digitos_(n) {
  var s = '';
  while (s.length < n) {
    var h = aleatorio_(32);
    for (var i = 0; i + 1 < h.length && s.length < n; i += 2) {
      var b = parseInt(h.substr(i, 2), 16);
      if (b < 250) s += String(b % 10);   // descarta 250-255 para que cada dígito sea equiprobable
    }
  }
  return s;
}

function enmascarar_(c) {
  c = String(c || '');
  var i = c.indexOf('@');
  if (i < 1) return '';
  return c.charAt(0) + '***' + c.slice(i);
}

function recId_(u) { return 'rec:' + u._id; }

// Quien teclea puede escribir el usuario o su correo. Solo se acepta el correo si identifica a una única persona.
function recBuscar_(ctx, texto) {
  var t = String(texto || '').trim().toLowerCase();
  if (t.indexOf('@') < 0) return buscarUsuario_(ctx, t);
  var d = usuariosDe_(ctx), hallados = [];
  for (var i = 0; i < d.filas.length; i++) {
    var f = d.filas[i];
    if (!f._del && String(f.correo || '').trim().toLowerCase() === t) hallados.push(f);
  }
  return hallados.length === 1 ? hallados[0] : null;
}

// Devuelve '' si puede seguir, o el motivo por el que se frena. Se aplica igual a usuarios que existen y que no existen.
function recLimitar_(clave) {
  var cache = CacheService.getScriptCache();
  var hoy = ahoraLocal_().slice(0, 10);
  var kDia = 'recdia:' + hoy, kHora = 'rechora:' + clave, kEspera = 'recesp:' + clave;
  if (cache.get(kEspera)) return 'espera';
  var n = Number(cache.get(kHora)) || 0;
  if (n >= REC_MAX_PEDIDOS) return 'limite_usuario';
  var dia = Number(cache.get(kDia)) || 0;
  if (dia >= REC_MAX_DIA) return 'limite_dia';
  cache.put(kHora, String(n + 1), 3600);
  cache.put(kDia, String(dia + 1), 21600);
  cache.put(kEspera, '1', REC_ESPERA_SEG);
  return '';
}

// Crea el código, guarda su hash y lo envía. Devuelve true si el correo salió.
function recEmitir_(ctx, u, origen) {
  var destino = String(u.correo || '').trim().toLowerCase();
  var quien = origen === 'director' ? null : { usuario: u.usuario };
  if (MailApp.getRemainingDailyQuota() <= REC_RESERVA_CUOTA) {
    bit_(ctx, 'clave_recuperar_sin_cuota', 'usuarios', u._id, { origen: origen }, quien || undefined);
    return false;
  }
  var codigo = digitos_(8), sal = aleatorio_(24);
  var cache = CacheService.getScriptCache(), k = recId_(u);
  cache.put(k, JSON.stringify({ h: hashClave_(codigo, sal), sal: sal, vence: Date.now() + REC_VIGENCIA_MS, intentos: 0 }), REC_VIGENCIA_MS / 1000);
  var esc = leerConfig_(ctx).escuela_nombre || 'Centro Escolar';
  try {
    MailApp.sendEmail({
      to: destino,
      subject: 'Código para restablecer su contraseña',
      body: 'Hola ' + u.nombre + ',\n\nSu código para restablecer la contraseña de ' + esc + ' es:\n\n    ' + codigo +
        '\n\nVence en 15 minutos y sirve una sola vez. Si usted no lo pidió, ignore este mensaje: su contraseña actual no cambia. ' +
        'Nunca comparta este código con nadie.',
      name: String(esc).slice(0, 80),
    });
  } catch (e) {
    cache.remove(k);
    console.error('correo de recuperación: ' + (e && e.message || e));
    bit_(ctx, 'clave_recuperar_error_correo', 'usuarios', u._id, { origen: origen }, quien || undefined);
    return false;
  }
  bit_(ctx, 'clave_recuperar_enviado', 'usuarios', u._id, { para: enmascarar_(destino), origen: origen }, quien || undefined);
  return true;
}

function accionClaveRecuperar_(ctx, p) {
  var texto = String(p.usuario || '').trim().toLowerCase().slice(0, 120);
  if (!texto) throw Err_('DATOS', 'Escriba su usuario o su correo.');
  var resp = { mensaje: REC_MENSAJE, espera: REC_ESPERA_SEG };
  var plan = conBloqueo_(function () {
    var motivo = recLimitar_(texto.slice(0, 60));
    if (motivo) return { motivo: motivo };
    var u = recBuscar_(ctx, texto);
    if (!u) return { motivo: 'desconocido' };
    if (!u.activo) return { motivo: 'inactivo', u: u };
    if (!correoValido_(String(u.correo || '').trim().toLowerCase())) return { motivo: 'sin_correo', u: u };
    return { u: u };
  });
  if (plan.motivo) {
    // Misma respuesta y mismo tiempo que cuando sí se envía, para no delatar si el usuario existe.
    bit_(ctx, 'clave_recuperar_omitido', plan.u ? 'usuarios' : '', plan.u ? plan.u._id : '', { motivo: plan.motivo, usuario: texto.slice(0, 60) }, { usuario: texto.slice(0, 60) });
    Utilities.sleep(1200);
    return resp;
  }
  recEmitir_(ctx, plan.u, 'autoservicio');
  return resp;
}

// Fija la contraseña nueva si el código es el vigente. Todo fallo responde igual.
function accionClaveRestablecer_(ctx, p) {
  var texto = String(p.usuario || '').trim().toLowerCase().slice(0, 120);
  var codigo = String(p.codigo || '').replace(/\D/g, '');
  if (!texto || !codigo || !p.nueva) throw Err_('DATOS', 'Escriba su usuario, el código recibido y la contraseña nueva.');
  var nombreClave = texto.indexOf('@') >= 0 ? (String(texto).split('@')[0]) : texto;
  validarClave_(p.nueva, nombreClave);
  var maxIntentos = Math.max(1, Math.min(ajustes_().intentos, 10));
  var cache = CacheService.getScriptCache();
  var r = conBloqueo_(function () {
    var u = recBuscar_(ctx, texto);
    var raw = u && u.activo ? cache.get(recId_(u)) : null;
    var rec = null;
    if (raw) { try { rec = JSON.parse(raw); } catch (e) { rec = null; } }
    if (!u || !rec) { hashClave_(codigo, 'sal-falsa-para-igualar-tiempos'); return { fallo: u ? 'sin_codigo' : 'desconocido' }; }
    if (Date.now() > rec.vence) { cache.remove(recId_(u)); return { fallo: 'vencido', u: u }; }
    if (!iguales_(hashClave_(codigo, rec.sal), rec.h)) {
      rec.intentos = (Number(rec.intentos) || 0) + 1;
      if (rec.intentos >= maxIntentos) { cache.remove(recId_(u)); return { fallo: 'agotado', u: u }; }
      cache.put(recId_(u), JSON.stringify(rec), Math.max(1, Math.ceil((rec.vence - Date.now()) / 1000)));
      return { fallo: 'incorrecto', u: u };
    }
    var d = usuariosDe_(ctx);
    var f = Object.assign({}, d.filas[d.idx[u._id]]);
    f.sal = aleatorio_(24); f.hash = hashClave_(p.nueva, f.sal);
    f.version_sesion = (Number(f.version_sesion) || 1) + 1; f._upd_srv = ts_(ctx);
    reemplazarFila_(d, f);
    volcar_(ctx);
    cache.remove(recId_(u));                          // un solo uso
    cache.remove('fallos:' + f.usuario);              // levanta el bloqueo por intentos fallidos
    return { ok: true, u: f };
  });
  if (!r.ok) {
    bit_(ctx, 'clave_recuperar_fallido', r.u ? 'usuarios' : '', r.u ? r.u._id : '', { motivo: r.fallo, usuario: texto.slice(0, 60) }, { usuario: texto.slice(0, 60) });
    throw Err_('CODIGO', 'El código no es correcto o ya venció. Pida uno nuevo.');
  }
  bit_(ctx, 'clave_recuperada', 'usuarios', r.u._id, null, r.u);
  try {
    var esc = leerConfig_(ctx).escuela_nombre || 'Centro Escolar';
    MailApp.sendEmail({
      to: String(r.u.correo).trim().toLowerCase(), subject: 'Su contraseña fue cambiada',
      body: 'Hola ' + r.u.nombre + ',\n\nLa contraseña de su usuario en ' + esc + ' acaba de cambiarse con un código de recuperación. ' +
        'Si no fue usted, avise de inmediato al Director.',
      name: String(esc).slice(0, 80),
    });
  } catch (e) { console.error('aviso de cambio de clave: ' + (e && e.message || e)); }
  return { restablecida: true };
}

// El Director envía el código al correo de otra persona y, de paso, le levanta el bloqueo por intentos fallidos.
// (También puede escribirle una contraseña nueva directamente en «Editar usuario».)
function accionUsuariosRestablecerClave_(ctx, p) {
  var d = usuariosDe_(ctx);
  var i = d.idx[String(p.id || '')];
  var u = i === undefined ? null : d.filas[i];
  if (!u || u._del) throw Err_('DATOS', 'El usuario no existe.');
  CacheService.getScriptCache().remove('fallos:' + u.usuario);
  bit_(ctx, 'usuario_desbloquear', 'usuarios', u._id, { usuario: u.usuario });
  if (!correoValido_(String(u.correo || '').trim().toLowerCase())) {
    return { enviado: false, desbloqueado: true, mensaje: 'Se levantó el bloqueo, pero ' + u.nombre + ' no tiene correo registrado. Agréguelo en «Editar» o escríbale una contraseña nueva allí.' };
  }
  if (!u.activo) throw Err_('DATOS', 'El usuario está inactivo. Actívelo primero.');
  var ok = recEmitir_(ctx, u, 'director');
  if (!ok) throw Err_('CORREO', 'No se pudo enviar el correo (cuota diaria agotada o correo rechazado). Escríbale una contraseña nueva en «Editar».');
  return { enviado: true, desbloqueado: true, para: enmascarar_(u.correo) };
}
