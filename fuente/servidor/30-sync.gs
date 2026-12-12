// ---------- Sincronización ----------
// El cliente envía su cola de cambios y el último reloj que conoce de cada archivo
// (global y año). Se aplican con conflicto por campo y reloj del servidor, y se devuelven
// las filas que cambiaron desde entonces.

function verificarRefs_(ctx, mod, valores, anio) {
  for (var i = 0; i < mod.campos.length; i++) {
    var c = mod.campos[i];
    var v = valores[c.k];
    if (c.t !== 'ref' || !v) continue;
    var rm = MODULOS[c.ref];
    if (!rm) throw Err_('CONFIG', 'Esquema inválido: ' + c.ref);
    var d = cargarMod_(ctx, rm, anio);
    var j = d.idx[v];
    if (j === undefined || d.filas[j]._del) throw Err_('DATOS', (c.et || c.k) + ': el registro relacionado no existe.');
  }
}

function procesarCambio_(ctx, c) {
  var opid = c && typeof c.opid === 'string' ? c.opid : '';
  try {
    if (!c || typeof c !== 'object') throw Err_('DATOS', 'Cambio inválido.');
    var mod = MODULOS[c.mod];
    if (!mod || mod.soloServidor) throw Err_('DATOS', 'Módulo desconocido: ' + c.mod);
    if (typeof c.id !== 'string' || !ID_RE.test(c.id)) throw Err_('DATOS', 'Identificador inválido.');
    var accion = c.eliminar ? 'eliminar' : 'escribir';
    if (!puede(mod, ctx.rol, accion)) throw Err_('PERMISO', 'Su rol (' + ctx.rol + ') no puede ' + (c.eliminar ? 'eliminar' : 'modificar') + ' ' + mod.titulo.toLowerCase() + '.');
    var d = cargarMod_(ctx, mod, c.anio);
    var i = d.idx[c.id];
    var actual = i === undefined ? null : d.filas[i];
    var campos = c.campos && typeof c.campos === 'object' && !c.eliminar ? c.campos : {};

    var v;
    if (!c.eliminar) {
      v = validarFila(mod, campos, actual !== null);
      if (v.errores.length) throw Err_('DATOS', v.errores.map(function (e) { return e.mensaje; }).join('; '));
      verificarRefs_(ctx, mod, v.valores, c.anio);
    }
    var r = fusionar(actual, { campos: v ? v.valores : {}, eliminar: !!c.eliminar, base: c.base }, ts_(ctx), ctx.usuario._id);
    if (r.estado === 'rechazado') throw Err_('DATOS', r.mensaje);

    if (r.aplicados.length && actual) {   // la fila resultante debe seguir siendo válida (campos obligatorios)
      var datos = {};
      for (var k = 0; k < mod.campos.length; k++) datos[mod.campos[k].k] = r.fila[mod.campos[k].k];
      var full = validarFila(mod, datos, false);
      if (full.errores.length) throw Err_('DATOS', full.errores.map(function (e) { return e.mensaje; }).join('; '));
    }

    if (r.estado === 'creado') {
      r.fila._id = c.id; r.fila._creado = ahoraLocal_(ts_(ctx));
      agregarFila_(d, r.fila);
      bit_(ctx, 'crear', mod.clave, c.id, r.despues);
    } else if (r.estado === 'eliminado') {
      reemplazarFila_(d, r.fila);
      bit_(ctx, 'eliminar', mod.clave, c.id, null);
    } else if (r.aplicados.length) {
      reemplazarFila_(d, r.fila);
      var det = {};
      r.aplicados.forEach(function (k2) { det[k2] = [r.antes[k2], r.despues[k2]]; });
      bit_(ctx, 'editar', mod.clave, c.id, det);
    }
    if (r.conflictos.length) {
      var perdido = {};
      r.conflictos.forEach(function (k3) { perdido[k3] = { cliente: campos[k3], servidor: actual[k3] }; });
      bit_(ctx, 'conflicto', mod.clave, c.id, perdido);
      return { opid: opid, estado: 'conflicto', conflictos: r.conflictos, aplicados: r.aplicados };
    }
    return { opid: opid, estado: 'ok' };
  } catch (e) {
    if (!e.codigoSE) { console.error(e && e.stack || e); e = Err_('ERROR', 'Error interno al guardar.'); }
    if (e.codigoSE === 'PERMISO') bit_(ctx, 'permiso_denegado', c && c.mod || '', c && c.id || '', { mensaje: e.message });
    return { opid: opid, estado: 'rechazado', mensaje: e.message, codigo: e.codigoSE };
  }
}

