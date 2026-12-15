// Exportación de informes sin dependencias: HTML (vista e impresión), Excel (.xlsx) y PDF.
// Modelo de informe:
//   { titulo, subtitulo, escuela: { nombre, lineas: [] }, orientacion: 'v' | 'h', fecha,
//     bloques: [{ titulo, columnas: [{ t, ancho, alin: 'i'|'d'|'c' }], filas: [[celda…]], total: [celda…], nota }],
//     firmas: [{ cargo, nombre }] }
// Una celda es texto o número. Los números se alinean a la derecha salvo que la columna diga otra cosa.
import { esc } from './util.js';

const esNum = (v) => typeof v === 'number' && Number.isFinite(v);
const texto = (v) => (v === null || v === undefined ? '' : esNum(v) ? String(Math.round(v * 100) / 100).replace('.', ',') : String(v));
const alinDe = (c, v) => c.alin || (esNum(v) ? 'd' : 'i');

// ---------------------------------------------------------------- HTML
export function htmlInforme(m) {
  const enc = `<div class="inf-enc"><div class="inf-esc">${esc((m.escuela && m.escuela.nombre) || '')}</div>${((m.escuela && m.escuela.lineas) || []).filter(Boolean).map((l) => `<div class="inf-l">${esc(l)}</div>`).join('')}
    <h2>${esc(m.titulo)}</h2>${m.subtitulo ? `<div class="inf-sub">${esc(m.subtitulo)}</div>` : ''}</div>`;
  const bloques = m.bloques.map((b) => `${b.titulo ? `<h3 class="inf-bt">${esc(b.titulo)}</h3>` : ''}<table class="inf-t"><thead><tr>${b.columnas.map((c) => `<th class="a${c.alin || 'i'}">${esc(c.t)}</th>`).join('')}</tr></thead><tbody>
    ${b.filas.length ? b.filas.map((f) => `<tr>${b.columnas.map((c, i) => `<td class="a${alinDe(c, f[i])}">${esc(texto(f[i]))}</td>`).join('')}</tr>`).join('') : `<tr><td colspan="${b.columnas.length}" class="ac muted">Sin registros.</td></tr>`}
    ${b.total ? `<tr class="tot">${b.columnas.map((c, i) => `<td class="a${alinDe(c, b.total[i])}">${esc(texto(b.total[i]))}</td>`).join('')}</tr>` : ''}</tbody></table>${b.nota ? `<div class="inf-nota">${esc(b.nota)}</div>` : ''}`).join('');
  const firmas = m.firmas && m.firmas.length ? `<div class="inf-firmas">${m.firmas.map((f) => `<div><div class="lin"></div><b>${esc(f.nombre || '')}</b><div>${esc(f.cargo || '')}</div></div>`).join('')}</div>` : '';
  return `<div class="informe ${m.orientacion === 'h' ? 'h' : ''}">${enc}${bloques}${firmas}${m.fecha ? `<div class="inf-pie">Emitido el ${esc(m.fecha)}</div>` : ''}</div>`;
}

// ---------------------------------------------------------------- ZIP (sin compresión) y XLSX
const TABLA_CRC = (() => { const t = new Uint32Array(256); for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } return t; })();
export function crc32(bytes) { let c = 0xffffffff; for (let i = 0; i < bytes.length; i++) c = TABLA_CRC[(c ^ bytes[i]) & 0xff] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; }

