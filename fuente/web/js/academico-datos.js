// Carga de datos del área académica y utilidades de presentación comunes a sus pantallas.
import { cargarPersonal } from './personal-datos.js';
import { secNombre, nombreBloque } from './compartido/reglas-academico.js';
import { esc } from './util.js';

const CLAVES = ['secciones', 'materias', 'plan_estudios', 'bloques_horario', 'aulas', 'carga', 'no_disponible', 'clases', 'reservas', 'suplencias', 'comites', 'comite_integrantes', 'vigilancia'];

export async function cargarAcademico(app) {
  const P = await cargarPersonal(app);
  const L = (c) => (app.puede(c, 'leer') ? app.datos.lista(c) : Promise.resolve([]));
  const listas = await Promise.all(CLAVES.map(L));
  const A = { ...P };
  CLAVES.forEach((c, i) => { A[c] = listas[i]; });
  const orden = (a, b) => String(a).localeCompare(String(b), 'es', { numeric: true });
  A.secciones.sort((a, b) => orden(a.turno, b.turno) || orden(a.grado, b.grado) || orden(a.seccion, b.seccion));
  A.materias.sort((a, b) => orden(a.nombre, b.nombre));
  A.aulas.sort((a, b) => orden(a.nombre, b.nombre));
  A.bloques_horario.sort((a, b) => orden(a.turno, b.turno) || a.numero - b.numero);
  A.noDisp = A.no_disponible; A.bloques = A.bloques_horario; A.plan = A.plan_estudios;
  return A;
}

export const secDe = (A, id) => A.secciones.find((s) => s._id === id) || null;
export const matDe = (A, id) => A.materias.find((m) => m._id === id) || null;
export const aulaDe = (A, id) => A.aulas.find((a) => a._id === id) || null;
export const bloqueDe = (A, id) => A.bloques_horario.find((b) => b._id === id) || null;
export const cargaDe = (A, id) => A.carga.find((c) => c._id === id) || null;
export const nombreSeccion = (A, id) => secNombre(secDe(A, id));
export const textoBloque = (A, id) => nombreBloque(bloqueDe(A, id));
export const docenteDeCarga = (A, ca) => (ca ? A.docentes.find((d) => d._id === ca.docente) || null : null);

// Etiqueta de color de una materia (el color lo elige el Director; el esquema solo admite #rrggbb).
export function chipMateria(m) {
  if (!m) return '<span class="tag">—</span>';
  return `<span class="mchip" style="background:${esc(m.color || '#2a78d6')}">${esc(m.abreviatura || m.nombre)}</span>`;
}
export const turnoCorto = (t) => (t === 'Matutino' ? 'Mat.' : 'Vesp.');
