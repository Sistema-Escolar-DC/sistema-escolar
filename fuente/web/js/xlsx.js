// Lectura y escritura de Excel (.xlsx) y lectura de CSV, sin librerías de terceros (la política de seguridad
// de la web no permite cargar código externo). Solo se leen los datos: texto, números, fechas y horas; no se ejecutan macros ni fórmulas.
import { crearZip } from './exportar.js';

const MAX_ARCHIVO = 25 * 1024 * 1024;        // tamaño máximo del .xlsx
const MAX_DESCOMPRIMIDO = 60 * 1024 * 1024;  // protege contra archivos comprimidos "bomba"
const MAX_FILAS = 5000, MAX_COLS = 80;

// ---------------------------------------------------------------- lectura
const u16 = (b, o) => b[o] | (b[o + 1] << 8);
const u32 = (b, o) => (b[o] | (b[o + 1] << 8) | (b[o + 2] << 16) | (b[o + 3] << 24)) >>> 0;

async function inflar(bytes, tope) {
  const ds = new DecompressionStream('deflate-raw');
  const w = ds.writable.getWriter();
  w.write(bytes).catch(() => {}); w.close().catch(() => {});
  const r = ds.readable.getReader(), partes = [];
  let total = 0;
  for (;;) {
    const { done, value } = await r.read();
    if (done) break;
    total += value.length;
    if (total > tope) { await r.cancel().catch(() => {}); throw new Error('El archivo descomprimido es demasiado grande.'); }
    partes.push(value);
  }
  const out = new Uint8Array(total);
  let o = 0; for (const p of partes) { out.set(p, o); o += p.length; }
  return out;
}

// Devuelve Map(nombre → () => Promise<Uint8Array>) con lo que hay dentro del zip.
function indiceZip(b) {
  if (b.length > MAX_ARCHIVO) throw new Error('El archivo pesa más de 25 MB.');
  let e = -1;
  for (let i = b.length - 22; i >= Math.max(0, b.length - 65557); i--) if (u32(b, i) === 0x06054b50) { e = i; break; }
  if (e < 0) throw new Error('No es un archivo de Excel (.xlsx) válido. Si es un .xls antiguo, ábralo en Excel y use «Guardar como .xlsx».');
  const n = u16(b, e + 10), off = u32(b, e + 16);
  if (n > 500) throw new Error('El archivo tiene demasiadas partes.');
  const mapa = new Map();
  let p = off, declarado = 0;
  for (let i = 0; i < n; i++) {
    if (u32(b, p) !== 0x02014b50) throw new Error('El archivo de Excel está dañado.');
    const metodo = u16(b, p + 10), comp = u32(b, p + 20), real = u32(b, p + 24), ln = u16(b, p + 28), le = u16(b, p + 30), lc = u16(b, p + 32), lo = u32(b, p + 42);
    const nombre = new TextDecoder().decode(b.subarray(p + 46, p + 46 + ln));
    declarado += real;
    if (declarado > MAX_DESCOMPRIMIDO) throw new Error('El archivo descomprimido es demasiado grande.');
    mapa.set(nombre, async () => {
      if (u32(b, lo) !== 0x04034b50) throw new Error('El archivo de Excel está dañado.');
      const ini = lo + 30 + u16(b, lo + 26) + u16(b, lo + 28), datos = b.subarray(ini, ini + comp);
      if (metodo === 0) return datos;
      if (metodo === 8) return inflar(datos, Math.min(real + 1024, MAX_DESCOMPRIMIDO));
      throw new Error('El archivo usa una compresión que no se puede leer.');
    });
    p += 46 + ln + le + lc;
  }
  return mapa;
}

