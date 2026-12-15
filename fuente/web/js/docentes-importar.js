// Plantilla de Excel de docentes y su lectura: funciones puras (sin pantalla) para poder probarlas.
// La plantilla tiene tres hojas: INSTRUCCIONES, DOCENTES (una fila por docente) y HORARIOS (solo para quien tiene horario propio).
import { validarTelefono, validarCorreo } from './contacto.js';
import { normalizar, normalizarHorario, esFecha } from './compartido/comun.js';
import { NOMBRAMIENTOS, PARTIDAS, TURNOS, plazasDe } from './compartido/reglas-personal.js';
import { ESTILO_XLSX as E } from './xlsx.js';

const TURNO_TXT = { Matutino: 'MATUTINO', Vespertino: 'VESPERTINO' };
const DIAS_SUGERIDOS = ['LUNES A VIERNES', 'LUNES A JUEVES', 'MARTES A VIERNES', 'LUNES MIÉRCOLES Y VIERNES', 'MARTES Y JUEVES', 'LUNES Y MIÉRCOLES', 'SÁBADO'];
const NOMBRE_DIA = ['', 'LUNES', 'MARTES', 'MIÉRCOLES', 'JUEVES', 'VIERNES', 'SÁBADO'];

export const COLUMNAS = [
  { k: 'nip', t: 'NIP', ancho: 12, req: 1, tipo: 'texto', ej: '0123456', ayuda: 'Código de empleado. Se guarda como texto: escriba los ceros iniciales.' },
  { k: 'dui', t: 'DUI (SIN GUION)', ancho: 14, tipo: 'texto', ej: '012345678', ayuda: 'Los 9 números, sin guion. El sistema pone el guion. Solo lo ven Director y Contador.' },
  { k: 'apellidos', t: 'APELLIDOS', ancho: 26, req: 1, ej: 'Pérez de López', ayuda: 'Apellidos completos.' },
  { k: 'nombres', t: 'NOMBRES', ancho: 24, req: 1, ej: 'Ana María', ayuda: 'Nombres completos.' },
  { k: 'turno', t: 'TURNO', ancho: 14, req: 1, tipo: 'lista', lista: ['MATUTINO', 'VESPERTINO', 'AMBOS'], ej: 'MATUTINO', ayuda: 'Elija de la lista. AMBOS si trabaja en los dos turnos.', aviso: 'Elija MATUTINO, VESPERTINO o AMBOS' },
  { k: 'fpM', t: 'FORMA DE PAGO MATUTINO', ancho: 13, tipo: 'lista', lista: PARTIDAS, ej: 'SB', ayuda: 'SB sueldo base · SS sobresueldo · HC hora clase · INT interino. Solo si trabaja en matutino.', aviso: 'Elija SB, SS, HC o INT' },
  { k: 'fpV', t: 'FORMA DE PAGO VESPERTINO', ancho: 13, tipo: 'lista', lista: PARTIDAS, ej: 'SS', ayuda: 'Solo si trabaja en vespertino.', aviso: 'Elija SB, SS, HC o INT' },
  { k: 'jM', t: 'JORNADA MATUTINO (HORAS)', ancho: 12, tipo: 'num', min: 0.5, max: 12, aviso: 'Número de horas entre 0.5 y 12', ej: '5', ayuda: 'Horas que equivalen a 1 día de permiso en ese turno. Vacío = lo que diga Configuración.' },
  { k: 'jV', t: 'JORNADA VESPERTINO (HORAS)', ancho: 12, tipo: 'num', min: 0.5, max: 12, aviso: 'Número de horas entre 0.5 y 12', ej: '2', ayuda: 'Ej. 2 si solo cubre 2 horas diarias por la tarde.' },
  { k: 'nombramiento', t: 'TIPO DE NOMBRAMIENTO', ancho: 20, tipo: 'lista', lista: NOMBRAMIENTOS, ej: 'Propietario (planta)', ayuda: 'Elija de la lista.', aviso: 'Elija una opción de la lista' },
  { k: 'vigencia', t: 'VIGENTE HASTA', ancho: 13, tipo: 'fecha', ej: '31/12/2027', ayuda: 'Solo interinos o contratos. El sistema avisa antes de que venza.' },
  { k: 'sustituye', t: 'SUSTITUYE A', ancho: 22, ej: '', ayuda: 'Nombre del docente al que cubre (interinos).' },
  { k: 'cargo', t: 'CARGO / ESPECIALIDAD / GRADOS', ancho: 30, ej: '2.º A · Lenguaje', ayuda: 'Texto libre.' },
  { k: 'telefono', t: 'TELÉFONO PRINCIPAL', ancho: 15, tipo: 'texto', ej: '71234567', ayuda: 'Los 8 números, sin +503 ni guion (se ve 7123-4567). Debe empezar con 2, 6 o 7.' },
  { k: 'telefono2', t: 'TELÉFONO 2 (OPCIONAL)', ancho: 15, tipo: 'texto', ej: '22223333', ayuda: 'Opcional. Mismo formato.' },
  { k: 'correo', t: 'CORREO PRINCIPAL', ancho: 32, tipo: 'texto', ej: 'nombre@ejemplo.edu.sv', ayuda: 'A este correo se envían los expedientes.' },
  { k: 'correo2', t: 'CORREO 2 (OPCIONAL)', ancho: 30, tipo: 'texto', ej: '', ayuda: 'Opcional.' },
  { k: 'ingreso', t: 'FECHA DE INGRESO', ancho: 13, tipo: 'fecha', ej: '15/01/2020', ayuda: 'Opcional.' },
  { k: 'estado', t: 'ESTADO', ancho: 11, tipo: 'lista', lista: ['ACTIVO', 'INACTIVO'], ej: 'ACTIVO', ayuda: 'INACTIVO para deshabilitar (conserva su historial). Vacío = ACTIVO.', aviso: 'Elija ACTIVO o INACTIVO' },
  { k: 'notas', t: 'NOTAS', ancho: 30, ej: '', ayuda: 'Opcional.' },
];