export function crearZip(archivos) {   // [{ nombre, datos: Uint8Array }]
  const enc = new TextEncoder(), partes = [], central = [];
  let pos = 0;
  const u16 = (v) => [v & 255, (v >> 8) & 255], u32 = (v) => [v & 255, (v >>> 8) & 255, (v >>> 16) & 255, (v >>> 24) & 255];
  for (const a of archivos) {
    const nom = enc.encode(a.nombre), crc = crc32(a.datos), n = a.datos.length;
    const loc = new Uint8Array([0x50, 0x4b, 3, 4, ...u16(20), ...u16(0x0800), ...u16(0), ...u16(0), ...u16(0x21), ...u32(crc), ...u32(n), ...u32(n), ...u16(nom.length), ...u16(0)]);
    partes.push(loc, nom, a.datos);
    central.push(new Uint8Array([0x50, 0x4b, 1, 2, ...u16(20), ...u16(20), ...u16(0x0800), ...u16(0), ...u16(0), ...u16(0x21), ...u32(crc), ...u32(n), ...u32(n), ...u16(nom.length), ...u16(0), ...u16(0), ...u16(0), ...u16(0), ...u32(0), ...u32(pos)]), nom);
    pos += loc.length + nom.length + n;
  }
  const tamCentral = central.reduce((s, x) => s + x.length, 0);
  const fin = new Uint8Array([0x50, 0x4b, 5, 6, ...u16(0), ...u16(0), ...u16(archivos.length), ...u16(archivos.length), ...u32(tamCentral), ...u32(pos), ...u16(0)]);
  const todo = [...partes, ...central, fin], out = new Uint8Array(todo.reduce((s, x) => s + x.length, 0));
  let o = 0; for (const x of todo) { out.set(x, o); o += x.length; }
  return out;
}