const ENT = { lt: '<', gt: '>', amp: '&', quot: '"', apos: "'" };
const desescapar = (s) => s.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (m, g) => {
  if (g[0] === '#') { const c = g[1] === 'x' || g[1] === 'X' ? parseInt(g.slice(2), 16) : parseInt(g.slice(1), 10); try { return String.fromCodePoint(c); } catch { return ''; } }
  return ENT[g.toLowerCase()] !== undefined ? ENT[g.toLowerCase()] : m;
});
const atributo = (s, k) => { const m = new RegExp('\\b' + k + '="([^"]*)"').exec(s); return m ? desescapar(m[1]) : ''; };
const textoDe = (xml) => { let t = ''; const re = /<t(?:\s[^>]*)?>([\s\S]*?)<\/t>/g; let m; while ((m = re.exec(xml))) t += m[1]; return desescapar(t); };

const colIndice = (ref) => { const l = /^[A-Z]+/.exec(ref); let n = 0; for (const ch of l ? l[0] : 'A') n = n * 26 + ch.charCodeAt(0) - 64; return n - 1; };
const filaIndice = (ref) => Number(/\d+$/.exec(ref)[0]) - 1;

const FMT_FECHA = new Set([14, 15, 16, 17, 22, 27, 28, 29, 30, 31, 32, 33, 34, 35, 36, 50, 51, 52, 53, 54, 55, 56, 57, 58]);
const FMT_HORA = new Set([18, 19, 20, 21, 45, 46, 47]);
function tipoFormato(id, codigo) {
  if (FMT_FECHA.has(id)) return 'f';
  if (FMT_HORA.has(id)) return 'h';
  if (!codigo) return '';
  const c = codigo.replace(/"[^"]*"/g, '').replace(/\[[^\]]*\]/g, '').replace(/\\./g, '');
  if (/[yd]/i.test(c)) return 'f';
  if (/[hs]/i.test(c)) return 'h';
  return '';
}
const pad2 = (n) => String(n).padStart(2, '0');
function serialAIso(v) {
  if (!(v >= 1 && v < 2958466)) return '';
  const d = new Date(Date.UTC(1899, 11, 30) + Math.floor(v) * 864e5);
  return d.getUTCFullYear() + '-' + pad2(d.getUTCMonth() + 1) + '-' + pad2(d.getUTCDate());
}
function fraccionAHora(v) { const m = Math.round((v % 1) * 1440) % 1440; return pad2(Math.floor(m / 60)) + ':' + pad2(m % 60); }