export const COLUMNAS_HORARIO = [
  { k: 'nip', t: 'NIP', ancho: 11, tipo: 'texto', gris: 1, formula: 'IF(DOCENTES!A{r}="","",DOCENTES!A{r})' },
  { k: 'docente', t: 'DOCENTE', ancho: 32, gris: 1, formula: 'IF(DOCENTES!C{r}&DOCENTES!D{r}="","",DOCENTES!D{r}&" "&DOCENTES!C{r})' },
  { k: 'tdoc', t: 'TURNO DEL DOCENTE', ancho: 12, gris: 1, formula: 'IF(DOCENTES!E{r}="","",DOCENTES!E{r})' },
  { k: 'turno', t: 'TURNO DEL HORARIO', ancho: 13, tipo: 'lista', lista: ['MATUTINO', 'VESPERTINO'], aviso: 'Elija MATUTINO o VESPERTINO' },
  { k: 'dias', t: 'DÍAS QUE LABORA', ancho: 28, tipo: 'lista', lista: DIAS_SUGERIDOS, suave: 1 },
  { k: 'e1', t: 'ENTRADA', ancho: 10, tipo: 'hora' }, { k: 's1', t: 'SALIDA', ancho: 10, tipo: 'hora' },
  { k: 'e2', t: 'ENTRADA 2', ancho: 10, tipo: 'hora' }, { k: 's2', t: 'SALIDA 2', ancho: 10, tipo: 'hora' },
  { k: 'dias2', t: 'OTROS DÍAS (CON OTRO HORARIO)', ancho: 24, tipo: 'lista', lista: DIAS_SUGERIDOS, suave: 1 },
  { k: 'e3', t: 'ENTRADA (OTROS DÍAS)', ancho: 11, tipo: 'hora' }, { k: 's3', t: 'SALIDA (OTROS DÍAS)', ancho: 11, tipo: 'hora' },
  { k: 'obs', t: 'NOTA (NO SE IMPORTA)', ancho: 24 },
];

// ---------------------------------------------------------------- nombres y días
const PARTICULAS = new Set(['de', 'del', 'la', 'las', 'los', 'y', 'san', 'santa']);
// "Ana María Pérez de López" → { nombres: 'Ana María', apellidos: 'Pérez de López' } (solo para rellenar la plantilla; se puede corregir a mano)
export function partirNombre(nombre) {
  const w = String(nombre || '').trim().split(/\s+/).filter(Boolean);
  const unidades = [];
  for (let i = 0; i < w.length; i++) {
    let u = w[i];
    while (PARTICULAS.has(normalizar(w[i])) && i < w.length - 1) { i++; u += ' ' + w[i]; }
    unidades.push(u);
  }
  if (unidades.length <= 1) return { nombres: unidades[0] || '', apellidos: '' };
  if (unidades.length === 2) return { nombres: unidades[0], apellidos: unidades[1] };
  return { nombres: unidades.slice(0, -2).join(' '), apellidos: unidades.slice(-2).join(' ') };
}

