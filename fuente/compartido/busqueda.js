// Búsqueda global (Ctrl+K): función pura para poder probarla sin navegador.
import { normalizar } from './comun.js';
import { plazasDe } from './reglas-personal.js';

// Resultados puros (se prueban aparte): docentes por nombre, NIP o DUI y pantallas por título.
export function buscarGlobal(q, { docentes, plazas, dui, pantallas, turno }) {
  const n = normalizar(q), nd = n.replace(/-/g, '');
  if (n.length < 2) return [];
  const out = [];
  for (const d of docentes) {
    if (d._del) continue;
    if (turno && !plazasDe(plazas, d._id, true).some((p) => p.turno === turno)) continue;
    const du = (dui.get(d._id) || '').replace(/-/g, '');
    if (normalizar(d.nombre).includes(n) || normalizar(d.nip).includes(n) || (du && /^\d+$/.test(nd) && du.includes(nd))) {
      out.push({ tipo: 'docente', id: d._id, titulo: d.nombre, sub: 'NIP ' + d.nip, turnos: plazasDe(plazas, d._id, true).map((p) => p.turno), inactivo: d.estado === 'Inactivo' });
    }
  }
  out.sort((a, b) => a.inactivo - b.inactivo || a.titulo.localeCompare(b.titulo, 'es'));
  const res = out.slice(0, 8);
  for (const p of pantallas) if (normalizar(p.titulo).includes(n) || normalizar(p.seccion).includes(n)) res.push({ tipo: 'pantalla', ruta: p.ruta, titulo: p.titulo, sub: p.seccion });
  return res.slice(0, 14);
}

