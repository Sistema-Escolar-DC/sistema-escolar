// ---------- Bitácora (solo se agrega, nunca se edita ni se borra desde la aplicación) ----------

function bit_(ctx, accion, modulo, registro, detalle, quien) {
  var u = quien || ctx.usuario || {};
  var txt = detalle === null || detalle === undefined ? '' : (typeof detalle === 'string' ? detalle : JSON.stringify(detalle));
  if (txt.length > 3900) txt = txt.slice(0, 3900) + '…';
  ctx.bit.push({
    fecha: ahoraLocal_(), usuario_id: u._id || '', usuario: u.usuario || '', rol: u.rol || '',
    accion: accion, modulo: modulo || '', registro: registro || '', detalle: txt, dispositivo: ctx.disp || '',
  });
}

function volcarBitacora_(ctx) {
  if (!ctx.bit.length) return;
  var filas = ctx.bit; ctx.bit = [];
  conBloqueo_(function () {
    var ss = ssGlobal_(ctx);
    var info = asegurarHoja_(ss, MODULOS.bitacora);
    var ahora = Date.now();
    var arr = filas.map(function (f) {
      var fila = Object.assign({ _id: uid(), _creado: f.fecha, _upd_srv: ahora, _por: f.usuario_id, _del: 0, _cv: {} }, f);
      return info.cols.map(function (c) { return aCelda_(c, fila[c]); });
    });
    var primera = info.hoja.getLastRow() + 1;
    var necesarias = primera + arr.length - 1;
    if (info.hoja.getMaxRows() < necesarias) info.hoja.insertRowsAfter(info.hoja.getMaxRows(), necesarias - info.hoja.getMaxRows());
    info.hoja.getRange(primera, 1, arr.length, info.cols.length).setValues(arr);
  });
}

// Página 0 = los eventos más recientes.
function accionBitacoraListar_(ctx, p) {
  var tam = Math.min(Number(p.tam) || 100, 500);
  var pagina = Math.max(Number(p.pagina) || 0, 0);
  var info = asegurarHoja_(ssGlobal_(ctx), MODULOS.bitacora);
  var ultima = info.hoja.getLastRow();
  var total = Math.max(ultima - 1, 0);
  var fin = ultima - pagina * tam;
  var ini = Math.max(fin - tam + 1, 2);
  var eventos = [];
  if (fin >= 2) {
    var vals = info.hoja.getRange(ini, 1, fin - ini + 1, info.cols.length).getValues();
    for (var r = vals.length - 1; r >= 0; r--) {
      var f = {};
      for (var c = 0; c < info.cols.length; c++) f[info.cols[c]] = desdeCelda_(MODULOS.bitacora, info.cols[c], vals[r][c]);
      eventos.push({ fecha: f.fecha, usuario: f.usuario, rol: f.rol, accion: f.accion, modulo: f.modulo, registro: f.registro, detalle: f.detalle, dispositivo: f.dispositivo });
    }
  }
  return { eventos: eventos, total: total, pagina: pagina, hayMas: ini > 2 };
}
