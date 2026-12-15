// ---------- Reglas del área académica: carga, horario, reservas y suplencias ----------
// Los choques de horario se revisan aquí, con las mismas funciones que usa la pantalla para avisar.

function ctxAcademico_(ctx, anio) {
  return {
    docentes: vivas_(ctx, 'docentes', 0), plazas: vivas_(ctx, 'plazas', 0), secciones: vivas_(ctx, 'secciones', anio), materias: vivas_(ctx, 'materias', 0),
    bloques: vivas_(ctx, 'bloques_horario', 0), aulas: vivas_(ctx, 'aulas', 0), carga: vivas_(ctx, 'carga', anio), clases: vivas_(ctx, 'clases', anio),
    noDisp: vivas_(ctx, 'no_disponible', anio), cfg: confPersonal_(ctx),
  };
}

REGLAS_.carga = function (ctx, d, fila, actual, anio, info) {
  var a = ctxAcademico_(ctx, anio);
  exigir_(reglasCarga({
    fila: fila, nuevo: info.nuevo, carga: d.filas.filter(function (f) { return !f._del; }), secciones: a.secciones, materias: a.materias, docentes: a.docentes,
    plazas: a.plazas, plan: vivas_(ctx, 'plan_estudios', 0), bloques: a.bloques,
  }));
  if (actual && actual.docente !== fila.docente && true) {
    // cambiar de docente una carga que ya tiene clases: las clases deben seguir sin chocar
    var cl = a.clases.filter(function (c) { return c.carga === fila._id; });
    if (cl.length) {
      var res = conflictosHorario({
        clases: a.clases, carga: a.carga.map(function (c) { return c._id === fila._id ? fila : c; }), secciones: a.secciones, bloques: a.bloques, noDisp: a.noDisp,
        aulas: a.aulas, plazas: a.plazas, docentes: a.docentes, cfg: a.cfg,
      }).filter(function (x) { return x.tipo === 'docente' && x.ids.some(function (id) { return cl.some(function (c) { return c._id === id; }); }); });
      if (res.length) throw Err_('DATOS', 'Al cambiar de docente se produciría un choque de horario: ' + res[0].texto + '.');
    }
  }
  // las clases guardan una copia del docente: se actualiza solo si cambia (la hace el servidor al guardar la clase)
  return {};
};

REGLAS_ELIMINAR_.carga = function (ctx, d, actual, anio) {
  var n = vivas_(ctx, 'clases', anio).filter(function (c) { return c.carga === actual._id; }).length;
  if (n) throw Err_('DATOS', 'Esta carga tiene ' + n + ' clase(s) en el horario. Quite primero esas clases.');
};

REGLAS_.clases = function (ctx, d, fila, actual, anio, info) {
  var a = ctxAcademico_(ctx, anio);
  var res = reglasClase({
    fila: fila, nuevo: info.nuevo, clases: d.filas.filter(function (f) { return !f._del; }), carga: a.carga, secciones: a.secciones, bloques: a.bloques, noDisp: a.noDisp,
    aulas: a.aulas, plazas: a.plazas, docentes: a.docentes, cfg: a.cfg,
  });
  exigir_(res);
  return { docente: res.derivados.docente, materia: res.derivados.materia, aula: res.derivados.aula };
};

REGLAS_ELIMINAR_.clases = function (ctx, d, actual, anio) {
  var n = vivas_(ctx, 'suplencias', anio).filter(function (s) { return s.clase === actual._id; }).length;
  if (n) throw Err_('DATOS', 'Esta clase tiene ' + n + ' suplencia(s) registrada(s). Elimínelas primero si fue un error.');
};

REGLAS_.reservas = function (ctx, d, fila, actual, anio, info) {
  var a = ctxAcademico_(ctx, anio);
  exigir_(reglasReserva({
    fila: fila, nuevo: info.nuevo, reservas: d.filas.filter(function (f) { return !f._del; }), clases: a.clases, bloques: a.bloques, aulas: a.aulas, docentes: a.docentes,
    feriados: conjuntoFeriados(vivas_(ctx, 'feriados', 0)), anio: anio,
  }));
  return {};
};

REGLAS_.suplencias = function (ctx, d, fila, actual, anio, info) {
  var a = ctxAcademico_(ctx, anio);
  var res = reglasSuplencia({
    fila: fila, nuevo: info.nuevo, suplencias: d.filas.filter(function (f) { return !f._del; }), clases: a.clases, carga: a.carga, bloques: a.bloques, docentes: a.docentes,
    permisos: vivas_(ctx, 'permisos', anio), asistencia: vivas_(ctx, 'asistencia', anio), secciones: a.secciones,
  });
  exigir_(res);
  return { ausente: res.derivados.ausente };
};

// Los horarios de las plazas y las franjas no se pueden dejar en un estado que rompa clases ya asignadas sin avisar.
REGLAS_.bloques_horario = function (ctx, d, fila, actual) {
  {
    var a = horaAMin(fila.inicio), z = horaAMin(fila.fin);
    if (a === null || z === null || z <= a) throw Err_('DATOS', 'La hora de fin de la franja debe ser posterior a la de inicio.');
    var otros = d.filas.filter(function (f) { return !f._del && f._id !== fila._id && f.turno === fila.turno; });
    for (var i = 0; i < otros.length; i++) if (solapan(fila, otros[i])) throw Err_('DATOS', 'La franja se cruza con la franja ' + otros[i].numero + ' del mismo turno.');
  }
  return {};
};

REGLAS_.comite_integrantes = function (ctx, d, fila, actual, anio, info) {
  var doc = vivas_(ctx, 'docentes', 0).filter(function (x) { return x._id === fila.docente; })[0];
  if (doc && info.nuevo && doc.estado === 'Inactivo') throw Err_('DATOS', doc.nombre + ' está deshabilitado.');
  return {};
};
