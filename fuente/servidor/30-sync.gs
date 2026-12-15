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

// Reglas de negocio por módulo (se registran en 35-reglas-*.gs). Cada una recibe
//   (ctx, d, fila, actual, anio, info)  con info = { nuevo, cambios }
// y lanza Err_('DATOS', mensaje) si no se debe guardar. Puede devolver { campo: valor } para completar campos derivados.
var REGLAS_ = {};
var REGLAS_ELIMINAR_ = {};

function etiquetaCampo_(mod, k) {
  for (var i = 0; i < mod.campos.length; i++) if (mod.campos[i].k === k) return mod.campos[i].et || k;
  return k;
}

// Combinaciones que no pueden repetirse (mod.unicos). Los valores vacíos no cuentan.
// Los textos se comparan sin importar mayúsculas ni espacios sobrantes (D-001 = d-001).
// Nombre legible para el mensaje: el campo de texto de la etiqueta; si son referencias, el nombre del módulo.
function rotuloBorrar_(mod, fila) {
  var e = Array.isArray(mod.etiqueta) ? mod.etiqueta : [mod.etiqueta], partes = [];
  for (var i = 0; i < e.length; i++) {
    var c = null;
    for (var j = 0; j < mod.campos.length; j++) if (mod.campos[j].k === e[i]) c = mod.campos[j];
    if (c && c.t !== 'ref' && fila[e[i]] !== '' && fila[e[i]] !== undefined) partes.push(String(fila[e[i]]));
  }
  return partes.length ? '“' + partes.join(' ') + '”' : 'este registro de «' + mod.titulo + '»';
}
function claveUnica_(v) { return typeof v === 'string' ? v.trim().toLowerCase() : v; }
function verificarUnicos_(mod, d, fila) {
  var us = mod.unicos || [];
  for (var u = 0; u < us.length; u++) {
    var combo = us[u], vacio = false;
    for (var k = 0; k < combo.length; k++) if (fila[combo[k]] === '' || fila[combo[k]] === null || fila[combo[k]] === undefined) vacio = true;
    if (vacio) continue;
    for (var i = 0; i < d.filas.length; i++) {
      var o = d.filas[i];
      if (o._del || o._id === fila._id) continue;
      var igual = true;
      for (var j = 0; j < combo.length; j++) if (claveUnica_(o[combo[j]]) !== claveUnica_(fila[combo[j]])) { igual = false; break; }
      if (igual) throw Err_('DATOS', 'Ya existe un registro con ' + combo.map(function (x) { return etiquetaCampo_(mod, x).toLowerCase(); }).join(' + ') + ' igual.');
    }
  }
}

// ¿Algún otro módulo todavía usa este registro? (módulos con protegido: true no se eliminan mientras tengan uso)
function usosDe_(ctx, mod, id, anio) {
  var usos = {};
  var anios = mod.ambito === 'a' ? [Number(anio)] : listarAnios_();
  Object.keys(MODULOS).forEach(function (k) {
    var m = MODULOS[k];
    if (m.soloServidor || m.clave === mod.clave) return;
    var cs = m.campos.filter(function (c) { return c.t === 'ref' && c.ref === mod.clave; });
    if (!cs.length) return;
    if (mod.ambito === 'a' && m.ambito !== 'a') return;
    var buckets = m.ambito === 'g' ? [0] : anios;
    buckets.forEach(function (a) {
      var dd = cargarMod_(ctx, m, a);
      dd.filas.forEach(function (f) {
        if (f._del) return;
        for (var i = 0; i < cs.length; i++) if (f[cs[i].k] === id) { usos[m.titulo] = (usos[m.titulo] || 0) + 1; return; }
      });
    });
  });
  return usos;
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
    if (c.eliminar && actual && !actual._del) {
      if (mod.protegido) {
        var usos = usosDe_(ctx, mod, c.id, c.anio);
        var lista = Object.keys(usos).map(function (t) { return usos[t] + ' en «' + t + '»'; });
        if (lista.length) throw Err_('DATOS', 'No se puede eliminar ' + (rotuloBorrar_(mod, actual)) + ': todavía se usa (' + lista.join(', ') + '). Si ya no se necesita, márquelo como inactivo.');
      }
      if (REGLAS_ELIMINAR_[mod.clave]) REGLAS_ELIMINAR_[mod.clave](ctx, d, actual, Number(c.anio) || 0);
    }
    var r = fusionar(actual, { campos: v ? v.valores : {}, eliminar: !!c.eliminar, base: c.base }, ts_(ctx), ctx.usuario._id);
    if (r.estado === 'rechazado') throw Err_('DATOS', r.mensaje);

    if (r.aplicados.length && actual) {   // la fila resultante debe seguir siendo válida (campos obligatorios)
      var datos = {};
      for (var k = 0; k < mod.campos.length; k++) datos[mod.campos[k].k] = r.fila[mod.campos[k].k];
      var full = validarFila(mod, datos, false);
      if (full.errores.length) throw Err_('DATOS', full.errores.map(function (e) { return e.mensaje; }).join('; '));
    }

    if (r.estado === 'creado' || r.aplicados.length) {
      r.fila._id = actual ? actual._id : c.id;
      verificarUnicos_(mod, d, r.fila);
      var regla = REGLAS_[mod.clave];
      if (regla) {
        var derivados = regla(ctx, d, r.fila, actual, Number(c.anio) || 0, { nuevo: r.estado === 'creado', cambios: r.aplicados });
        for (var dk in derivados || {}) {
          if (r.fila[dk] !== derivados[dk]) { r.fila[dk] = derivados[dk]; r.fila._cv[dk] = ts_(ctx); if (r.despues) r.despues[dk] = derivados[dk]; }
        }
      }
    }

    if (r.estado === 'creado') {
      r.fila._id = c.id; r.fila._creado = ahoraLocal_(ts_(ctx));
      agregarFila_(d, r.fila);
      bit_(ctx, 'crear', mod.clave, c.id, r.despues);
    } else if (r.estado === 'eliminado') {
      reemplazarFila_(d, r.fila);
      var snap = {};
      for (var sk = 0; sk < mod.campos.length; sk++) snap[mod.campos[sk].k] = actual[mod.campos[sk].k];
      bit_(ctx, 'eliminar', mod.clave, c.id, { motivo: typeof c.motivo === 'string' ? c.motivo.slice(0, 200) : '', registro: snap });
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
  sembrarPersonal_(ctx, anio);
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
    if (v !== '' && c.t === 'hora' && !/^([01]\d|2[0-3]):[0-5]\d$/.test(v)) throw Err_('DATOS', c.et + ': use el formato HH:MM (ej. 07:30).');
    if (v !== '' && c.t === 'numero' && !(Number(v.replace(',', '.')) >= 0 && Number(v.replace(',', '.')) <= 1000)) throw Err_('DATOS', c.et + ': escriba un número (0 o más).');
    if (v !== '' && c.t === 'lista' && c.op.indexOf(v) < 0) throw Err_('DATOS', c.et + ': opción no válida.');
    filas.push([c.k, v]);
  });
  conBloqueo_(function () { h.getRange(1, 1, filas.length, 2).setValues(filas); });
  bit_(ctx, 'config_guardar', '', '', datos);
  return { config: leerConfig_(ctx) };
}
