// ---------- Configuración de la escuela ----------
// Las opciones y su validación viven en compartido/config-escuela.js (las mismas reglas que usa la web).
// En la hoja CONFIG cada opción es una fila clave/valor (texto; listas y tablas en JSON).
// Solo el Director puede cambiarla; cada cambio queda en la bitácora con el valor anterior y el nuevo.
//
// Para no leer la hoja en cada solicitud, lo que el servidor necesita siempre (seguridad, respaldos, zona horaria,
// roles propios y módulos apagados) se copia a dos propiedades del script al guardar: CFG_AJUSTES y CFG_PLANTILLA.

var AJUSTES_ = null;
var AJUSTES_FUENTE_ = null;

function ajustesDe_(t) {
  return {
    escuela: t.escuela_nombre,
    zonaMs: offsetZona(t.zona_horaria) * 60000,
    fiscalMes: MESES.indexOf(t.fiscal_mes_inicio) + 1 || 1,
    claveMin: t.seg_clave_min,
    intentos: t.seg_intentos_max,
    bloqueoSeg: t.seg_bloqueo_min * 60,
    sesionDias: t.seg_sesion_dias,
    respFrecuencia: t.resp_frecuencia,
    respHora: t.resp_hora,
    respCopias: t.resp_copias,
    respCarpeta: idCarpeta(t.resp_carpeta) || '',
    avisos: { activo: t.avisos_activo, destinatarios: t.avisos_destinatarios, eventos: t.avisos_eventos },
  };
}

// Valores vigentes; sin configuración guardada se usan los de fábrica (los mismos de siempre).
function ajustes_() {
  var p = props_();
  if (AJUSTES_FUENTE_ !== p || !AJUSTES_) {
    var crudo = p.CFG_AJUSTES, a = null;
    if (crudo) { try { a = JSON.parse(crudo); } catch (e) { a = null; } }
    AJUSTES_ = a || ajustesDe_(configDefecto());
    AJUSTES_FUENTE_ = p;
  }
  return AJUSTES_;
}

function cargarPlantilla_() {
  var crudo = prop_('CFG_PLANTILLA'), t = null;
  if (crudo) { try { t = JSON.parse(crudo); } catch (e) { t = null; } }
  fijarPlantilla(t || plantillaDe(configDefecto()));
}

function leerConfig_(ctx) {
  if (ctx.cfgTxt) return ctx.cfgTxt;
  var out = configATextos(configDefecto());
  var h = ssGlobal_(ctx).getSheetByName('CONFIG');
  if (h && h.getLastRow() > 0) {
    var v = h.getRange(1, 1, h.getLastRow(), 2).getValues();
    for (var r = 0; r < v.length; r++) if (v[r][0] in out) out[v[r][0]] = String(v[r][1]);
  }
  ctx.cfgTxt = out;
  return out;
}

function escribirConfigHoja_(ss, textos) {
  var h = ss.getSheetByName('CONFIG') || ss.insertSheet('CONFIG');
  var filas = CONFIG_ORDEN.map(function (k) { return [k, textos[k]]; });
  var total = Math.max(h.getLastRow(), filas.length);
  while (filas.length < total) filas.push(['', '']);
  if (h.getMaxRows() < total) h.insertRowsAfter(h.getMaxRows(), total - h.getMaxRows());
  var rango = h.getRange(1, 1, total, 2);
  rango.setNumberFormat('@');   // texto: Sheets no convierte 'true', fechas ni números
  rango.setValues(filas);
}

function ctxValidacion_() {
  return { modulos: modulosSincronizables(), rutas: null, roles: [] };
}

// Avisos por correo (si la escuela los activó). Nunca incluyen datos sensibles ni valores de la configuración.
function avisar_(evento, asunto, cuerpo) {
  try {
    var a = ajustes_().avisos;
    if (!a || !a.activo || !a.destinatarios.length || a.eventos.indexOf(evento) < 0) return false;
    MailApp.sendEmail(a.destinatarios.join(','), '[' + ajustes_().escuela + '] ' + asunto, cuerpo);
    return true;
  } catch (e) {
    console.error('aviso por correo: ' + (e && e.message || e));
    return false;
  }
}

var ORIGENES_CONFIG_ = { manual: 'config_guardar', asistente: 'config_asistente', restablecer: 'config_restablecer', importar: 'config_importar' };