function accionSync_(ctx, p) {
  var cambios = Array.isArray(p.cambios) ? p.cambios : [];
  if (cambios.length > MAX_CAMBIOS) throw Err_('DATOS', 'Demasiados cambios en una sincronización (máximo ' + MAX_CAMBIOS + ').');
  var anio = Number(p.anio) || 0;
  var resultados = [];
  if (cambios.length) {
    conBloqueo_(function () {
      PROPS_ = null;
      for (var i = 0; i < cambios.length; i++) resultados.push(procesarCambio_(ctx, cambios[i]));
      volcar_(ctx);
    });
  }
  var desde = p.desde && typeof p.desde === 'object' ? p.desde : {};
  var buckets = [{ id: 'g', desde: Number(desde.g) || 0 }];
  if (anio && prop_('ID_ANIO_' + anio)) buckets.push({ id: String(anio), desde: Number(desde.a) || 0 });
  var limite = Math.min(Number(p.limite) || LIMITE_FILAS, LIMITE_FILAS);
  var props = props_();
  var filas = {}, reloj = {}, hayMas = false;
  var claves = modulosSincronizables();

  buckets.forEach(function (b) {
    var candidatas = [], revBucket = 0;
    claves.forEach(function (clave) {
      var mod = MODULOS[clave];
      if ((mod.ambito === 'g') !== (b.id === 'g')) return;
      var rev = Number(props['rev:' + b.id + ':' + clave] || 0);
      if (rev > revBucket) revBucket = rev;
      if (!puede(mod, ctx.rol, 'leer')) return;
      if (b.desde > 0 && rev <= b.desde) return;
      var d = cargarMod_(ctx, mod, anio);
      d.filas.forEach(function (f) { if (f._upd_srv > b.desde) candidatas.push({ mod: clave, f: f }); });
    });
    candidatas.sort(function (x, y) { return x.f._upd_srv - y.f._upd_srv; });
    var corte = candidatas.length;
    if (corte > limite) {
      corte = limite;
      while (corte < candidatas.length && candidatas[corte].f._upd_srv === candidatas[corte - 1].f._upd_srv) corte++;
      hayMas = true;
      reloj[b.id === 'g' ? 'g' : 'a'] = candidatas[corte - 1].f._upd_srv;
    } else {
      reloj[b.id === 'g' ? 'g' : 'a'] = Math.max(revBucket, b.desde);
    }
    candidatas.slice(0, corte).forEach(function (x) {
      (filas[x.mod] = filas[x.mod] || []).push(filaPublica_(x.f));
    });
  });
  return { resultados: resultados, filas: filas, reloj: reloj, hayMas: hayMas, anio: anio, servidor: SERVIDOR_VERSION };
}

function accionAniosCrear_(ctx, p) {
  var anio = Number(p.anio);
  var hoy = anioActual_();
  if (!Number.isInteger(anio) || anio < 2020 || anio > hoy + 1) throw Err_('DATOS', 'Año no válido (entre 2020 y ' + (hoy + 1) + ').');
  conBloqueo_(function () {
    PROPS_ = null;
    if (prop_('ID_ANIO_' + anio)) throw Err_('DATOS', 'El año ' + anio + ' ya existe.');
    crearArchivoAnio_(ctx, anio);
  });
  bit_(ctx, 'anio_crear', '', String(anio), { anio: anio });
  return { anios: listarAnios_() };
}

function accionConfigGuardar_(ctx, p) {
  var datos = p.config && typeof p.config === 'object' ? p.config : {};
  var h = ssGlobal_(ctx).getSheetByName('CONFIG');
  var actual = leerConfig_(ctx);
  var filas = [];
  CONFIG_CLAVES.forEach(function (c) {
    var v = c.k in datos ? String(datos[c.k]).trim().slice(0, 200) : actual[c.k];
    filas.push([c.k, v]);
  });
  conBloqueo_(function () { h.getRange(1, 1, filas.length, 2).setValues(filas); });
  bit_(ctx, 'config_guardar', '', '', datos);
  return { config: leerConfig_(ctx) };
}