const DIA_NUM = { lunes: 1, lun: 1, l: 1, martes: 2, mar: 2, miercoles: 3, mie: 3, mi: 3, x: 3, jueves: 4, jue: 4, j: 4, viernes: 5, vie: 5, v: 5, sabado: 6, sab: 6, s: 6 };
// "LUNES A VIERNES", "MARTES Y JUEVES", "L-V", "lun, mié, vie" → [1..6]; null si no se entiende; [] si está vacío.
export function diasDe(v) {
  const s = normalizar(v).replace(/\./g, ' ').replace(/\s+/g, ' ').trim();
  if (!s) return [];
  const rg = s.match(/^([a-z]+)\s*(?:a|al|-|hasta)\s*([a-z]+)$/);
  if (rg && DIA_NUM[rg[1]] && DIA_NUM[rg[2]] && DIA_NUM[rg[1]] < DIA_NUM[rg[2]]) { const o = []; for (let w = DIA_NUM[rg[1]]; w <= DIA_NUM[rg[2]]; w++) o.push(w); return o; }
  const o = [];
  for (const t of s.split(/\s*(?:,|;|\/|\s+y\s+|\s+)\s*/).filter(Boolean)) { if (!DIA_NUM[t]) return null; if (!o.includes(DIA_NUM[t])) o.push(DIA_NUM[t]); }
  return o.sort();
}
export function diasTexto(ws) {
  ws = ws.slice().sort();
  if (ws.length >= 3 && ws.every((w, i) => !i || w === ws[i - 1] + 1)) return NOMBRE_DIA[ws[0]] + ' A ' + NOMBRE_DIA[ws[ws.length - 1]];
  const n = ws.map((w) => NOMBRE_DIA[w]);
  return n.length > 1 ? n.slice(0, -1).join(', ') + ' Y ' + n[n.length - 1] : n[0];
}

// ---------------------------------------------------------------- valores de celda
const pad2 = (n) => String(n).padStart(2, '0');
const texto = (v) => (v === null || v === undefined ? '' : String(v).replace(/\s+/g, ' ').trim());
export function nipDe(v) {
  if (v === null || v === undefined || v === '') return '';
  const s = typeof v === 'number' ? String(Math.round(v)) : String(v).trim().replace(/\.0$/, '').replace(/\s+/g, '');
  return /^\d+$/.test(s) && s.length < 7 ? s.padStart(7, '0') : s.toUpperCase();
}
// '' si está vacío, null si no es un DUI, 'ddddddddd-d' si es válido
export function duiDe(v) {
  const s = texto(v).replace(/[\s-]/g, '');
  if (!s) return '';
  if (!/^\d{1,9}$/.test(s)) return null;
  const p = s.padStart(9, '0');
  return p.slice(0, 8) + '-' + p[8];
}
// { iso } | { mal: texto } | null (vacío)
export function fechaDe(v) {
  if (v === null || v === undefined || v === '') return null;
  const s = String(v).trim();
  if (esFecha(s)) return { iso: s };
  const m = s.match(/^(\d{1,2})\s*[/\-.]\s*(\d{1,2})\s*[/\-.]\s*(\d{4})$/);
  if (m) { const iso = `${m[3]}-${pad2(m[2])}-${pad2(m[1])}`; return esFecha(iso) ? { iso } : { mal: s }; }
  return { mal: s };
}
// '' si está vacío, null si no es una hora, 'HH:MM' si es válida
export function horaDe(v) {
  if (v === null || v === undefined || v === '') return '';
  if (typeof v === 'number') { if (v < 0 || v >= 1) return null; const m = Math.round(v * 1440); return pad2(Math.floor(m / 60)) + ':' + pad2(m % 60); }
  const m = String(v).trim().match(/^(\d{1,2})\s*[:.]\s*(\d{2})\s*([ap])?\.?\s*m?\.?$/i);
  if (!m) return null;
  let h = Number(m[1]); const mi = Number(m[2]);
  if (m[3]) { if (h < 1 || h > 12) return null; h = (h % 12) + (m[3].toLowerCase() === 'p' ? 12 : 0); }
  return h < 24 && mi < 60 ? pad2(h) + ':' + pad2(mi) : null;
}
const turnosDe = (v) => { const s = normalizar(v); if (!s) return null; if (s.includes('ambos') || s.includes('jornada completa')) return TURNOS.slice(); if (s.startsWith('mat')) return ['Matutino']; if (s.startsWith('ves')) return ['Vespertino']; return undefined; };
const partidaDe = (v) => { const s = String(v || '').trim().toUpperCase(); return PARTIDAS.includes(s) ? s : ''; };
const horasDe = (v) => { const x = parseFloat(String(v === null || v === undefined ? '' : v).replace(',', '.')); return x >= 0.5 && x <= 12 ? x : ''; };
function nombramientoDe(v) {
  const s = normalizar(v);
  if (!s) return '';
  if (s.includes('propiet') || s.includes('planta')) return NOMBRAMIENTOS[0];
  return NOMBRAMIENTOS.find((n) => normalizar(n) === s || normalizar(n).startsWith(s)) || undefined;
}
const titulo = (s) => String(s || '').toLowerCase().replace(/\s+/g, ' ').trim().replace(/(^|\s)(\S)/g, (m, a, b) => a + b.toUpperCase());
const comoEstaOTitulo = (s) => (s && s === s.toUpperCase() ? titulo(s) : s);