function accionConfigGuardar_(ctx, p) {
  var cambios = p.config && typeof p.config === 'object' && !Array.isArray(p.config) ? p.config : null;
  if (!cambios) throw Err_('DATOS', 'No se recibió la configuración.');
  var accion = ORIGENES_CONFIG_[p.origen || 'manual'];
  if (!accion) throw Err_('DATOS', 'Origen de cambio no válido.');
  var res = conBloqueo_(function () {
    PROPS_ = null; AJUSTES_FUENTE_ = null; ctx.cfgTxt = null;
    var actual = configDeTextos(leerConfig_(ctx));
    if (p.rev !== undefined && Number(p.rev) !== actual.config_rev) throw Err_('CONFLICTO', 'Otra persona cambió la configuración mientras usted la editaba. Recargue la página y vuelva a intentar.');
    var v = validarConfig(actual, cambios, ctxValidacion_());
    if (v.errores.length) throw Err_('DATOS', v.errores.slice(0, 6).map(function (e) { return e.mensaje; }).join('\n'));
    var nueva = v.config;

    // un rol propio no se puede quitar mientras haya usuarios con ese rol
    var nombresRoles = nueva.roles_personalizados.map(function (r) { return r.nombre; });
    var ocupados = {};
    usuariosDe_(ctx).filas.forEach(function (u) {
      if (!u._del && ROLES.indexOf(u.rol) < 0 && nombresRoles.indexOf(u.rol) < 0) ocupados[u.rol] = (ocupados[u.rol] || 0) + 1;
    });
    var faltan = Object.keys(ocupados);
    if (faltan.length) throw Err_('DATOS', 'El rol “' + faltan[0] + '” está asignado a ' + ocupados[faltan[0]] + ' usuario(s). Cámbieles el rol antes de quitarlo.');

    // carpeta de respaldos: debe existir y ser accesible
    if (nueva.resp_carpeta !== actual.resp_carpeta && nueva.resp_carpeta) {
      var idc = idCarpeta(nueva.resp_carpeta);
      if (!idc) throw Err_('DATOS', 'La carpeta de respaldos no es válida: pegue el enlace de la carpeta de Drive o su id.');
      var carpeta = null;
      try { carpeta = DriveApp.getFolderById(idc); } catch (e) { carpeta = null; }
      if (!carpeta) throw Err_('DATOS', 'No se pudo abrir la carpeta de Drive indicada. Verifique el enlace y que la cuenta del sistema tenga acceso.');
      nueva.resp_carpeta = idc;
    }

    var lista = diffConfig(actual, nueva);
    if (!lista.length) return { sinCambios: true, textos: leerConfig_(ctx) };

    nueva.config_rev = actual.config_rev + 1;
    var plantilla = JSON.stringify(plantillaDe(nueva)), ajuste = JSON.stringify(ajustesDe_(nueva));
    if (plantilla.length > 8500) throw Err_('DATOS', 'Los roles propios tienen demasiadas reglas de acceso: simplifíquelas.');
    var textos = configATextos(nueva);
    escribirConfigHoja_(ssGlobal_(ctx), textos);
    setProps_({ CFG_PLANTILLA: plantilla, CFG_AJUSTES: ajuste });
    AJUSTES_FUENTE_ = null;
    fijarPlantilla(plantillaDe(nueva));
    ctx.cfgTxt = textos;
    return { sinCambios: false, textos: textos, lista: lista, horaCambio: actual.resp_hora !== nueva.resp_hora, antes: actual };
  });

  if (res.sinCambios) return { config: res.textos, cambios: 0 };

  // bitácora: un renglón por grupo de opciones, con el valor anterior y el nuevo
  var porGrupo = {};
  res.lista.forEach(function (c) { (porGrupo[c.grupo] = porGrupo[c.grupo] || []).push(c.et + ': ' + c.antes + ' → ' + c.despues); });
  Object.keys(porGrupo).forEach(function (g) { bit_(ctx, accion, 'config', g, (p.nota ? String(p.nota).slice(0, 80) + ' · ' : '') + porGrupo[g].join(' | ')); });

  var aviso = '';
  if (res.horaCambio) {
    try { instalarRespaldoDiario(); } catch (e) { aviso = 'El respaldo automático no pudo reprogramarse: ' + (e && e.message || e); }
  }
  avisar_('Cambios en la configuración', 'Se cambió la configuración', ctx.usuario.nombre + ' modificó: ' + res.lista.map(function (c) { return c.et; }).slice(0, 15).join(', ') + '.');
  return { config: res.textos, cambios: res.lista.length, aviso: aviso };
}

// Últimos cambios de configuración (se buscan en la bitácora, de lo más nuevo a lo más viejo).
function accionConfigHistorial_(ctx, p) {
  var tam = Math.min(Number(p.tam) || 40, 100);
  var info = asegurarHoja_(ssGlobal_(ctx), MODULOS.bitacora);
  var ultima = info.hoja.getLastRow();
  var eventos = [];
  var fin = ultima, vistas = 0;
  while (fin >= 2 && eventos.length < tam && vistas < 4000) {
    var ini = Math.max(fin - 499, 2);
    var vals = info.hoja.getRange(ini, 1, fin - ini + 1, info.cols.length).getValues();
    for (var r = vals.length - 1; r >= 0 && eventos.length < tam; r--) {
      var f = {};
      for (var c = 0; c < info.cols.length; c++) f[info.cols[c]] = desdeCelda_(MODULOS.bitacora, info.cols[c], vals[r][c]);
      if (f.modulo === 'config' && String(f.accion).indexOf('config_') === 0) eventos.push({ fecha: f.fecha, usuario: f.usuario, accion: f.accion, grupo: f.registro, detalle: f.detalle });
    }
    vistas += fin - ini + 1;
    fin = ini - 1;
  }
  return { eventos: eventos };
}
