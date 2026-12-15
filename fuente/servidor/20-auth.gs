// ---------- Usuarios, sesiones y roles ----------

function usuariosDe_(ctx) { return cargarMod_(ctx, MODULOS.usuarios, 0); }

function buscarUsuario_(ctx, nombre) {
  var d = usuariosDe_(ctx);
  nombre = String(nombre || '').trim().toLowerCase();
  for (var i = 0; i < d.filas.length; i++) {
    if (!d.filas[i]._del && d.filas[i].usuario === nombre) return d.filas[i];
  }
  return null;
}

function usuarioDeToken_(ctx, token) {
  var t = leerToken_(token);
  var msg = 'Su sesión venció. Inicie sesión de nuevo.';
  if (!t) throw Err_('SESION', msg);
  var d = usuariosDe_(ctx);
  var i = d.idx[t.id];
  if (i === undefined) throw Err_('SESION', msg);
  var u = d.filas[i];
  if (u._del || !u.activo || Number(u.version_sesion) !== t.ver) throw Err_('SESION', msg);
  return u;
}

function listarAnios_() {
  var p = props_(), a = [];
  for (var k in p) if (k.indexOf('ID_ANIO_') === 0) a.push(Number(k.slice(8)));
  return a.sort(function (x, y) { return x - y; });
}

function permisosDe_(rol) {
  var out = {};
  var claves = modulosSincronizables();
  for (var i = 0; i < claves.length; i++) {
    var m = MODULOS[claves[i]];
    out[m.clave] = { leer: puede(m, rol, 'leer'), escribir: puede(m, rol, 'escribir'), eliminar: puede(m, rol, 'eliminar') };
  }
  return out;
}

function perfilSesion_(ctx, u) {
  var anios = listarAnios_();
  var actual = anioActual_();
  return {
    token: emitirToken_(u),
    usuario: { id: u._id, usuario: u.usuario, nombre: u.nombre, cargo: u.cargo, rol: u.rol },
    permisos: permisosDe_(u.rol),
    anios: anios,
    anio: anios.indexOf(actual) >= 0 ? actual : anios[anios.length - 1],
    config: leerConfig_(ctx),
    servidor: SERVIDOR_VERSION,
  };
}

function validarClave_(clave, usuario) {
  var minimo = Math.max(8, ajustes_().claveMin);
  if (typeof clave !== 'string' || clave.length < minimo) throw Err_('DATOS', 'La contraseña debe tener al menos ' + minimo + ' caracteres.');
  if (clave.length > 100) throw Err_('DATOS', 'La contraseña es demasiado larga.');
  if (clave.toLowerCase() === String(usuario).toLowerCase()) throw Err_('DATOS', 'La contraseña no puede ser igual al usuario.');
}

function nuevoUsuario_(ctx, datos, clave) {
  var d = usuariosDe_(ctx);
  var sal = aleatorio_(24);
  var ahora = ts_(ctx);
  var f = {
    _id: uid(), _creado: ahoraLocal_(ahora), _upd_srv: ahora, _por: ctx.usuario ? ctx.usuario._id : '', _del: 0, _cv: {},
    usuario: datos.usuario, nombre: datos.nombre, cargo: datos.cargo || '', rol: datos.rol, activo: datos.activo !== false, correo: datos.correo || '',
    sal: sal, hash: hashClave_(clave, sal), version_sesion: 1,
  };
  agregarFila_(d, f);
  return f;
}

// Correo opcional: vacío es válido; si viene, debe tener forma de correo.
function leerCorreo_(v) {
  var c = String(v === undefined || v === null ? '' : v).trim().toLowerCase();
  if (c && !correoValido_(c)) throw Err_('DATOS', 'El correo no es válido.');
  return c;
}

function anotarFallo_(usuario) {
  var cache = CacheService.getScriptCache();
  var k = 'fallos:' + usuario;
  cache.put(k, String((Number(cache.get(k)) || 0) + 1), Math.min(ajustes_().bloqueoSeg, 21600));
}
function bloqueado_(usuario) {
  return (Number(CacheService.getScriptCache().get('fallos:' + usuario)) || 0) >= ajustes_().intentos;
}