// ---------------------------------------------------------------- plantilla (descarga)
// Filas actuales del sistema para "plantilla con los docentes", útil para corregir datos en bloque y volver a importar.
export function filasPlantilla({ docentes, plazas, expedientes, cfg }) {
  const dui = new Map((expedientes || []).filter((e) => !e._del).map((e) => [e.docente, e.dui || '']));
  const filas = [], horarios = [];
  for (const d of (docentes || []).filter((x) => !x._del).sort((a, b) => String(a.nombre).localeCompare(String(b.nombre), 'es'))) {
    const act = plazasDe(plazas, d._id, true), todas = plazasDe(plazas, d._id, false);
    const pl = act.length ? act : todas;
    const por = (t) => pl.find((p) => p.turno === t);
    const nom = partirNombre(d.nombre);
    const turno = pl.length > 1 ? 'AMBOS' : pl.length === 1 ? TURNO_TXT[pl[0].turno] : '';
    const f = {
      nip: d.nip, dui: String(dui.get(d._id) || '').replace(/-/g, ''), apellidos: nom.apellidos, nombres: nom.nombres, turno,
      fpM: por('Matutino') ? por('Matutino').forma_pago : '', fpV: por('Vespertino') ? por('Vespertino').forma_pago : '',
      jM: por('Matutino') ? por('Matutino').jornada_min / 60 : '', jV: por('Vespertino') ? por('Vespertino').jornada_min / 60 : '',
      nombramiento: d.nombramiento || '', vigencia: d.vigencia || '', sustituye: d.sustituye || '', cargo: d.cargo || '',
      telefono: d.telefono || '', telefono2: d.telefono2 || '', correo: d.correo || '', correo2: d.correo2 || '', ingreso: d.ingreso || '',
      estado: d.estado === 'Inactivo' ? 'INACTIVO' : 'ACTIVO', notas: d.notas || '',
    };
    const i = filas.push(f) - 1;
    const hp = pl.find((p) => p.horario);
    if (hp) {
      let dias = {};
      try { dias = JSON.parse(hp.horario); } catch { dias = {}; }
      const grupos = {};
      for (const w of Object.keys(dias)) (grupos[JSON.stringify(dias[w])] = grupos[JSON.stringify(dias[w])] || []).push(Number(w));
      const L = Object.entries(grupos).sort((a, b) => b[1].length - a[1].length);
      if (L.length) {
        const b1 = JSON.parse(L[0][0]);
        const h = { fila: i, turno: pl.length > 1 ? TURNO_TXT[hp.turno] : '', dias: diasTexto(L[0][1]), e1: b1[0][0], s1: b1[0][1], e2: b1[1] ? b1[1][0] : '', s2: b1[1] ? b1[1][1] : '' };
        if (L[1]) { const b2 = JSON.parse(L[1][0]); h.dias2 = diasTexto(L[1][1]); h.e3 = b2[0][0]; h.s3 = b2[0][1]; }
        if (L.length > 2 || (L[1] && JSON.parse(L[1][0]).length > 1)) h.obs = 'Tiene más variantes: ajústelas en el sistema';
        horarios.push(h);
      }
    }
  }
  return { filas, horarios };
}