// Lee un .xlsx (Uint8Array o ArrayBuffer). Devuelve { hojas: [{ nombre, filas: [[valor…]] }] }.
// Las celdas con formato de fecha vienen como 'AAAA-MM-DD' y las de hora como 'HH:MM'.
export async function leerXlsx(entrada) {
  const b = entrada instanceof Uint8Array ? entrada : new Uint8Array(entrada);
  const zip = indiceZip(b);
  const leer = async (nombre) => { const f = zip.get(nombre); return f ? new TextDecoder().decode(await f()) : ''; };
  const wb = await leer('xl/workbook.xml');
  if (!wb) throw new Error('No es un libro de Excel válido.');
  const rels = await leer('xl/_rels/workbook.xml.rels');
  const destino = {};
  for (const m of rels.matchAll(/<Relationship\b([^>]*?)\/?>/g)) { const t = atributo(m[1], 'Target'); destino[atributo(m[1], 'Id')] = t.startsWith('/') ? t.slice(1) : 'xl/' + t.replace(/^\.\//, ''); }
  const compartidas = [];
  const ss = await leer('xl/sharedStrings.xml');
  for (const m of ss.matchAll(/<si\b[^>]*>([\s\S]*?)<\/si>/g)) compartidas.push(textoDe(m[1].replace(/<rPh\b[\s\S]*?<\/rPh>/g, '')));
  // formatos de cada estilo: ¿fecha, hora o número?
  const st = await leer('xl/styles.xml');
  const codigos = {};
  for (const m of st.matchAll(/<numFmt\b([^>]*?)\/?>/g)) codigos[atributo(m[1], 'numFmtId')] = atributo(m[1], 'formatCode');
  const estilos = [];
  const cx = /<cellXfs\b[^>]*>([\s\S]*?)<\/cellXfs>/.exec(st);
  if (cx) for (const m of cx[1].matchAll(/<xf\b([^>]*?)(?:\/>|>)/g)) { const id = Number(atributo(m[1], 'numFmtId')) || 0; estilos.push(tipoFormato(id, codigos[id])); }

  const hojas = [];
  for (const m of wb.matchAll(/<sheet\b([^>]*?)\/?>/g)) {
    const nombre = atributo(m[1], 'name'), estado = atributo(m[1], 'state');
    const ruta = destino[atributo(m[1], 'r:id')];
    if (!ruta || estado === 'veryHidden') continue;
    const xml = await leer(ruta);
    const filas = [];
    for (const c of xml.matchAll(/<c\b([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g)) {
      if (c[2] === undefined) continue;
      const ref = atributo(c[1], 'r');
      if (!ref) continue;
      const r = filaIndice(ref), k = colIndice(ref);
      if (r >= MAX_FILAS || k >= MAX_COLS) continue;
      const t = atributo(c[1], 't'), v = /<v>([\s\S]*?)<\/v>/.exec(c[2]);
      let val = '';
      if (t === 'inlineStr') val = textoDe(c[2]);
      else if (v) {
        const crudo = desescapar(v[1]);
        if (t === 's') val = compartidas[Number(crudo)] === undefined ? '' : compartidas[Number(crudo)];
        else if (t === 'str') val = crudo;
        else if (t === 'b') val = crudo === '1';
        else if (t === 'e') val = '';
        else {
          const x = Number(crudo);
          if (Number.isFinite(x)) {
            const f = estilos[Number(atributo(c[1], 's')) || 0];
            val = f === 'f' ? serialAIso(x) || x : f === 'h' ? fraccionAHora(x) : x;
          }
        }
      }
      if (val === '') continue;
      (filas[r] = filas[r] || [])[k] = val;
    }
    for (let i = 0; i < filas.length; i++) { const f = filas[i] || []; for (let j = 0; j < f.length; j++) if (f[j] === undefined) f[j] = ''; filas[i] = f; }
    hojas.push({ nombre, filas });
  }
  return { hojas };
}

// CSV con coma, punto y coma o tabulador; admite comillas.
export function leerCsv(texto) {
  const t = String(texto).replace(/^﻿/, '');
  const primera = t.split(/\r?\n/, 1)[0] || '';
  const sep = [';', '\t', ','].map((s) => [s, primera.split(s).length]).sort((a, b) => b[1] - a[1])[0][0];
  const filas = [];
  let fila = [], campo = '', comillas = false;
  for (let i = 0; i < t.length && filas.length < MAX_FILAS; i++) {
    const ch = t[i];
    if (comillas) { if (ch === '"') { if (t[i + 1] === '"') { campo += '"'; i++; } else comillas = false; } else campo += ch; }
    else if (ch === '"') comillas = true;
    else if (ch === sep) { fila.push(campo); campo = ''; }
    else if (ch === '\n' || ch === '\r') { if (ch === '\r' && t[i + 1] === '\n') i++; fila.push(campo); campo = ''; filas.push(fila); fila = []; }
    else campo += ch;
  }
  if (campo !== '' || fila.length) { fila.push(campo); filas.push(fila); }
  return { hojas: [{ nombre: 'CSV', filas: filas.map((f) => f.slice(0, MAX_COLS)) }] };
}

// Lee un archivo elegido por el usuario (.xlsx o .csv).
export async function leerArchivoTabla(archivo) {
  if (/\.csv$/i.test(archivo.name)) return leerCsv(await archivo.text());
  if (/\.xls$|\.xlsb$/i.test(archivo.name)) throw new Error('Los archivos .xls y .xlsb antiguos no se pueden leer. Ábralo en Excel y use «Guardar como» → Libro de Excel (.xlsx).');
  return leerXlsx(await archivo.arrayBuffer());
}

// ---------------------------------------------------------------- escritura
// libro: { hojas: [{ nombre, color, congelar: { filas, columnas }, columnas: [{ t, ancho, tipo, lista, req, gris, aviso }],
//                    filas: [[valor | { f: fórmula, v: valorCalculado }]], filasLibres, textoLibre: [[{ t, e }]] }] }
// tipo de columna: 'texto' (formato texto: no pierde ceros) | 'num' | 'fecha' (valor 'AAAA-MM-DD') | 'hora' (valor 'HH:MM') | 'lista' (con `lista`) | 'normal'
const ESTILO = { normal: 0, cab: 1, cabReq: 2, texto: 3, celda: 4, fecha: 5, hora: 6, num: 7, gris: 8, titulo: 9, ajustar: 10, cabTabla: 11, grisTexto: 12 };
const xml = (s) => String(s).replace(/[<>&"]/g, (c) => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', '"': '&quot;' }[c])).replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, '');
const letra = (i) => { let s = ''; i++; while (i > 0) { const r = (i - 1) % 26; s = String.fromCharCode(65 + r) + s; i = Math.floor((i - 1) / 26); } return s; };
const aSerial = (iso) => { const m = /^(\d{4})-(\d\d)-(\d\d)$/.exec(iso || ''); return m ? Date.UTC(+m[1], +m[2] - 1, +m[3]) / 864e5 + 25569 : null; };
const aFraccion = (hm) => { const m = /^(\d{1,2}):(\d\d)$/.exec(hm || ''); return m ? (Number(m[1]) * 60 + Number(m[2])) / 1440 : null; };

function estiloDeColumna(c) {
  if (c.gris) return c.tipo === 'texto' ? ESTILO.grisTexto : ESTILO.gris;
  return { texto: ESTILO.texto, fecha: ESTILO.fecha, hora: ESTILO.hora, num: ESTILO.num }[c.tipo] ?? ESTILO.celda;
}

const ESTILOS_XML = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">
<numFmts count="1"><numFmt numFmtId="164" formatCode="dd/mm/yyyy"/></numFmts>
<fonts count="4"><font><sz val="10"/><name val="Calibri"/></font><font><b/><sz val="10"/><color rgb="FFFFFFFF"/><name val="Calibri"/></font><font><b/><sz val="14"/><color rgb="FF1C3D8C"/><name val="Calibri"/></font><font><sz val="10"/><color rgb="FF555555"/><name val="Calibri"/></font></fonts>
<fills count="5"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill><fill><patternFill patternType="solid"><fgColor rgb="FF1C3D8C"/><bgColor indexed="64"/></patternFill></fill><fill><patternFill patternType="solid"><fgColor rgb="FF1D7F4A"/><bgColor indexed="64"/></patternFill></fill><fill><patternFill patternType="solid"><fgColor rgb="FFF1F3F7"/><bgColor indexed="64"/></patternFill></fill></fills>
<borders count="2"><border><left/><right/><top/><bottom/><diagonal/></border><border><left style="thin"><color rgb="FFBFC7D9"/></left><right style="thin"><color rgb="FFBFC7D9"/></right><top style="thin"><color rgb="FFBFC7D9"/></top><bottom style="thin"><color rgb="FFBFC7D9"/></bottom><diagonal/></border></borders>
<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>
<cellXfs count="13">
<xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/>
<xf numFmtId="0" fontId="1" fillId="2" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="center" wrapText="1"/></xf>
<xf numFmtId="0" fontId="1" fillId="3" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="center" wrapText="1"/></xf>
<xf numFmtId="49" fontId="0" fillId="0" borderId="1" xfId="0" applyNumberFormat="1" applyBorder="1"/>
<xf numFmtId="0" fontId="0" fillId="0" borderId="1" xfId="0" applyBorder="1"/>
<xf numFmtId="164" fontId="0" fillId="0" borderId="1" xfId="0" applyNumberFormat="1" applyBorder="1"/>
<xf numFmtId="20" fontId="0" fillId="0" borderId="1" xfId="0" applyNumberFormat="1" applyBorder="1"/>
<xf numFmtId="0" fontId="0" fillId="0" borderId="1" xfId="0" applyBorder="1" applyAlignment="1"><alignment horizontal="center"/></xf>
<xf numFmtId="0" fontId="3" fillId="4" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1"/>
<xf numFmtId="0" fontId="2" fillId="0" borderId="0" xfId="0" applyFont="1"/>
<xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0" applyAlignment="1"><alignment vertical="top" wrapText="1"/></xf>
<xf numFmtId="0" fontId="1" fillId="2" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment vertical="center" wrapText="1"/></xf>
<xf numFmtId="49" fontId="3" fillId="4" borderId="1" xfId="0" applyNumberFormat="1" applyFont="1" applyFill="1" applyBorder="1"/>
</cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>`;

function hojaXml(h) {
  const cols = h.columnas || [];
  const nl = h.filasLibres || 0, total = (h.filas || []).length + nl;
  const celda = (v, r, c, estiloBase) => {
    const ref = letra(c) + r;
    if (v && typeof v === 'object' && v.f !== undefined) return `<c r="${ref}" s="${estiloBase}" t="str"><f>${xml(v.f)}</f><v>${xml(v.v === undefined ? '' : v.v)}</v></c>`;
    if (v === '' || v === null || v === undefined) return '';
    const t = cols[c] && cols[c].tipo;
    if (t === 'fecha') { const s = aSerial(v); if (s !== null) return `<c r="${ref}" s="${estiloBase}"><v>${s}</v></c>`; }
    if (t === 'hora') { const s = aFraccion(v); if (s !== null) return `<c r="${ref}" s="${estiloBase}"><v>${s}</v></c>`; }
    if (typeof v === 'number' && Number.isFinite(v) && t !== 'texto') return `<c r="${ref}" s="${estiloBase}"><v>${v}</v></c>`;
    return `<c r="${ref}" s="${estiloBase}" t="inlineStr"><is><t xml:space="preserve">${xml(v)}</t></is></c>`;
  };
  let r = 0;
  const filas = [];
  if (cols.length) {
    r++;
    filas.push(`<row r="${r}" ht="42" customHeight="1">${cols.map((c, i) => `<c r="${letra(i)}${r}" s="${c.req ? ESTILO.cabReq : ESTILO.cab}" t="inlineStr"><is><t xml:space="preserve">${xml(c.t)}</t></is></c>`).join('')}</row>`);
    for (const f of h.filas || []) { r++; filas.push(`<row r="${r}">${cols.map((c, i) => (c.formula ? celda({ f: c.formula.replace(/\{r\}/g, r), v: f[i] === undefined ? '' : f[i] }, r, i, estiloDeColumna(c)) : celda(f[i], r, i, estiloDeColumna(c)))).join('')}</row>`); }
    for (let k = 0; k < nl; k++) {      // filas libres: solo las que traen fórmulas necesitan celdas
      r++;
      const fs = cols.map((c, i) => (c.formula ? celda({ f: c.formula.replace(/\{r\}/g, r), v: '' }, r, i, estiloDeColumna(c)) : '')).join('');
      if (fs) filas.push(`<row r="${r}">${fs}</row>`);
    }
  }
  for (const f of h.textoLibre || []) { r++; filas.push(`<row r="${r}">${f.map((x, i) => (x ? `<c r="${letra(i)}${r}" s="${x.e || 0}" t="inlineStr"><is><t xml:space="preserve">${xml(x.t)}</t></is></c>` : '')).join('')}</row>`); }
  const ult = Math.max(2, total + 1);
  const val = [];
  cols.forEach((c, i) => {
    const rango = `${letra(i)}2:${letra(i)}${ult}`, aviso = c.aviso ? ` errorTitle="${xml(c.t)}" error="${xml(c.aviso)}"` : '';
    if (c.tipo === 'lista' && c.lista) val.push(`<dataValidation type="list" allowBlank="1" showErrorMessage="${c.suave ? 0 : 1}"${aviso} sqref="${rango}"><formula1>"${xml(c.lista.join(','))}"</formula1></dataValidation>`);
    else if (c.tipo === 'num') val.push(`<dataValidation type="decimal" operator="between" allowBlank="1" showErrorMessage="1"${aviso} sqref="${rango}"><formula1>${c.min ?? 0}</formula1><formula2>${c.max ?? 1000}</formula2></dataValidation>`);
    else if (c.tipo === 'fecha') val.push(`<dataValidation type="date" operator="between" allowBlank="1" showErrorMessage="1" errorTitle="${xml(c.t)}" error="Escriba una fecha válida (dd/mm/aaaa)" sqref="${rango}"><formula1>36526</formula1><formula2>73050</formula2></dataValidation>`);
    else if (c.tipo === 'hora') val.push(`<dataValidation type="time" operator="between" allowBlank="1" showErrorMessage="1" errorTitle="${xml(c.t)}" error="Escriba una hora como 13:00" sqref="${rango}"><formula1>0</formula1><formula2>0.9999</formula2></dataValidation>`);
  });
  const cz = h.congelar && cols.length ? `<sheetView workbookViewId="0"><pane ${h.congelar.columnas ? `xSplit="${h.congelar.columnas}" ` : ''}ySplit="${h.congelar.filas || 1}" topLeftCell="${letra(h.congelar.columnas || 0)}${(h.congelar.filas || 1) + 1}" activePane="${h.congelar.columnas ? 'bottomRight' : 'bottomLeft'}" state="frozen"/></sheetView>` : '<sheetView workbookViewId="0"/>';
  const anchos = (cols.length ? cols : (h.anchos || []).map((w) => ({ ancho: w }))).map((c, i) => `<col min="${i + 1}" max="${i + 1}" width="${c.ancho || 12}" customWidth="1"${cols.length ? ` style="${estiloDeColumna(c)}"` : ''}/>`).join('');
  const fusion = (h.fusionar || []).map((x) => `<mergeCell ref="${x}"/>`).join('');
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetPr>${h.color ? `<tabColor rgb="${h.color}"/>` : ''}</sheetPr><sheetViews>${cz}</sheetViews><sheetFormatPr defaultRowHeight="15"/>${anchos ? `<cols>${anchos}</cols>` : ''}<sheetData>${filas.join('')}</sheetData>${fusion ? `<mergeCells count="${(h.fusionar || []).length}">${fusion}</mergeCells>` : ''}${val.length ? `<dataValidations count="${val.length}">${val.join('')}</dataValidations>` : ''}<pageMargins left="0.5" right="0.5" top="0.6" bottom="0.6" header="0.3" footer="0.3"/></worksheet>`;
}

export function crearXlsx(libro) {
  const enc = new TextEncoder(), A = (nombre, s) => ({ nombre, datos: enc.encode(s) });
  const hojas = libro.hojas;
  const nombre = (h) => h.nombre.replace(/[\\/?*[\]:]/g, ' ').slice(0, 31);
  return crearZip([
    A('[Content_Types].xml', `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>${hojas.map((_, i) => `<Override PartName="/xl/worksheets/sheet${i + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`).join('')}<Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/></Types>`),
    A('_rels/.rels', '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>'),
    A('xl/workbook.xml', `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets>${hojas.map((h, i) => `<sheet name="${xml(nombre(h))}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`).join('')}</sheets></workbook>`),
    A('xl/_rels/workbook.xml.rels', `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${hojas.map((_, i) => `<Relationship Id="rId${i + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet${i + 1}.xml"/>`).join('')}<Relationship Id="rId${hojas.length + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>`),
    A('xl/styles.xml', ESTILOS_XML),
    ...hojas.map((h, i) => A(`xl/worksheets/sheet${i + 1}.xml`, hojaXml(h))),
  ]);
}
export { ESTILO as ESTILO_XLSX };
