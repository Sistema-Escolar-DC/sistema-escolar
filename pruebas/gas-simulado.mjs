// Simulador mínimo de Google Apps Script (Sheets, Drive, propiedades, caché, bloqueo).
// Ejecuta el código REAL del servidor empaquetado dentro de un contexto aislado.
// Imita límites reales de Sheets (1000 filas y 26 columnas iniciales, formato texto "@").
import vm from 'node:vm';
import crypto from 'node:crypto';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { empaquetarServidor } from '../herramientas/empaquetar.mjs';

const RAIZ = join(dirname(fileURLToPath(import.meta.url)), '..');

class Hoja {
  constructor(nombre) { this.nombre = nombre; this.datos = []; this.maxF = 1000; this.maxC = 26; this.formatos = {}; }
  getName() { return this.nombre; }
  setName(n) { this.nombre = n; }
  getMaxRows() { return this.maxF; }
  getMaxColumns() { return this.maxC; }
  insertRowsAfter(pos, n) { this.maxF += n; }
  insertColumnsAfter(pos, n) { this.maxC += n; }
  setFrozenRows() {}
  getLastRow() {
    for (let i = this.datos.length - 1; i >= 0; i--) if ((this.datos[i] || []).some((v) => v !== '' && v !== undefined)) return i + 1;
    return 0;
  }
  getLastColumn() {
    let m = 0;
    for (const f of this.datos) for (let j = (f || []).length - 1; j >= 0; j--) if (f[j] !== '' && f[j] !== undefined) { m = Math.max(m, j + 1); break; }
    return m;
  }
  getRange(r, c, nf = 1, nc = 1) {
    if (r < 1 || c < 1 || r + nf - 1 > this.maxF || c + nc - 1 > this.maxC) throw new Error(`Rango fuera de la hoja ${this.nombre}: ${r},${c},${nf},${nc}`);
    const h = this;
    return {
      getValues() {
        const out = [];
        for (let i = 0; i < nf; i++) { const fila = []; for (let j = 0; j < nc; j++) { const v = (h.datos[r - 1 + i] || [])[c - 1 + j]; fila.push(v === undefined ? '' : v); } out.push(fila); }
        return out;
      },
      setValues(vals) {
        if (vals.length !== nf || vals.some((f) => f.length !== nc)) throw new Error('Dimensiones de setValues no coinciden');
        for (let i = 0; i < nf; i++) {
          h.datos[r - 1 + i] = h.datos[r - 1 + i] || [];
          for (let j = 0; j < nc; j++) {
            let v = vals[i][j];
            if (h.formatos[c + j] === '@' && v !== '' && v !== null) v = String(v);   // Sheets guarda texto
            h.datos[r - 1 + i][c - 1 + j] = v === null ? '' : v;
          }
        }
      },
      setNumberFormat(f) { for (let j = 0; j < nc; j++) h.formatos[c + j] = f; },
    };
  }
}
class Libro {
  constructor(id, nombre) { this.id = id; this.nombre = nombre; this.hojas = [new Hoja('Hoja 1')]; }
  getId() { return this.id; }
  getName() { return this.nombre; }
  getSheets() { return this.hojas.slice(); }
  getSheetByName(n) { return this.hojas.find((h) => h.nombre === n) || null; }
  insertSheet(n) { const h = new Hoja(n); this.hojas.push(h); return h; }
  deleteSheet(h) { this.hojas = this.hojas.filter((x) => x !== h); }
}
class Carpeta {
  constructor(sim, nombre, padre) { this.sim = sim; this.nombre = nombre; this.padre = padre; this.id = 'carpeta' + String(++sim.n).padStart(6, '0'); this.papelera = false; this.creada = Date.now(); sim.carpetas.set(this.id, this); }
  getId() { return this.id; }
  getName() { return this.nombre; }
  setTrashed(v) { this.papelera = v; }
  createFolder(n) { return new Carpeta(this.sim, n, this); }
  getFolders() { return iter([...this.sim.carpetas.values()].filter((c) => c.padre === this && !c.papelera)); }
  getFoldersByName(n) { return iter([...this.sim.carpetas.values()].filter((c) => c.padre === this && c.nombre === n && !c.papelera)); }
}
function iter(arr) { let i = 0; return { hasNext: () => i < arr.length, next: () => arr[i++] }; }

