// ---------- Reglas de negocio del personal docente (el servidor decide; la web solo avisa antes) ----------

function confPersonal_(ctx) { return ctx.confP || (ctx.confP = configPersonal(leerConfig_(ctx))); }
function vivas_(ctx, clave, anio) {
  return cargarMod_(ctx, MODULOS[clave], anio).filas.filter(function (f) { return !f._del; });
}
function hoyLocal_() { return ahoraLocal_().slice(0, 10); }
function exigir_(res) { if (res.errores.length) throw Err_('DATOS', res.errores.join(' ')); }
// `id` fijo para lo sembrado: así un respaldo restaurado en un servidor nuevo no duplica tipos ni feriados.
function nuevaFilaSistema_(ctx, campos, id) {
  var r = fusionar(null, { campos: campos }, ts_(ctx), 'sistema');
  r.fila._id = id || uid();
  r.fila._creado = ahoraLocal_(ts_(ctx));
  return r.fila;
}

// Primera vez: tipos de permiso predeterminados. Cada año: feriados propuestos (el Director los ajusta).
function sembrarPersonal_(ctx, anio) {
  var P = props_();
  var faltaTipos = !P.SEM_TIPOS, faltaBloques = !P.SEM_BLOQUES;
  var faltaFer = anio >= 2020 && anio <= 2100 && !P['SEM_FER_' + anio] && !!P['ID_ANIO_' + anio];
  if (!faltaTipos && !faltaFer && !faltaBloques) return;
  conBloqueo_(function () {
    PROPS_ = null;
    var marcas = {}, n = 0;
    if (!prop_('SEM_TIPOS')) {
      var dt = cargarMod_(ctx, MODULOS.tipos_permiso, 0);
      TIPOS_PERMISO_BASE.forEach(function (t) {
        if (dt.filas.some(function (f) { return !f._del && f.codigo === t.codigo; })) return;
        agregarFila_(dt, nuevaFilaSistema_(ctx, { codigo: t.codigo, nombre: t.nombre, limite_dias: t.limite_dias, color: t.color, estado: 'Activo' }, 'tipoperm' + String(t.codigo).toLowerCase())); n++;
      });
      marcas.SEM_TIPOS = '1';
    }
    if (!prop_('SEM_BLOQUES')) {
      var db = cargarMod_(ctx, MODULOS.bloques_horario, 0);
      BLOQUES_BASE.forEach(function (b) {
        if (db.filas.some(function (f) { return !f._del && f.turno === b.turno && f.numero === b.numero; })) return;
        agregarFila_(db, nuevaFilaSistema_(ctx, { turno: b.turno, numero: b.numero, tipo: b.tipo, inicio: b.inicio, fin: b.fin }, 'bloque' + b.turno.slice(0, 3).toLowerCase() + ('0' + b.numero).slice(-2))); n++;
      });
      marcas.SEM_BLOQUES = '1';
    }
    if (anio && !prop_('SEM_FER_' + anio) && prop_('ID_ANIO_' + anio)) {
      var df = cargarMod_(ctx, MODULOS.feriados, 0);
      feriadosPredeterminados(anio).forEach(function (f) {
        if (df.filas.some(function (x) { return !x._del && x.fecha === f.fecha; })) return;
        agregarFila_(df, nuevaFilaSistema_(ctx, { fecha: f.fecha, descripcion: f.descripcion }, 'feriado' + f.fecha.replace(/-/g, ''))); n++;
      });
      marcas['SEM_FER_' + anio] = '1';
    }
    volcar_(ctx);
    setProps_(marcas);
    if (n) bit_(ctx, 'sembrado', 'personal', '', { registros: n, anio: anio });
  });
}

// ---------- permisos ----------
REGLAS_.permisos = function (ctx, d, fila, actual, anio, info) {
  if (!info.nuevo && info.cambios.every(function (k) { return k === 'obs' || k === 'partida'; })) return {};
  var res = reglasPermiso({
    fila: fila, nuevo: info.nuevo, permisos: d.filas, docentes: vivas_(ctx, 'docentes', 0), plazas: vivas_(ctx, 'plazas', 0),
    tipos: vivas_(ctx, 'tipos_permiso', 0), feriados: conjuntoFeriados(vivas_(ctx, 'feriados', 0)), cfg: confPersonal_(ctx), anio: anio,
  });
  exigir_(res);
  return { jornada_min: res.derivados.jornada_min };
};

// ---------- llegadas tardías, salidas tempranas e inasistencias ----------
REGLAS_.asistencia = function (ctx, d, fila, actual, anio, info) {
  var res = reglasAsistencia({
    fila: fila, nuevo: info.nuevo, docentes: vivas_(ctx, 'docentes', 0), plazas: vivas_(ctx, 'plazas', 0), permisos: vivas_(ctx, 'permisos', anio),
    cfg: confPersonal_(ctx), feriados: conjuntoFeriados(vivas_(ctx, 'feriados', 0)), anio: anio, hoy: hoyLocal_(),
  });
  exigir_(res);
  return { minutos: res.derivados.minutos, hora: res.derivados.hora };
};

// ---------- tipos de permiso: el código no cambia una vez creado (los reportes se basan en él) ----------
REGLAS_.tipos_permiso = function (ctx, d, fila, actual) {
  if (actual && actual.codigo !== fila.codigo) throw Err_('DATOS', 'El código de un tipo de permiso no se puede cambiar. Cree uno nuevo e inactive este.');
  return {};
};

// ---------- expedientes: un solo expediente por docente (ya lo exigen los únicos); el DUI se valida en el esquema ----------
