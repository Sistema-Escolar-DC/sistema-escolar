// ---------- Google Calendar ----------
// Publica los eventos y las fechas límite de entregas en un calendario de Google (de la cuenta que instaló el sistema).
// La tabla calendar_enlaces recuerda qué evento de Google corresponde a cada registro, así publicar es repetible:
// crea lo nuevo, actualiza lo que cambió y quita lo que se eliminó.

var MAX_OPS_CALENDARIO = 120;

function calConfig_(ctx) {
  var t = configDeTextos(leerConfig_(ctx));
  return { activo: t.cal_activo === true, nombre: String(t.cal_nombre || 'Calendario escolar').slice(0, 100) || 'Calendario escolar', recordatorio: Math.max(0, Math.min(10080, Number(t.cal_recordatorio_min) || 0)) };
}

function calObtener_(nombre, crear) {
  var lista = CalendarApp.getCalendarsByName(nombre);
  for (var i = 0; i < lista.length; i++) if (lista[i].isOwnedByMe()) return lista[i];
  return crear ? CalendarApp.createCalendar(nombre, { timeZone: 'America/El_Salvador' }) : null;
}

function huella_(s) {
  var h = 5381;
  for (var i = 0; i < s.length; i++) h = ((h * 33) ^ s.charCodeAt(i)) >>> 0;
  return h.toString(36);
}

function fechaLocal_(iso, dias) {
  var p = iso.split('-');
  return new Date(Number(p[0]), Number(p[1]) - 1, Number(p[2]) + (dias || 0));
}
function conHora_(iso, hm) {
  var p = iso.split('-'), h = String(hm || '00:00').split(':');
  return new Date(Number(p[0]), Number(p[1]) - 1, Number(p[2]), Number(h[0]), Number(h[1]));
}

// Lo que debería existir en Google según los datos del sistema.
function calDeseados_(ctx, anio) {
  var out = {};
  vivas_(ctx, 'eventos', anio).forEach(function (e) {
    var tipo = e.hasta && e.hasta > e.fecha ? 'varios' : 'dia';
    out['evento|' + e._id] = {
      tipo: 'evento', ref: e._id, titulo: e.titulo + (e.turno && e.turno !== 'Todos' ? ' (' + e.turno + ')' : ''), lugar: e.lugar || '',
      descripcion: [e.tipo, e.descripcion].filter(Boolean).join('. '), fecha: e.fecha, hasta: e.hasta || '', inicio: e.inicio || '', fin: e.fin || '', destino: e.turno || 'Todos', modo: tipo,
    };
  });
  vivas_(ctx, 'entregas', anio).forEach(function (e) {
    out['entrega|' + e._id] = {
      tipo: 'entrega', ref: e._id, titulo: 'Entrega: ' + e.nombre, lugar: '', descripcion: e.descripcion || '', fecha: e.fecha_limite, hasta: '', inicio: '', fin: '', destino: e.destino || 'Todos', modo: 'dia',
    };
  });
  return out;
}

function calHuellaDe_(x) {
  return huella_([x.titulo, x.lugar, x.descripcion, x.fecha, x.hasta, x.inicio, x.fin].join('|'));
}

function calInvitados_(ctx, destino) {
  var docs = destinatarios({ destino: destino, docentes: vivas_(ctx, 'docentes', 0), plazas: vivas_(ctx, 'plazas', 0) });
  var vistos = {}, out = [];
  docs.forEach(function (d) {
    var c = String(d.correo || '').trim().toLowerCase();
    if (correoValido_(c) && !vistos[c]) { vistos[c] = true; out.push(c); }
  });
  return out.slice(0, 100);
}

function calCrearEvento_(cal, x, invitados, recordatorio) {
  var op = { location: x.lugar, description: x.descripcion };
  if (invitados && invitados.length) { op.guests = invitados.join(','); op.sendInvites = true; }
  var ev;
  if (x.inicio) {
    var fin = x.fin || x.inicio;
    var ultimo = x.hasta && x.hasta > x.fecha ? x.hasta : x.fecha;
    ev = cal.createEvent(x.titulo, conHora_(x.fecha, x.inicio), conHora_(ultimo, x.fin || x.inicio), op);
  } else {
    ev = x.hasta && x.hasta > x.fecha ? cal.createAllDayEvent(x.titulo, fechaLocal_(x.fecha), fechaLocal_(x.hasta, 1), op) : cal.createAllDayEvent(x.titulo, fechaLocal_(x.fecha), op);
  }
  ev.removeAllReminders();
  if (recordatorio > 0) ev.addPopupReminder(recordatorio);
  return ev;
}

function calActualizarEvento_(ev, x) {
  ev.setTitle(x.titulo); ev.setLocation(x.lugar); ev.setDescription(x.descripcion);
  if (x.inicio) {
    var ultimo = x.hasta && x.hasta > x.fecha ? x.hasta : x.fecha;
    ev.setTime(conHora_(x.fecha, x.inicio), conHora_(ultimo, x.fin || x.inicio));
  } else if (x.hasta && x.hasta > x.fecha) ev.setAllDayDates(fechaLocal_(x.fecha), fechaLocal_(x.hasta, 1));
  else ev.setAllDayDate(fechaLocal_(x.fecha));
}