export function crearServidorSimulado() {
  const sim = { n: 0, libros: new Map(), carpetas: new Map(), archivos: new Map(), props: {}, cache: new Map(), triggers: [], bloqueos: 0, logs: [], correos: [] };
  const archivoDe = (libro, carpeta) => ({
    libro, carpeta,
    getName: () => libro.nombre,
    moveTo(c) { this.carpeta = c; },
    makeCopy(nombre, c) {
      const copia = new Libro('copia' + (++sim.n), nombre);
      copia.hojas = libro.hojas.map((h) => Object.assign(new Hoja(h.nombre), { datos: h.datos.map((f) => (f ? f.slice() : f)), formatos: { ...h.formatos } }));
      sim.libros.set(copia.id, copia);
      const a = archivoDe(copia, c); sim.archivos.set(copia.id, a); return a;
    },
  });
  const SpreadsheetApp = {
    create(nombre) { const l = new Libro('libro' + (++sim.n), nombre); sim.libros.set(l.id, l); sim.archivos.set(l.id, archivoDe(l, null)); return l; },
    openById(id) { const l = sim.libros.get(id); if (!l) throw new Error('No se encontró el archivo ' + id); return l; },
  };
  const DriveApp = {
    createFolder(n) { return new Carpeta(sim, n, null); },
    getFolderById(id) { return sim.carpetas.get(id); },
    getFileById(id) { return sim.archivos.get(id); },
  };
  const PropertiesService = {
    getScriptProperties: () => ({
      getProperties: () => ({ ...sim.props }),
      setProperties: (o) => { for (const k in o) sim.props[k] = String(o[k]); },
      deleteProperty: (k) => { delete sim.props[k]; },
      getProperty: (k) => sim.props[k] ?? null,
    }),
  };
  const CacheService = {
    getScriptCache: () => ({
      get: (k) => sim.cache.get(k) ?? null,
      put: (k, v) => { sim.cache.set(k, String(v)); },
      remove: (k) => { sim.cache.delete(k); },
    }),
  };
  const LockService = { getScriptLock: () => ({ waitLock() { sim.bloqueos++; }, releaseLock() {} }) };
  const Utilities = {
    getUuid: () => crypto.randomUUID(),
    computeHmacSha256Signature: (v, k) => Array.from(crypto.createHmac('sha256', k).update(v).digest()),
    base64EncodeWebSafe: (b) => Buffer.from(b).toString('base64url'),
  };
  const ScriptApp = {
    newTrigger: (fn) => ({ timeBased() { return this; }, everyDays() { return this; }, atHour(h) { this.hora = h; return this; }, create() { sim.triggers.push({ fn, hora: this.hora }); } }),
    getProjectTriggers: () => sim.triggers.map((t) => ({ getHandlerFunction: () => t.fn })),
    deleteTrigger: () => { sim.triggers = []; },
  };
  const ContentService = {
    MimeType: { JSON: 'json' },
    createTextOutput: (s) => ({ contenido: s, setMimeType() { return this; } }),
  };
  const MailApp = { sendEmail: (para, asunto, cuerpo) => { sim.correos.push({ para, asunto, cuerpo }); } };
  const contexto = vm.createContext({
    SpreadsheetApp, DriveApp, PropertiesService, CacheService, LockService, Utilities, ScriptApp, ContentService, MailApp,
    Logger: { log: (m) => sim.logs.push(String(m)) }, console: { error() {}, log() {} },
  });
  const codigo = empaquetarServidor(RAIZ, 'prueba');
  vm.runInContext(codigo, contexto, { filename: 'Codigo.gs' });
  const llamarFn = (js) => vm.runInContext(js, contexto);

  return {
    sim, contexto, codigo,
    ejecutar: llamarFn,
    instalar() { llamarFn('instalar()'); return sim.props.CODIGO_INSTALACION; },
    llamar(cuerpo) {
      const out = llamarFn('doPost')({ postData: { contents: JSON.stringify(cuerpo) } });
      return JSON.parse(out.contenido);
    },
    get(p) { return JSON.parse(llamarFn('doGet')({ parameter: p }).contenido); },
    hoja(libroId, nombre) { return sim.libros.get(libroId).getSheetByName(nombre); },
  };
}