const FILAS_LIBRES = 400;
export function libroPlantilla({ escuela, filas = [], horarios = [], anio }) {
  const pasos = [
    '1. Llene una fila por docente en la hoja DOCENTES (no cambie los encabezados ni el nombre de las hojas).',
    '2. Use las listas desplegables donde las haya. NIP, DUI y teléfonos son texto: escriba los ceros iniciales.',
    '3. Hoja HORARIOS: solo para quien NO trabaja el turno completo de lunes a viernes. Cada fila corresponde al docente de la misma fila de la hoja DOCENTES. Déjela vacía para el resto.',
    '4. Guarde el archivo y súbalo en Docentes → Importar Excel. Antes de guardar nada verá un resumen de lo que se va a crear o cambiar.',
    '5. Si el NIP (o el DUI, o el nombre) ya existe, se actualizan sus datos; los campos vacíos del archivo no borran lo que ya hay.',
    '6. Importar nunca elimina docentes ni quita turnos: para eso use las pantallas del sistema.',
  ];
  const instr = []; const fus = [];
  let r = 0;
  const lin = (cels, merge) => { r++; instr.push(cels); if (merge) fus.push(`A${r}:D${r}`); };
  lin([{ t: `PLANTILLA DE DOCENTES — ${escuela || 'Centro escolar'}${anio ? ' — ' + anio : ''}`, e: E.titulo }], true);
  lin([], false);
  for (const p of pasos) lin([{ t: p, e: E.ajustar }], true);
  lin([], false);
  lin(['Columna', '¿Obligatoria?', 'Qué escribir', 'Ejemplo (inventado)'].map((t) => ({ t, e: E.cabTabla })), false);
  for (const c of COLUMNAS) lin([{ t: c.t, e: E.ajustar }, { t: c.req ? 'Sí' : 'No', e: E.ajustar }, { t: c.ayuda + (c.lista ? ' Opciones: ' + c.lista.join(', ') + '.' : ''), e: E.ajustar }, { t: c.ej || '', e: E.ajustar }], false);
  lin([], false);
  lin([{ t: 'Hoja HORARIOS: en DÍAS QUE LABORA escriba, por ejemplo, LUNES A VIERNES, MARTES Y JUEVES o SÁBADO. Si en otros días tiene otro horario, use OTROS DÍAS. Si deja las horas vacías se usa el horario oficial del turno.', e: E.ajustar }], true);
  const hojaInstr = { nombre: 'INSTRUCCIONES', color: 'FF1C3D8C', anchos: [34, 13, 70, 26], textoLibre: instr, fusionar: fus };
  const celdasDoc = filas.map((f) => COLUMNAS.map((c) => (c.k === 'jM' || c.k === 'jV' ? (f[c.k] === '' ? '' : Number(f[c.k])) : f[c.k])));
  const hojaDoc = { nombre: 'DOCENTES', color: 'FF1D7F4A', congelar: { filas: 1 }, columnas: COLUMNAS, filas: celdasDoc, filasLibres: Math.max(FILAS_LIBRES - filas.length, 50) };
  const filasH = [];
  for (const h of horarios) {
    const f = filas[h.fila], base = COLUMNAS_HORARIO.map((c) => (c.k === 'nip' ? f.nip : c.k === 'docente' ? (f.nombres + ' ' + f.apellidos).trim() : c.k === 'tdoc' ? f.turno : h[c.k] || ''));
    filasH[h.fila] = base;
  }
  const hojaHor = { nombre: 'HORARIOS', color: 'FFA86200', congelar: { filas: 1, columnas: 3 }, columnas: COLUMNAS_HORARIO, filas: filas.map((f, i) => filasH[i] || COLUMNAS_HORARIO.map((c) => (c.k === 'nip' ? f.nip : c.k === 'docente' ? (f.nombres + ' ' + f.apellidos).trim() : c.k === 'tdoc' ? f.turno : ''))), filasLibres: Math.max(FILAS_LIBRES - filas.length, 50) };
  return { hojas: [hojaInstr, hojaDoc, hojaHor] };
}

// ---------------------------------------------------------------- lectura
// Convierte las hojas leídas en registros. Devuelve { registros, horarios, problemas: [{ nivel: 'error'|'aviso', fila, texto }] }.
function filaDeEncabezado(filas, claves) {
  for (let i = 0; i < Math.min(filas.length, 20); i++) {
    const h = (filas[i] || []).map(normalizar);
    if (claves.every((k) => h.some((x) => x === k || x.startsWith(k)))) return i;
  }
  return -1;
}
const indiceCol = (h, etiqueta, alternativas = []) => {
  const e = normalizar(etiqueta);
  let i = h.indexOf(e);
  if (i < 0) for (const a of alternativas) { i = h.findIndex((x) => x.startsWith(a)); if (i >= 0) break; }
  return i;
};