// ---------- acciones ----------
function accionLogin_(ctx, p) {
  var nombre = String(p.usuario || '').trim().toLowerCase();
  var clave = String(p.clave || '');
  if (!nombre || !clave) throw Err_('DATOS', 'Escriba usuario y contraseña.');
  if (bloqueado_(nombre)) {
    bit_(ctx, 'login_bloqueado', '', '', { usuario: nombre }, { usuario: nombre });
    throw Err_('BLOQUEO', 'Demasiados intentos fallidos. Espere ' + Math.round(ajustes_().bloqueoSeg / 60) + ' minutos o pida ayuda al Director.');
  }
  var u = buscarUsuario_(ctx, nombre);
  var ok = u && u.activo && iguales_(hashClave_(clave, u.sal), u.hash);
  if (!u) hashClave_(clave, 'sal-falsa-para-igualar-tiempos');
  if (!ok) {
    anotarFallo_(nombre);
    bit_(ctx, 'login_fallido', '', '', { usuario: nombre }, { usuario: nombre });
    throw Err_('CREDENCIALES', 'Usuario o contraseña incorrectos.');
  }
  CacheService.getScriptCache().remove('fallos:' + nombre);
  ctx.usuario = u; ctx.rol = u.rol;
  bit_(ctx, 'login', '', '', null);
  return perfilSesion_(ctx, u);
}

function accionSetup_(ctx, p) {
  var codigo = secreto_('CODIGO_INSTALACION');
  if (bloqueado_('__setup')) throw Err_('BLOQUEO', 'Demasiados intentos. Espere ' + Math.round(ajustes_().bloqueoSeg / 60) + ' minutos.');
  if (!iguales_(String(p.codigo || '').trim().toUpperCase(), codigo)) {
    anotarFallo_('__setup');
    bit_(ctx, 'setup_fallido', '', '', null, { usuario: 'instalación' });
    throw Err_('CREDENCIALES', 'El código de instalación no es correcto.');
  }
  var u = conBloqueo_(function () {
    PROPS_ = null;
    if (!prop_('CODIGO_INSTALACION')) throw Err_('DATOS', 'El sistema ya fue configurado.');
    var d = usuariosDe_(ctx);
    if (d.filas.length) throw Err_('DATOS', 'El sistema ya tiene usuarios.');
    var nombre = String(p.usuario || '').trim().toLowerCase();
    if (!/^[a-z0-9._-]{3,30}$/.test(nombre)) throw Err_('DATOS', 'El usuario debe tener de 3 a 30 letras minúsculas, números, punto o guion.');
    var nom = String(p.nombre || '').trim();
    if (!nom) throw Err_('DATOS', 'Escriba el nombre completo.');
    validarClave_(p.clave, nombre);
    var correoDir = leerCorreo_(p.correo);
    var f = nuevoUsuario_(ctx, { usuario: nombre, nombre: nom, cargo: String(p.cargo || '').trim().slice(0, 80), rol: 'Director', correo: correoDir }, p.clave);
    volcar_(ctx);
    PropertiesService.getScriptProperties().deleteProperty('CODIGO_INSTALACION');
    delete props_()['CODIGO_INSTALACION'];
    return f;
  });
  ctx.usuario = u; ctx.rol = u.rol;
  bit_(ctx, 'setup', 'usuarios', u._id, { usuario: u.usuario, rol: 'Director' });
  return perfilSesion_(ctx, u);
}

function accionSesion_(ctx) { return perfilSesion_(ctx, ctx.usuario); }

function accionCambiarClave_(ctx, p) {
  var u = ctx.usuario;
  if (!iguales_(hashClave_(String(p.actual || ''), u.sal), u.hash)) throw Err_('CREDENCIALES', 'La contraseña actual no es correcta.');
  validarClave_(p.nueva, u.usuario);
  var nuevo = conBloqueo_(function () {
    var d = usuariosDe_(ctx);
    var f = Object.assign({}, d.filas[d.idx[u._id]]);
    f.sal = aleatorio_(24); f.hash = hashClave_(p.nueva, f.sal);
    f.version_sesion = (Number(f.version_sesion) || 1) + 1; f._upd_srv = ts_(ctx);
    reemplazarFila_(d, f);
    volcar_(ctx);
    return f;
  });
  bit_(ctx, 'clave_cambiada', 'usuarios', u._id, null);
  return perfilSesion_(ctx, nuevo);
}

