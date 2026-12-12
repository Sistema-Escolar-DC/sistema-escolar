// Fusión de cambios con conflicto por campo y reloj del servidor.
// `actual`: fila existente (con _cv = { campo: marca_de_tiempo_del_servidor }) o null.
// `cambio`: { campos, eliminar, base } donde `base` es el _upd_srv que el cliente tenía al editar.
// Un campo está en conflicto si alguien más lo cambió en el servidor después de `base`
// y el valor es distinto: en ese caso gana el servidor y el campo se reporta.

export function fusionar(actual, cambio, ahora, usuarioId) {
  const campos = cambio.campos || {};
  const base = Number(cambio.base) || 0;
  const antes = {};
  const despues = {};
  const aplicados = [];
  const conflictos = [];

  if (!actual) {
    if (cambio.eliminar) return { estado: 'sin_cambios', fila: null, aplicados, conflictos, antes, despues };
    const fila = { _creado: ahora, _upd_srv: ahora, _por: usuarioId || '', _del: 0, _cv: {} };
    for (const k in campos) { fila[k] = campos[k]; fila._cv[k] = ahora; despues[k] = campos[k]; aplicados.push(k); }
    return { estado: 'creado', fila, aplicados, conflictos, antes, despues };
  }

  const fila = Object.assign({}, actual, { _cv: Object.assign({}, actual._cv) });
  if (cambio.eliminar) {
    if (actual._del) return { estado: 'sin_cambios', fila: actual, aplicados, conflictos, antes, despues };
    fila._del = 1; fila._upd_srv = ahora; fila._cv._del = ahora; fila._por = usuarioId || fila._por;
    return { estado: 'eliminado', fila, aplicados, conflictos, antes, despues };
  }
  if (actual._del) return { estado: 'rechazado', mensaje: 'El registro fue eliminado por otra persona.', fila: actual, aplicados, conflictos, antes, despues };

  for (const k in campos) {
    const nuevo = campos[k];
    if (actual[k] === nuevo) continue;
    if ((actual._cv[k] || 0) > base) { conflictos.push(k); continue; }
    antes[k] = actual[k]; despues[k] = nuevo;
    fila[k] = nuevo; fila._cv[k] = ahora; aplicados.push(k);
  }
  if (aplicados.length) { fila._upd_srv = ahora; fila._por = usuarioId || fila._por; }
  const estado = aplicados.length ? (conflictos.length ? 'parcial' : 'editado') : (conflictos.length ? 'conflicto' : 'sin_cambios');
  return { estado, fila, aplicados, conflictos, antes, despues };
}
