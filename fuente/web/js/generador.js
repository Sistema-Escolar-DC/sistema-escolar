// Generador automático de horarios. Función pura: no toca datos, solo propone las clases que faltan.
// Método: se coloca primero lo más difícil (la hora con menos franjas posibles), se reparte cada materia en días distintos
// y, si una hora no cabe, se intenta mover una clase ya colocada para hacerle espacio. Se prueban varias semillas y se
// queda la mejor propuesta. Nunca mueve clases ya guardadas ni crea choques de docente, sección, aula o disponibilidad.
import { DIAS_CLASE, solapan, dentroDeHorario, bloquesDelTurno } from './compartido/reglas-academico.js';
import { plazasDe } from './compartido/reglas-personal.js';

const vivas = (l) => (l || []).filter((x) => !x._del);

function rng(semilla) {
  let a = semilla >>> 0;
  return () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}

export function generarHorario({ carga, clases, secciones, bloques, noDisp, plazas, docentes, cfg, semilla = 1, intentos = 30, cargaIds }) {
  const B = new Map(vivas(bloques).map((b) => [b._id, b]));
  const S = new Map(vivas(secciones).map((s) => [s._id, s]));
  const C = new Map(vivas(carga).map((c) => [c._id, c]));
  const nombreDoc = (id) => ((vivas(docentes).find((d) => d._id === id)) || {}).nombre || 'el docente';

  // clases ya existentes
  const fijas = vivas(clases).filter((c) => C.has(c.carga) && B.has(c.bloque));
  const usadas = {};
  for (const c of fijas) usadas[c.carga] = (usadas[c.carga] || 0) + 1;

  const pendientes = [];
  for (const ca of C.values()) {
    if (cargaIds && !cargaIds.includes(ca._id)) continue;
    const falta = (ca.horas || 0) - (usadas[ca._id] || 0);
    if (falta > 0 && S.has(ca.seccion)) pendientes.push({ ca, falta });
  }
  const plazaDe = (docente, turno) => plazasDe(plazas, docente, true).find((p) => p.turno === turno);
  const noDispDe = {};
  for (const x of vivas(noDisp)) (noDispDe[x.docente + '|' + x.dia] = noDispDe[x.docente + '|' + x.dia] || []).push(B.get(x.bloque));

  const intento = (sem) => {
    const azar = rng(sem);
    const ocSec = new Map(), ocDoc = new Map(), ocAula = new Map(), nuevas = [];
    const lista = (m, k) => { let l = m.get(k); if (!l) { l = []; m.set(k, l); } return l; };
    const colocar = (c) => {
      const b = B.get(c.bloque), ca = C.get(c.carga), s = S.get(c.seccion);
      lista(ocSec, c.seccion + '|' + c.dia).push({ b, c }); lista(ocDoc, ca.docente + '|' + c.dia).push({ b, c });
      const aula = c.aula || (s && s.aula); if (aula) lista(ocAula, aula + '|' + c.dia).push({ b, c });
    };
    const quitar = (c) => {
      const ca = C.get(c.carga), s = S.get(c.seccion), aula = c.aula || (s && s.aula);
      for (const [m, k] of [[ocSec, c.seccion + '|' + c.dia], [ocDoc, ca.docente + '|' + c.dia], [ocAula, aula + '|' + c.dia]]) { const l = m.get(k); if (l) { const i = l.findIndex((x) => x.c === c); if (i >= 0) l.splice(i, 1); } }
    };
    for (const c of fijas) colocar({ seccion: c.seccion, dia: c.dia, bloque: c.bloque, carga: c.carga, aula: c.aula });

    // ¿por qué no cabe esta hora en (dia, bloque)? '' = cabe
    const razon = (ca, dia, b, ignorar) => {
      const s = S.get(ca.seccion);
      const choca = (m, k) => (m.get(k) || []).some((x) => x.c !== ignorar && solapan(x.b, b));
      if (choca(ocSec, ca.seccion + '|' + dia)) return 'sección ocupada';
      if (choca(ocDoc, ca.docente + '|' + dia)) return 'docente ocupado';
      if ((noDispDe[ca.docente + '|' + dia] || []).some((x) => solapan(x, b))) return 'docente no disponible';
      const pl = plazaDe(ca.docente, b.turno);
      if (!pl) return 'sin plaza en el turno';
      if (!dentroDeHorario(pl, cfg, dia, b)) return 'fuera de su horario de trabajo';
      if (s && s.aula && choca(ocAula, s.aula + '|' + dia)) return 'aula ocupada';
      return '';
    };
    const costo = (ca, dia, b) => {
      let k = azar() * 0.9 + b.numero * 0.12;                                       // un poco de preferencia por las primeras horas
      const delDia = (ocSec.get(ca.seccion + '|' + dia) || []);
      k += delDia.filter((x) => x.c.carga === ca._id).length * 12;                   // misma materia el mismo día
      k += delDia.length * 0.8;                                                      // sección con el día cargado
      const dd = ocDoc.get(ca.docente + '|' + dia) || [];
      k += dd.length * 0.7;
      if (dd.length && !dd.some((x) => Math.abs(x.b.numero - b.numero) === 1)) k += 1.5;   // docente con huecos
      return k;
    };
    const opciones = (ca, ignorar) => {
      const s = S.get(ca.seccion), out = [];
      for (const b of bloquesDelTurno(vivas(bloques), s.turno, true)) for (const dia of DIAS_CLASE) if (!razon(ca, dia, b, ignorar)) out.push({ dia, b });
      return out;
    };

    const unidades = [];
    for (const p of pendientes) for (let i = 0; i < p.falta; i++) unidades.push({ ca: p.ca });
    const sinColocar = new Map();
    const motivos = (ca) => {
      const cuenta = {};
      for (const b of bloquesDelTurno(vivas(bloques), S.get(ca.seccion).turno, true)) for (const dia of DIAS_CLASE) { const r = razon(ca, dia, b); if (r) cuenta[r] = (cuenta[r] || 0) + 1; }
      return Object.keys(cuenta).sort((a, b) => cuenta[b] - cuenta[a]);
    };
    let costoTotal = 0;
    while (unidades.length) {
      // la más restringida primero
      let mejor = -1, mejorN = Infinity, mejorOps = null;
      for (let i = 0; i < unidades.length; i++) {
        const ops = opciones(unidades[i].ca), n = ops.length - azar() * 0.01;
        if (n < mejorN) { mejor = i; mejorN = n; mejorOps = ops; if (ops.length === 0) break; }
      }
      const u = unidades.splice(mejor, 1)[0], ca = u.ca;
      if (mejorOps.length) {
        let el = null, ec = Infinity;
        for (const o of mejorOps) { const k = costo(ca, o.dia, o.b); if (k < ec) { ec = k; el = o; } }
        const c = { seccion: ca.seccion, dia: el.dia, bloque: el.b._id, carga: ca._id, aula: (S.get(ca.seccion) || {}).aula || '' };
        colocar(c); nuevas.push(c); costoTotal += ec;
        continue;
      }
      // reparación: mover una clase generada que estorba a otra franja libre para ella
      let hecho = false;
      const s = S.get(ca.seccion);
      outer: for (const b of bloquesDelTurno(vivas(bloques), s.turno, true)) for (const dia of DIAS_CLASE) {
        const estorbos = nuevas.filter((c) => c.dia === dia && solapan(B.get(c.bloque), b) && (c.seccion === ca.seccion || C.get(c.carga).docente === ca.docente));
        if (estorbos.length !== 1) continue;
        const x = estorbos[0], cx = C.get(x.carga);
        quitar(x);
        if (!razon(ca, dia, b)) {
          const alt = opciones(cx).filter((o) => !(o.dia === dia && o.b._id === b._id));
          // la hora que se movió debe encontrar otro sitio que no choque con la nueva
          const nuevoC = { seccion: ca.seccion, dia, bloque: b._id, carga: ca._id, aula: s.aula || '' };
          colocar(nuevoC);
          const viable = alt.filter((o) => !razon(cx, o.dia, o.b));
          if (viable.length) {
            const el = viable[Math.floor(azar() * viable.length)];
            x.dia = el.dia; x.bloque = el.b._id; colocar(x); nuevas.push(nuevoC); hecho = true; break outer;
          }
          quitar(nuevoC);
        }
        colocar(x);
      }
      if (!hecho) { const r = sinColocar.get(ca._id) || { carga: ca, faltan: 0, motivos: motivos(ca) }; r.faltan++; sinColocar.set(ca._id, r); }
    }
    return { nuevas, sinColocar: [...sinColocar.values()], faltan: [...sinColocar.values()].reduce((a, x) => a + x.faltan, 0), costo: costoTotal };
  };

  let mejor = null;
  for (let i = 0; i < intentos; i++) {
    const r = intento(semilla + i * 7919);
    if (!mejor || r.faltan < mejor.faltan || (r.faltan === mejor.faltan && r.costo < mejor.costo)) mejor = r;
    if (mejor.faltan === 0 && i >= 4) break;
  }
  const r = mejor || { nuevas: [], sinColocar: [], faltan: 0, costo: 0 };
  return { nuevas: r.nuevas, sinColocar: r.sinColocar.map((x) => ({ carga: x.carga._id, docente: nombreDoc(x.carga.docente), faltan: x.faltan, motivos: x.motivos })), pendientes: pendientes.reduce((a, p) => a + p.falta, 0) };
}
