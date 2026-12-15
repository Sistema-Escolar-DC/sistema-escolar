// ---------- Reglas de la agenda: eventos, entregas y avisos ----------

REGLAS_.eventos = function (ctx, d, fila, actual, anio) {
  exigir_(reglasEvento({ fila: fila, anio: anio }));
  return {};
};

REGLAS_.entregas_estado = function (ctx, d, fila, actual, anio) {
  var entrega = vivas_(ctx, 'entregas', anio).filter(function (e) { return e._id === fila.entrega; })[0];
  var res = reglasEntregaEstado({ fila: fila, entrega: entrega, docentes: vivas_(ctx, 'docentes', 0) });
  exigir_(res);
  return res.derivados;
};

REGLAS_.avisos = function (ctx, d, fila, actual, anio) {
  exigir_(reglasAviso({ fila: fila, anio: anio }));
  return {};
};