function accionCalendarEstado_(ctx, p) {
  var c = calConfig_(ctx);
  var enlaces = vivas_(ctx, 'calendar_enlaces', 0).filter(function (e) { return e.anio === Number(p.anio); });
  var deseados = c.activo ? calDeseados_(ctx, Number(p.anio)) : {};
  var pendientes = 0;
  var porClave = {};
  enlaces.forEach(function (e) { porClave[e.tipo + '|' + e.ref] = e; });
  Object.keys(deseados).forEach(function (k) { var e = porClave[k]; if (!e || e.huella !== calHuellaDe_(deseados[k])) pendientes++; });
  enlaces.forEach(function (e) { if (!deseados[e.tipo + '|' + e.ref]) pendientes++; });
  return { activo: c.activo, nombre: c.nombre, publicados: enlaces.length, pendientes: c.activo ? pendientes : 0 };
}

function accionCalendarPublicar_(ctx, p) {
  var c = calConfig_(ctx), anio = Number(p.anio);
  if (!c.activo) throw Err_('DATOS', 'Google Calendar está desactivado. Actívelo en Configuración → Datos y respaldos → Google Calendar.');
  if (!anio || !prop_('ID_ANIO_' + anio)) throw Err_('DATOS', 'El año no existe.');
  var invitar = p.invitar === true;
  var res = { creados: 0, actualizados: 0, quitados: 0, errores: 0, pendientes: 0 };
  conBloqueo_(function () {
    PROPS_ = null;
    var cal = calObtener_(c.nombre, true);
    var d = cargarMod_(ctx, MODULOS.calendar_enlaces, 0);
    var enlaces = {};
    d.filas.forEach(function (e) { if (!e._del && e.anio === anio) enlaces[e.tipo + '|' + e.ref] = e; });
    var deseados = calDeseados_(ctx, anio), ops = 0;
    Object.keys(deseados).forEach(function (k) {
      var x = deseados[k], e = enlaces[k], h = calHuellaDe_(x);
      if (e && e.huella === h) return;
      if (ops >= MAX_OPS_CALENDARIO) { res.pendientes++; return; }
      ops++;
      try {
        var ev = e && e.cal_id ? cal.getEventById(e.cal_id) : null;
        if (ev) { calActualizarEvento_(ev, x); res.actualizados++; }
        else { ev = calCrearEvento_(cal, x, invitar ? calInvitados_(ctx, x.destino) : [], c.recordatorio); res.creados++; }
        var campos = { tipo: x.tipo, ref: x.ref, anio: anio, cal_id: ev.getId(), huella: h };
        if (e) {
          var f = Object.assign({}, e, campos); f._upd_srv = ts_(ctx); reemplazarFila_(d, f);
        } else {
          var r = fusionar(null, { campos: campos }, ts_(ctx), ctx.usuario._id); r.fila._id = uid(); r.fila._creado = ahoraLocal_(ts_(ctx)); agregarFila_(d, r.fila);
        }
      } catch (err) { res.errores++; console.error('calendar: ' + (err && err.message)); }
    });
    Object.keys(enlaces).forEach(function (k) {
      if (deseados[k]) return;
      var e = enlaces[k];
      if (ops >= MAX_OPS_CALENDARIO) { res.pendientes++; return; }
      ops++;
      try {
        var ev = e.cal_id ? cal.getEventById(e.cal_id) : null;
        if (ev) ev.deleteEvent();
        var f = Object.assign({}, e); f._del = 1; f._upd_srv = ts_(ctx); reemplazarFila_(d, f);
        res.quitados++;
      } catch (err) { res.errores++; console.error('calendar: ' + (err && err.message)); }
    });
    volcar_(ctx);
  });
  bit_(ctx, 'calendar_publicar', 'eventos', String(anio), res);
  return res;
}

function accionCalendarQuitar_(ctx, p) {
  var c = calConfig_(ctx), anio = Number(p.anio), quitados = 0;
  conBloqueo_(function () {
    PROPS_ = null;
    var cal = calObtener_(c.nombre, false);
    var d = cargarMod_(ctx, MODULOS.calendar_enlaces, 0);
    d.filas.forEach(function (e) {
      if (e._del || e.anio !== anio) return;
      try { var ev = cal && e.cal_id ? cal.getEventById(e.cal_id) : null; if (ev) ev.deleteEvent(); } catch (err) { console.error('calendar: ' + (err && err.message)); }
      var f = Object.assign({}, e); f._del = 1; f._upd_srv = ts_(ctx); reemplazarFila_(d, f); quitados++;
    });
    volcar_(ctx);
  });
  bit_(ctx, 'calendar_quitar', 'eventos', String(anio), { quitados: quitados });
  return { quitados: quitados };
}
