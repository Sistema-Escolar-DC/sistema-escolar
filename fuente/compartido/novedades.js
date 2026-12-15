// Lógica pura de la lista de novedades (sin pantalla): validación y cuenta de no leídas.
// La lista (novedades.json) va de la más nueva a la más antigua.

export const FORMATO_VERSION = /^\d+\.\d+\.\d+$/;
export const FORMATO_FECHA = /^\d{4}-\d\d-\d\d$/;

// Devuelve la lista de problemas (vacía si todo está bien).
export function validarNovedades(lista) {
  const err = [];
  if (!Array.isArray(lista) || !lista.length) return ['La lista de novedades está vacía.'];
  const vistas = new Set();
  lista.forEach((n, i) => {
    const d = `Entrada ${i + 1}${n && n.version ? ` (${n.version})` : ''}`;
    if (!n || typeof n !== 'object') { err.push(`${d}: no es un objeto.`); return; }
    if (!FORMATO_VERSION.test(n.version || '')) err.push(`${d}: la versión debe tener el formato 1.2.3.`);
    if (vistas.has(n.version)) err.push(`${d}: versión repetida.`);
    vistas.add(n.version);
    if (!FORMATO_FECHA.test(n.fecha || '') || Number.isNaN(Date.parse(n.fecha))) err.push(`${d}: la fecha debe ser AAAA-MM-DD.`);
    if (!n.titulo || typeof n.titulo !== 'string') err.push(`${d}: falta el título.`);
    if (!Array.isArray(n.cambios) || !n.cambios.length || n.cambios.some((c) => typeof c !== 'string' || !c.trim())) err.push(`${d}: «cambios» debe ser una lista de textos.`);
    if (i > 0 && FORMATO_VERSION.test(n.version || '') && comparar(lista[i - 1].version, n.version) <= 0) err.push(`${d}: debe ir después de una versión más nueva (orden de la más nueva a la más antigua).`);
  });
  return err;
}

export function comparar(a, b) {
  const x = a.split('.').map(Number), y = b.split('.').map(Number);
  for (let i = 0; i < 3; i++) if (x[i] !== y[i]) return x[i] - y[i];
  return 0;
}

// Cuántas novedades hay más nuevas que la última versión que la persona ya vio.
// Si nunca abrió la lista (o su última versión ya no existe), todas son nuevas.
export function contarNoLeidas(lista, ultimaVista) {
  if (!Array.isArray(lista) || !lista.length) return 0;
  const i = lista.findIndex((n) => n.version === ultimaVista);
  return i < 0 ? lista.length : i;
}