function accionUsuariosListar_(ctx) {
  var d = usuariosDe_(ctx);
  return {
    usuarios: d.filas.filter(function (f) { return !f._del; }).map(function (f) {
      return { id: f._id, usuario: f.usuario, nombre: f.nombre, cargo: f.cargo, correo: f.correo || '', rol: f.rol, activo: f.activo };
    }),
  };
}

function accionUsuariosGuardar_(ctx, p) {
  var nombre = String(p.usuario || '').trim().toLowerCase();
  if (!/^[a-z0-9._-]{3,30}$/.test(nombre)) throw Err_('DATOS', 'El usuario debe tener de 3 a 30 letras minúsculas, números, punto o guion.');
  var nom = String(p.nombre || '').trim();
  if (!nom) throw Err_('DATOS', 'Escriba el nombre completo.');
  if (ROLES.indexOf(p.rol) < 0 && !PLANTILLA.roles[p.rol]) throw Err_('DATOS', 'Rol no válido.');
  var activo = p.activo !== false;
  var cargo = String(p.cargo || '').trim().slice(0, 80);
  var clave = p.clave ? String(p.clave) : '';
  if (clave) validarClave_(clave, nombre);
  var correo = p.correo === undefined ? null : leerCorreo_(p.correo);   // null = no tocar

  var res = conBloqueo_(function () {
    var d = usuariosDe_(ctx);
    var otro = buscarUsuario_(ctx, nombre);
    if (otro && otro._id !== p.id) throw Err_('DATOS', 'Ya existe un usuario con ese nombre de acceso.');
    if (!p.id) {
      if (!clave) throw Err_('DATOS', 'Escriba una contraseña inicial.');
      var f = nuevoUsuario_(ctx, { usuario: nombre, nombre: nom, cargo: cargo, rol: p.rol, activo: activo, correo: correo || '' }, clave);
      volcar_(ctx);
      return { id: f._id, nuevo: true };
    }
    var i = d.idx[p.id];
    if (i === undefined || d.filas[i]._del) throw Err_('DATOS', 'El usuario no existe.');
    var actual = d.filas[i];
    if (actual._id === ctx.usuario._id && (!activo || p.rol !== 'Director')) throw Err_('DATOS', 'No puede quitarse a sí mismo el rol de Director ni desactivarse.');
    var f2 = Object.assign({}, actual);
    var cambioAcceso = actual.rol !== p.rol || actual.activo !== activo || !!clave;
    f2.usuario = nombre; f2.nombre = nom; f2.cargo = cargo; f2.rol = p.rol; f2.activo = activo;
    var correoAntes = String(actual.correo || '');
    if (correo !== null) f2.correo = correo;
    if (clave) { f2.sal = aleatorio_(24); f2.hash = hashClave_(clave, f2.sal); }
    if (cambioAcceso) f2.version_sesion = (Number(actual.version_sesion) || 1) + 1;   // cierra sus sesiones abiertas
    f2._upd_srv = ts_(ctx);
    reemplazarFila_(d, f2);
    volcar_(ctx);
    if (clave) CacheService.getScriptCache().remove('fallos:' + nombre);   // una contraseña nueva del Director también levanta el bloqueo
    return { id: f2._id, nuevo: false, antes: { rol: actual.rol, activo: actual.activo }, correoCambio: correo !== null && correo !== correoAntes };
  });
  bit_(ctx, res.nuevo ? 'usuario_crear' : 'usuario_editar', 'usuarios', res.id,
    { usuario: nombre, rol: p.rol, activo: activo, claveNueva: !!clave, correoCambio: !!res.correoCambio, antes: res.antes || null });
  return accionUsuariosListar_(ctx);
}