export function leerPlantilla(hojas, cfg) {
  const problemas = [];
  const registros = [], horarios = [];
  const hoja = hojas.find((h) => normalizar(h.nombre) === 'docentes' && filaDeEncabezado(h.filas, ['nip', 'nombres']) >= 0) || hojas.find((h) => filaDeEncabezado(h.filas, ['nip', 'nombres']) >= 0);
  if (!hoja) return { registros, horarios, problemas: [{ nivel: 'error', fila: 0, texto: 'No encontré la hoja DOCENTES con los encabezados NIP, APELLIDOS y NOMBRES. Descargue la plantilla y úsela tal cual.' }] };
  const hi = filaDeEncabezado(hoja.filas, ['nip', 'nombres']);
  const H = hoja.filas[hi].map(normalizar);
  const C = {};
  for (const c of COLUMNAS) C[c.k] = indiceCol(H, c.t, c.k === 'dui' ? ['dui'] : c.k === 'telefono' ? ['telefono'] : c.k === 'correo' ? ['correo'] : []);
  const g = (row, k) => (C[k] >= 0 ? row[C[k]] : '');
  for (let r = hi + 1; r < hoja.filas.length; r++) {
    const row = hoja.filas[r] || [];
    const ap = texto(g(row, 'apellidos')), no = texto(g(row, 'nombres')), nipCrudo = g(row, 'nip');
    if (!ap && !no && (nipCrudo === '' || nipCrudo === undefined)) continue;
    const fila = r + 1, quien = (no + ' ' + ap).trim();
    const p = (nivel, t) => problemas.push({ nivel, fila, texto: (quien ? quien + ': ' : '') + t });
    if (!no || !ap) { p('error', 'faltan nombres o apellidos; se omite la fila.'); continue; }
    const nip = nipDe(nipCrudo);
    if (!nip) { p('error', 'falta el NIP; se omite la fila.'); continue; }
    if (!/^[A-Za-z0-9-]{1,20}$/.test(nip)) { p('error', `NIP «${nip}» no válido (solo letras, números y guion); se omite la fila.`); continue; }
    const turnos = turnosDe(g(row, 'turno'));
    if (turnos === undefined) { p('error', `TURNO «${texto(g(row, 'turno'))}» no válido (use MATUTINO, VESPERTINO o AMBOS); se omite la fila.`); continue; }
    if (!turnos) { p('error', 'falta el TURNO; se omite la fila.'); continue; }
    const dui = duiDe(g(row, 'dui'));
    if (dui === null) p('aviso', `DUI «${texto(g(row, 'dui'))}» no válido; se deja sin DUI.`);
    const fecha = (k) => { const x = fechaDe(g(row, k)); if (x && x.mal) { p('aviso', `fecha «${x.mal}» no válida en ${COLUMNAS.find((c) => c.k === k).t}; se ignora.`); return ''; } return x ? x.iso : ''; };
    const nomb = nombramientoDe(g(row, 'nombramiento'));
    if (nomb === undefined) p('aviso', `tipo de nombramiento «${texto(g(row, 'nombramiento'))}» no reconocido; se ignora.`);
    const contacto = (k, fn, nombre) => {
      const v = texto(g(row, k)); if (!v) return '';
      const x = fn(v);
      if (x.ok) return x.val;
      if (x.fix) { p('aviso', `${nombre} «${v}» se corrigió a «${x.fix}».`); return x.fix; }
      p('aviso', `${nombre} «${v}»: ${x.msg}; se ignora.`); return '';
    };
    const jornada = (k, t) => { const v = g(row, k); if (v === '' || v === undefined) return ''; const x = horasDe(v); if (x === '') p('aviso', `jornada ${t} «${texto(v)}» fuera de 0.5–12 horas; se ignora.`); return x; };
    registros.push({
      fila, nip, dui: dui || '', apellidos: comoEstaOTitulo(ap), nombres: comoEstaOTitulo(no), turnos,
      fp: { Matutino: partidaDe(g(row, 'fpM')), Vespertino: partidaDe(g(row, 'fpV')) },
      jornada: { Matutino: jornada('jM', 'matutina'), Vespertino: jornada('jV', 'vespertina') },
      nombramiento: nomb || '', vigencia: fecha('vigencia'), sustituye: texto(g(row, 'sustituye')), cargo: texto(g(row, 'cargo')),
      telefono: contacto('telefono', validarTelefono, 'Teléfono principal'), telefono2: contacto('telefono2', validarTelefono, 'Teléfono 2'),
      correo: contacto('correo', validarCorreo, 'Correo principal'), correo2: contacto('correo2', validarCorreo, 'Correo 2'),
      ingreso: fecha('ingreso'), inactivo: normalizar(texto(g(row, 'estado'))) === 'inactivo', notas: texto(g(row, 'notas')),
    });
  }
  // hoja de horarios
  const hh = hojas.find((h) => filaDeEncabezado(h.filas, ['dias que labora', 'entrada']) >= 0);
  if (hh) {
    const hi2 = filaDeEncabezado(hh.filas, ['dias que labora', 'entrada']);
    const T = hh.filas[hi2].map(normalizar);
    const ix = (e, alt) => indiceCol(T, e, alt || []);
    const K = { nip: ix('nip'), tu: ix('turno del horario'), di: ix('dias que labora'), e1: ix('entrada'), s1: ix('salida'), e2: ix('entrada 2'), s2: ix('salida 2'), d2: ix('otros dias (con otro horario)', ['otros dias']), e3: ix('entrada (otros dias)'), s3: ix('salida (otros dias)') };
    for (let r = hi2 + 1; r < hh.filas.length; r++) {
      const row = hh.filas[r] || [];
      const dias = texto(row[K.di]), dias2 = K.d2 >= 0 ? texto(row[K.d2]) : '';
      if (!dias && !dias2) continue;
      const fila = r + 1, nip = nipDe(row[K.nip]);
      const p = (nivel, t) => problemas.push({ nivel, fila, texto: `Horarios, fila ${fila}${nip ? ' (NIP ' + nip + ')' : ''}: ${t}` });
      if (!nip) { p('error', 'no hay docente en esa fila (la hoja HORARIOS toma el NIP de la hoja DOCENTES); se omite.'); continue; }
      const doc = registros.find((x) => x.nip === nip);
      let ts = turnosDe(texto(row[K.tu]));
      if (!ts || ts.length !== 1) { if (doc && doc.turnos.length === 1) ts = doc.turnos; else { p('error', 'el docente es de AMBOS turnos: indique a cuál corresponde en TURNO DEL HORARIO; se omite.'); continue; } }
      const t = ts[0], tc = (cfg && cfg.turnos && cfg.turnos[t]) || { entrada: '07:00', salida: '12:00' };
      const grupo = (txt, pares) => {
        const W = diasDe(txt);
        if (W === null) { p('aviso', `no se entienden los días «${txt}» (ej. LUNES A VIERNES, MARTES Y JUEVES); se omite ese grupo.`); return; }
        const B = pares.map(([a, b]) => [horaDe(row[K[a]]), horaDe(row[K[b]])]);
        if (B.some((x) => x[0] === null || x[1] === null)) { p('aviso', 'hora no válida (use 13:00); se omite ese grupo.'); return; }
        if (!B[0][0]) B[0][0] = tc.entrada;
        if (!B[0][1]) B[0][1] = tc.salida;
        const ok = B.filter((x) => x[0] && x[1] && x[1] > x[0]);
        if (!ok.length) { p('aviso', 'la salida es antes de la entrada; se omite ese grupo.'); return; }
        for (const w of W) horarios.push({ nip, turno: t, w, bloques: ok, fila });
      };
      if (dias) grupo(dias, [['e1', 's1'], ['e2', 's2']]);
      if (dias2) grupo(dias2, [['e3', 's3']]);
    }
  }
  return { registros, horarios, problemas };
}