const xml = (s) => String(s).replace(/[<>&"]/g, (c) => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', '"': '&quot;' }[c])).replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, '');
const colLetra = (i) => { let s = ''; i++; while (i > 0) { const r = (i - 1) % 26; s = String.fromCharCode(65 + r) + s; i = Math.floor((i - 1) / 26); } return s; };
const ESTILOS = { normal: 0, cab: 1, cuerpo: 2, num: 3, titulo: 4, negrita: 5, total: 6, totalNum: 7, centro: 8 };

export function xlsxInforme(m) {
  const filas = [];     // [{ celdas: [{ v, e }], alto? }]
  const merges = [];
  const nc = Math.max(1, ...m.bloques.map((b) => b.columnas.length));
  const fila = (celdas) => { filas.push(celdas); return filas.length; };
  const c = (v, e) => ({ v, e });
  if (m.escuela && m.escuela.nombre) { const r = fila([c(m.escuela.nombre, ESTILOS.titulo)]); merges.push(`A${r}:${colLetra(nc - 1)}${r}`); }
  for (const l of (m.escuela && m.escuela.lineas) || []) if (l) fila([c(l, ESTILOS.normal)]);
  { const r = fila([c(m.titulo, ESTILOS.negrita)]); merges.push(`A${r}:${colLetra(nc - 1)}${r}`); }
  if (m.subtitulo) fila([c(m.subtitulo, ESTILOS.normal)]);
  fila([]);
  const anchos = new Array(nc).fill(10);
  const medir = (i, v) => { const t = texto(v); const w = Math.min(60, Math.max(...t.split('\n').map((x) => x.length)) + 2); if (w > anchos[i]) anchos[i] = w; };
  for (const b of m.bloques) {
    if (b.titulo) fila([c(b.titulo, ESTILOS.negrita)]);
    fila(b.columnas.map((col, i) => { medir(i, col.t); return c(col.t, ESTILOS.cab); }));
    for (const f of b.filas) fila(b.columnas.map((col, i) => { medir(i, f[i]); const a = alinDe(col, f[i]); return c(f[i], a === 'd' && esNum(f[i]) ? ESTILOS.num : a === 'c' ? ESTILOS.centro : ESTILOS.cuerpo); }));
    if (b.total) fila(b.columnas.map((col, i) => c(b.total[i], esNum(b.total[i]) ? ESTILOS.totalNum : ESTILOS.total)));
    if (b.nota) fila([c(b.nota, ESTILOS.normal)]);
    fila([]);
  }
  if (m.firmas && m.firmas.length) { fila([]); fila(m.firmas.map((f) => c('_______________________', ESTILOS.normal))); fila(m.firmas.map((f) => c(f.nombre || '', ESTILOS.negrita))); fila(m.firmas.map((f) => c(f.cargo || '', ESTILOS.normal))); }
  const celda = (x, r, ci) => {
    const ref = colLetra(ci) + r;
    if (x.v === '' || x.v === null || x.v === undefined) return `<c r="${ref}" s="${x.e}"/>`;
    if (esNum(x.v)) return `<c r="${ref}" s="${x.e}"><v>${x.v}</v></c>`;
    return `<c r="${ref}" s="${x.e}" t="inlineStr"><is><t xml:space="preserve">${xml(x.v)}</t></is></c>`;
  };
  const hoja = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetPr><pageSetUpPr fitToPage="1"/></sheetPr><sheetViews><sheetView workbookViewId="0" showGridLines="0"/></sheetViews><sheetFormatPr defaultRowHeight="15"/>
    <cols>${anchos.map((w, i) => `<col min="${i + 1}" max="${i + 1}" width="${w}" customWidth="1"/>`).join('')}</cols><sheetData>${filas.map((f, i) => `<row r="${i + 1}">${f.map((x, ci) => celda(x, i + 1, ci)).join('')}</row>`).join('')}</sheetData>
    ${merges.length ? `<mergeCells count="${merges.length}">${merges.map((x) => `<mergeCell ref="${x}"/>`).join('')}</mergeCells>` : ''}<pageMargins left="0.5" right="0.5" top="0.6" bottom="0.6" header="0.3" footer="0.3"/><pageSetup orientation="${m.orientacion === 'h' ? 'landscape' : 'portrait'}" fitToWidth="1" fitToHeight="0"/></worksheet>`;
  const borde = '<border><left style="thin"><color rgb="FFBFBFBF"/></left><right style="thin"><color rgb="FFBFBFBF"/></right><top style="thin"><color rgb="FFBFBFBF"/></top><bottom style="thin"><color rgb="FFBFBFBF"/></bottom><diagonal/></border>';
  const estilos = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><fonts count="3"><font><sz val="10"/><name val="Calibri"/></font><font><b/><sz val="10"/><name val="Calibri"/></font><font><b/><sz val="14"/><name val="Calibri"/></font></fonts>
    <fills count="4"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill><fill><patternFill patternType="solid"><fgColor rgb="FFDCE6F7"/><bgColor indexed="64"/></patternFill></fill><fill><patternFill patternType="solid"><fgColor rgb="FFF1F3F7"/><bgColor indexed="64"/></patternFill></fill></fills>
    <borders count="2"><border><left/><right/><top/><bottom/><diagonal/></border>${borde}</borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>
    <cellXfs count="9"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/><xf numFmtId="0" fontId="1" fillId="2" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="center" wrapText="1"/></xf>
    <xf numFmtId="0" fontId="0" fillId="0" borderId="1" xfId="0" applyBorder="1" applyAlignment="1"><alignment vertical="top" wrapText="1"/></xf><xf numFmtId="0" fontId="0" fillId="0" borderId="1" xfId="0" applyBorder="1" applyAlignment="1"><alignment horizontal="right" vertical="top"/></xf>
    <xf numFmtId="0" fontId="2" fillId="0" borderId="0" xfId="0" applyFont="1"/><xf numFmtId="0" fontId="1" fillId="0" borderId="0" xfId="0" applyFont="1"/>
    <xf numFmtId="0" fontId="1" fillId="3" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1"/><xf numFmtId="0" fontId="1" fillId="3" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="right"/></xf>
    <xf numFmtId="0" fontId="0" fillId="0" borderId="1" xfId="0" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="top"/></xf></cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>`;
  const nombreHoja = (m.titulo || 'Informe').replace(/[\\/?*[\]:]/g, ' ').slice(0, 31) || 'Informe';
  const enc = new TextEncoder(), A = (nombre, s) => ({ nombre, datos: enc.encode(s) });
  return crearZip([
    A('[Content_Types].xml', '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/></Types>'),
    A('_rels/.rels', '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>'),
    A('xl/workbook.xml', `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets><sheet name="${xml(nombreHoja)}" sheetId="1" r:id="rId1"/></sheets></workbook>`),
    A('xl/_rels/workbook.xml.rels', '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/><Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>'),
    A('xl/styles.xml', estilos), A('xl/worksheets/sheet1.xml', hoja),
  ]);
}

// ---------------------------------------------------------------- PDF (Helvetica estándar, codificación WinAnsi)
const ANCHO_N = [278, 278, 355, 556, 556, 889, 667, 191, 333, 333, 389, 584, 278, 333, 278, 278, 556, 556, 556, 556, 556, 556, 556, 556, 556, 556, 278, 278, 584, 584, 584, 556, 1015, 667, 667, 722, 722, 667, 611, 778, 722, 278, 500, 667, 556, 833, 722, 778, 667, 778, 722, 667, 611, 722, 667, 944, 667, 667, 611, 278, 278, 278, 469, 556, 333, 556, 556, 500, 556, 556, 278, 556, 556, 222, 222, 500, 222, 833, 556, 556, 556, 556, 333, 500, 278, 556, 500, 722, 500, 500, 500, 334, 260, 334, 584];
const ANCHO_B = [278, 333, 474, 556, 556, 889, 722, 238, 333, 333, 389, 584, 278, 333, 278, 278, 556, 556, 556, 556, 556, 556, 556, 556, 556, 556, 333, 333, 584, 584, 584, 611, 975, 722, 722, 722, 722, 667, 611, 778, 722, 278, 556, 722, 611, 833, 722, 778, 667, 778, 722, 667, 611, 722, 667, 944, 667, 667, 611, 333, 278, 333, 584, 556, 333, 556, 611, 556, 611, 556, 333, 611, 611, 278, 278, 556, 278, 889, 611, 611, 611, 611, 389, 556, 333, 611, 556, 778, 556, 556, 500, 389, 280, 389, 584];
const WIN = { 0x20ac: 0x80, 0x2026: 0x85, 0x2018: 0x91, 0x2019: 0x92, 0x201c: 0x93, 0x201d: 0x94, 0x2022: 0x95, 0x2013: 0x96, 0x2014: 0x97, 0x2122: 0x99 };

function aWin(s) {
  let r = '';
  for (const ch of String(s)) {
    const c = ch.codePointAt(0);
    if (c === 9 || c === 10) r += ' ';
    else if (c >= 32 && c <= 126) r += ch;
    else if (c >= 160 && c <= 255) r += ch;
    else if (WIN[c]) r += String.fromCharCode(WIN[c]);
    else r += '?';
  }
  return r;
}
function anchoCar(ch, b) {
  const c = ch.charCodeAt(0), T = b ? ANCHO_B : ANCHO_N;
  if (c >= 32 && c <= 126) return T[c - 32];
  if (c >= 0xc0 && c <= 0xff) { const base = ch.normalize('NFD')[0]; if (base && base.charCodeAt(0) < 127 && base !== ch) return T[base.charCodeAt(0) - 32]; return 556; }
  if (c === 0xb0) return 400; if (c === 0xba) return 365; if (c === 0xaa) return 370; if (c === 0xbf) return 611; if (c === 0xa1) return 333; if (c === 0xb7) return 278;
  if (c === 0x96) return 556; if (c === 0x97 || c === 0x85) return 1000; if (c === 0x95) return 350; if (c === 0x92 || c === 0x91) return 222; if (c === 0x93 || c === 0x94) return 333;
  return 556;
}
export function anchoTexto(s, tam, negrita) { let w = 0; for (const ch of aWin(s)) w += anchoCar(ch, negrita); return (w * tam) / 1000; }
const esc_pdf = (s) => s.replace(/[\\()]/g, (c) => '\\' + c);

function partirLineas(txt, maxW, tam, negrita) {
  const out = [];
  for (const parr of String(txt).split('\n')) {
    let linea = '';
    for (const pal of parr.split(' ')) {
      let p = pal;
      while (anchoTexto(p, tam, negrita) > maxW && p.length > 1) {          // palabra más larga que la celda: se corta
        let k = p.length - 1; while (k > 1 && anchoTexto(p.slice(0, k), tam, negrita) > maxW) k--;
        if (linea) { out.push(linea); linea = ''; }
        out.push(p.slice(0, k)); p = p.slice(k);
      }
      const prueba = linea ? linea + ' ' + p : p;
      if (anchoTexto(prueba, tam, negrita) <= maxW) linea = prueba; else { if (linea) out.push(linea); linea = p; }
    }
    out.push(linea);
  }
  return out;
}

export function pdfInforme(m) {
  const h = m.orientacion === 'h', PW = h ? 792 : 612, PH = h ? 612 : 792, MG = 36, util = PW - MG * 2;
  const paginas = [];
  let cs = null, y = 0;
  const f = (n) => (Math.round(n * 100) / 100).toString();
  const nueva = () => { cs = []; paginas.push(cs); y = PH - MG; };
  const txt = (x, yy, s, tam, neg, gris) => { cs.push(`BT /${neg ? 'F2' : 'F1'} ${f(tam)} Tf ${gris ? '0.35 g' : '0 g'} ${f(x)} ${f(yy)} Td (${esc_pdf(aWin(s))}) Tj ET`); };
  const rect = (x, yy, w, hh, gris) => { cs.push(`${gris} g ${f(x)} ${f(yy)} ${f(w)} ${f(hh)} re f 0 g`); };
  const linea = (x1, y1, x2, y2, g = 0.75) => { cs.push(`${g} G 0.5 w ${f(x1)} ${f(y1)} m ${f(x2)} ${f(y2)} l S 0 G`); };
  nueva();
  const centrado = (s, tam, neg, gris) => { txt(MG + (util - anchoTexto(s, tam, neg)) / 2, y - tam, s, tam, neg, gris); y -= tam * 1.35; };
  if (m.escuela && m.escuela.nombre) centrado(m.escuela.nombre, 13, true);
  for (const l of (m.escuela && m.escuela.lineas) || []) if (l) centrado(l, 8.5, false, true);
  y -= 6; centrado(m.titulo, 12, true);
  if (m.subtitulo) centrado(m.subtitulo, 9, false, true);
  y -= 10;
  const encabezadoPagina = () => { txt(MG, y - 8, m.titulo, 8, true, true); y -= 20; };

  for (const b of m.bloques) {
    const tam = b.columnas.length > 9 ? 7 : b.columnas.length > 6 ? 8 : 9, pad = 3, interlin = tam * 1.25;
    const pesos = b.columnas.map((c) => c.ancho || 1), tp = pesos.reduce((a, x) => a + x, 0), ws = pesos.map((p) => (p / tp) * util);
    const altoFila = (celdas, neg) => Math.max(...celdas.map((c, i) => partirLineas(texto(c), ws[i] - pad * 2, tam, neg).length)) * interlin + pad * 2;
    const dibujarFila = (celdas, neg, fondo) => {
      const hh = altoFila(celdas, neg);
      if (y - hh < MG + 24) { nueva(); encabezadoPagina(); dibujarCab(); }
      if (fondo) rect(MG, y - hh, util, hh, fondo);
      let x = MG;
      celdas.forEach((c, i) => {
        const lns = partirLineas(texto(c), ws[i] - pad * 2, tam, neg), col = b.columnas[i], a = neg === 'cab' ? 'c' : alinDe(col, c);
        lns.forEach((l, k) => { const w = anchoTexto(l, tam, neg); const tx = a === 'd' ? x + ws[i] - pad - w : a === 'c' ? x + (ws[i] - w) / 2 : x + pad; txt(tx, y - pad - tam * 0.9 - k * interlin, l, tam, !!neg); });
        x += ws[i];
      });
      linea(MG, y - hh, MG + util, y - hh);
      y -= hh;
    };
    const dibujarCab = () => { const cab = b.columnas.map((c) => c.t); const hh = altoFila(cab, true); if (y - hh < MG + 24) { nueva(); encabezadoPagina(); } rect(MG, y - hh, util, hh, 0.88); let x = MG; cab.forEach((c, i) => { const lns = partirLineas(c, ws[i] - pad * 2, tam, true); lns.forEach((l, k) => { const w = anchoTexto(l, tam, true); txt(x + (ws[i] - w) / 2, y - pad - tam * 0.9 - k * interlin, l, tam, true); }); x += ws[i]; }); linea(MG, y, MG + util, y, 0.5); linea(MG, y - hh, MG + util, y - hh, 0.5); y -= hh; };
    if (b.titulo) { if (y < MG + 70) { nueva(); encabezadoPagina(); } txt(MG, y - 11, b.titulo, 10.5, true); y -= 20; }
    if (y < MG + 60) { nueva(); encabezadoPagina(); }
    dibujarCab();
    if (!b.filas.length) dibujarFila(['Sin registros.', ...new Array(b.columnas.length - 1).fill('')], false);
    for (const fl of b.filas) dibujarFila(b.columnas.map((c, i) => fl[i]), false);
    if (b.total) dibujarFila(b.columnas.map((c, i) => b.total[i]), true, 0.94);
    if (b.nota) { y -= 4; for (const l of partirLineas(b.nota, util, 8, false)) { if (y < MG + 30) { nueva(); encabezadoPagina(); } txt(MG, y - 8, l, 8, false, true); y -= 11; } }
    y -= 14;
  }
  if (m.firmas && m.firmas.length) {
    if (y < MG + 100) { nueva(); encabezadoPagina(); }
    y -= 40;
    const n = m.firmas.length, w = util / n;
    m.firmas.forEach((fm, i) => {
      const x = MG + w * i + 14, ancho = w - 28;
      linea(x, y, x + ancho, y, 0.2);
      const nom = fm.nombre || '', car = fm.cargo || '';
      txt(x + (ancho - anchoTexto(nom, 8.5, true)) / 2, y - 11, nom, 8.5, true);
      txt(x + (ancho - anchoTexto(car, 8, false)) / 2, y - 22, car, 8, false, true);
    });
  }
  const total = paginas.length;
  paginas.forEach((c, i) => {
    const pie = `Página ${i + 1} de ${total}`;
    cs = c;
    txt(PW - MG - anchoTexto(pie, 8, false), 20, pie, 8, false, true);
    if (m.fecha) txt(MG, 20, 'Emitido el ' + m.fecha, 8, false, true);
  });
  // ensamblado del archivo
  const objs = [];
  const add = (s) => { objs.push(s); return objs.length; };
  add('<< /Type /Catalog /Pages 2 0 R >>');
  add(`<< /Type /Pages /Kids [${paginas.map((_, i) => `${5 + i * 2} 0 R`).join(' ')}] /Count ${total} >>`);
  add('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>');
  add('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>');
  paginas.forEach((c, i) => {
    add(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${PW} ${PH}] /Resources << /Font << /F1 3 0 R /F2 4 0 R >> >> /Contents ${6 + i * 2} 0 R >>`);
    const cuerpo = c.join('\n');
    add(`<< /Length ${cuerpo.length} >>\nstream\n${cuerpo}\nendstream`);
  });
  let pdf = '%PDF-1.4\n%\xe2\xe3\xcf\xd3\n';
  const offs = [];
  objs.forEach((o, i) => { offs.push(pdf.length); pdf += `${i + 1} 0 obj\n${o}\nendobj\n`; });
  const xref = pdf.length;
  pdf += `xref\n0 ${objs.length + 1}\n0000000000 65535 f \n${offs.map((o) => String(o).padStart(10, '0') + ' 00000 n \n').join('')}trailer\n<< /Size ${objs.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
  const bytes = new Uint8Array(pdf.length);
  for (let i = 0; i < pdf.length; i++) bytes[i] = pdf.charCodeAt(i) & 255;
  return bytes;
}