// ---------------------------------------------------------------- cruce con lo que ya hay en el sistema
// sistema: { docentes, plazas, expedientes }. Devuelve { items, resumen, problemas } (problemas nuevos del cruce).
export function cruzar({ registros, horarios, sistema, cfg, puedeDui }) {
  const problemas = [];
  const vivos = (l) => (l || []).filter((x) => !x._del);
  const docs = vivos(sistema.docentes), exps = vivos(sistema.expedientes);
  const porNip = new Map(docs.map((d) => [normalizar(d.nip), d]));
  const duiDe_ = new Map(exps.filter((e) => e.dui).map((e) => [e.dui, e.docente]));
  const porNombre = new Map(docs.map((d) => [normalizar(d.nombre), d]));
  const expDe = (id) => exps.find((e) => e.docente === id) || null;
  const items = [], vistos = new Set(), duisNuevos = new Map();
  const H = new Map();
  for (const h of horarios) { const k = h.nip + '|' + h.turno; const o = H.get(k) || {}; o[h.w] = h.bloques; H.set(k, o); }

  for (const u of registros) {
    const nombre = (u.nombres + ' ' + u.apellidos).replace(/\s+/g, ' ').trim();
    const clave = normalizar(u.nip);
    const p = (nivel, t) => problemas.push({ nivel, fila: u.fila, texto: `${nombre}: ${t}` });
    if (vistos.has(clave)) { p('error', `el NIP ${u.nip} está repetido en el archivo (fila ${u.fila}); se omite esta fila.`); continue; }
    vistos.add(clave);
    let ex = porNip.get(clave) || (u.dui && duiDe_.has(u.dui) ? docs.find((d) => d._id === duiDe_.get(u.dui)) : null) || porNombre.get(normalizar(nombre)) || null;
    let dui = u.dui;
    if (dui) {
      const dueño = duiDe_.get(dui);
      if (dueño && (!ex || dueño !== ex._id)) { const o = docs.find((d) => d._id === dueño); p('aviso', `el DUI ${dui} ya pertenece a ${o ? o.nombre : 'otro docente'}; se deja sin DUI.`); dui = ''; }
      else if (duisNuevos.has(dui)) { p('aviso', `el DUI ${dui} está repetido en el archivo; se deja sin DUI.`); dui = ''; }
      else duisNuevos.set(dui, nombre);
    }
    if (dui && !puedeDui) { p('aviso', 'su rol no puede guardar el DUI; se omite.'); dui = ''; }
    const cambios = [], datos = {};
    const poner = (k, v, etiqueta) => { if (v === '' || v === undefined) return; if (!ex || String(ex[k] || '') !== String(v)) { datos[k] = v; if (ex) cambios.push(etiqueta); } };
    poner('nombre', nombre, 'nombre'); poner('nip', u.nip, 'NIP');
    poner('nombramiento', u.nombramiento, 'nombramiento'); poner('vigencia', u.vigencia, 'vigencia'); poner('sustituye', u.sustituye, 'sustituye a');
    poner('cargo', u.cargo, 'cargo'); poner('telefono', u.telefono, 'teléfono'); poner('telefono2', u.telefono2, 'teléfono 2');
    poner('correo', u.correo, 'correo'); poner('correo2', u.correo2, 'correo 2'); poner('ingreso', u.ingreso, 'fecha de ingreso'); poner('notas', u.notas, 'notas');
    if (!ex && !datos.nombramiento) datos.nombramiento = NOMBRAMIENTOS[0];
    const estado = u.inactivo ? 'Inactivo' : 'Activo';
    if (!ex) { datos.estado = estado; if (u.inactivo) { datos.motivo_estado = 'Marcado INACTIVO en el archivo de importación'; } }
    else if ((ex.estado || 'Activo') !== estado) { datos.estado = estado; datos.motivo_estado = u.inactivo ? 'Marcado INACTIVO en el archivo de importación' : 'Reactivado desde el archivo de importación'; cambios.push(u.inactivo ? 'deshabilitar' : 'reactivar'); }
    const plazas = {};
    for (const t of u.turnos) {
      const actual = ex ? plazasDe(sistema.plazas, ex._id, false).find((q) => q.turno === t) : null;
      const hor = H.get(u.nip + '|' + t);
      let horario = null;
      if (hor) { horario = normalizarHorario(hor); if (horario === null) { p('aviso', `el horario del turno ${t.toLowerCase()} no es válido; se ignora.`); horario = null; } }
      const forma = u.fp[t] || (actual && actual.forma_pago) || 'SB';
      const jm = u.jornada[t] ? Math.round(u.jornada[t] * 60) : actual && actual.jornada_min ? actual.jornada_min : cfg.jornadaMin;
      const nuevo = { forma_pago: forma, jornada_min: jm, estado: 'Activa' };
      if (horario) nuevo.horario = horario; else if (!actual) nuevo.horario = '';
      if (!actual) { plazas[t] = { id: null, datos: nuevo }; if (ex) cambios.push('agregar turno ' + t.toLowerCase()); }
      else {
        const dif = {};
        if (actual.forma_pago !== nuevo.forma_pago) { dif.forma_pago = nuevo.forma_pago; cambios.push('forma de pago ' + t.toLowerCase()); }
        if (actual.jornada_min !== nuevo.jornada_min) { dif.jornada_min = nuevo.jornada_min; cambios.push('jornada ' + t.toLowerCase()); }
        if (nuevo.horario !== undefined && (actual.horario || '') !== nuevo.horario) { dif.horario = nuevo.horario; cambios.push('horario ' + t.toLowerCase()); }
        if (actual.estado === 'Inactiva') { dif.estado = 'Activa'; cambios.push('reactivar turno ' + t.toLowerCase()); }
        if (Object.keys(dif).length) plazas[t] = { id: actual._id, datos: dif };
      }
    }
    let expediente = null;
    if (dui) { const e0 = ex ? expDe(ex._id) : null; if (!e0 || e0.dui !== dui) { expediente = { id: e0 ? e0._id : null, dui }; if (ex) cambios.push('DUI'); } }
    const accion = !ex ? 'nuevo' : cambios.length ? 'actualizar' : 'igual';
    items.push({ accion, fila: u.fila, nombre, nip: u.nip, turnos: u.turnos, cambios: [...new Set(cambios)], docenteId: ex ? ex._id : null, datos, plazas, expediente });
  }
  const resumen = { nuevos: items.filter((i) => i.accion === 'nuevo').length, cambios: items.filter((i) => i.accion === 'actualizar').length, iguales: items.filter((i) => i.accion === 'igual').length };
  return { items, resumen, problemas };
}
