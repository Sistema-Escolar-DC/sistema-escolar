// Almacenamiento local: filas del servidor (IndexedDB) + cola de cambios pendientes.
// La pantalla siempre muestra: fila del servidor + cambios pendientes encima (Datos.lista).
import { MODULOS } from './compartido/esquema.js';
import { validarFila, valorVacio, uid, ID_RE } from './compartido/comun.js';
import { bus } from './util.js';

export class AdaptadorMemoria {
  constructor() { this.s = { filas: new Map(), meta: new Map() }; }
  async get(st, k) { return this.s[st].get(k); }
  async put(st, k, v) { this.s[st].set(k, v); }
  async del(st, k) { this.s[st].delete(k); }
  async prefijo(st, p) { return [...this.s[st]].filter(([k]) => k.startsWith(p)).map(([, v]) => v); }
  async limpiar() { this.s.filas.clear(); this.s.meta.clear(); }
}

export class AdaptadorIDB {
  constructor(nombre = 'escuela_v1') { this.nombre = nombre; this.db = null; }
  async abrir() {
    if (this.db) return this.db;
    this.db = await new Promise((ok, mal) => {
      const r = indexedDB.open(this.nombre, 1);
      r.onupgradeneeded = () => { r.result.createObjectStore('filas'); r.result.createObjectStore('meta'); };
      r.onsuccess = () => ok(r.result);
      r.onerror = () => mal(r.error);
    });
    return this.db;
  }
  async tx(st, modo, fn) {
    const db = await this.abrir();
    return new Promise((ok, mal) => {
      const t = db.transaction(st, modo);
      let req;
      try { req = fn(t.objectStore(st)); } catch (e) { mal(e); return; }
      t.oncomplete = () => ok(req ? req.result : undefined);
      t.onerror = t.onabort = () => mal(t.error);
    });
  }
  get(st, k) { return this.tx(st, 'readonly', (s) => s.get(k)); }
  put(st, k, v) { return this.tx(st, 'readwrite', (s) => s.put(v, k)); }
  del(st, k) { return this.tx(st, 'readwrite', (s) => s.delete(k)); }
  prefijo(st, p) { return this.tx(st, 'readonly', (s) => s.getAll(IDBKeyRange.bound(p, p + '￿'))); }
  async limpiar() { for (const st of ['filas', 'meta']) await this.tx(st, 'readwrite', (s) => s.clear()); }
}

export class Almacen {
  constructor(adaptador) {
    this.a = adaptador;
    this.enVuelo = new Set();      // opid de cambios que están viajando al servidor
    this._p = Promise.resolve();   // exclusión mutua de las operaciones sobre la cola
  }
  _serie(fn) { const p = this._p.then(fn); this._p = p.catch(() => {}); return p; }

  filas(bucket, mod) { return this.a.prefijo('filas', `${bucket}|${mod}|`); }
  async aplicarServidor(bucket, mod, filas) {
    for (const f of filas) {
      const k = `${bucket}|${mod}|${f._id}`;
      if (f._del) await this.a.del('filas', k); else await this.a.put('filas', k, f);
    }
  }

  async meta(k, def = null) { const v = await this.a.get('meta', k); return v === undefined ? def : v; }
  setMeta(k, v) { return this.a.put('meta', k, v); }

  async cola() { return (await this.meta('cola', [])).slice(); }
  encolar(item) {
    return this._serie(async () => {
      const cola = await this.meta('cola', []);
      const i = cola.findIndex((c) => c.mod === item.mod && c.id === item.id && c.anio === item.anio && !this.enVuelo.has(c.opid));
      if (i >= 0) {
        const previo = cola[i];
        if (previo.eliminar) { /* ya se va a eliminar: ignorar ediciones */ }
        else if (item.eliminar) {
          if (previo.nuevo) cola.splice(i, 1);                    // nunca llegó al servidor: se descarta todo
          else cola[i] = { ...item, base: previo.base };
        } else previo.campos = { ...previo.campos, ...item.campos };   // conserva la base más antigua
      } else cola.push(item);
      await this.setMeta('cola', cola);
    });
  }
  quitar(opids) {
    const s = new Set(opids);
    return this._serie(async () => this.setMeta('cola', (await this.meta('cola', [])).filter((c) => !s.has(c.opid))));
  }

  async rechazados() { return this.meta('rechazados', []); }
  agregarRechazo(r) { return this._serie(async () => this.setMeta('rechazados', [r, ...(await this.meta('rechazados', []))].slice(0, 50))); }
  limpiarRechazos() { return this.setMeta('rechazados', []); }

  limpiar() { return this._serie(() => this.a.limpiar()); }
}

// Fachada de datos para la interfaz: valida, guarda localmente y encola para sincronizar.
export class Datos {
  constructor(almacen, getAnio) { this.alm = almacen; this.getAnio = getAnio; }

  bucket(mod) { return mod.ambito === 'g' ? 'g' : String(this.getAnio()); }

  async lista(clave, { conBorrados = false } = {}) {
    const mod = MODULOS[clave];
    const filas = await this.alm.filas(this.bucket(mod), clave);
    const porId = new Map(filas.map((f) => [f._id, { ...f }]));
    const anio = this.getAnio();
    const pend = new Set();
    for (const it of await this.alm.cola()) {
      if (it.mod !== clave || (mod.ambito === 'a' && it.anio !== anio)) continue;
      pend.add(it.id);
      if (it.eliminar) { porId.delete(it.id); continue; }
      const f = porId.get(it.id) || { _id: it.id, _creado: '', _upd_srv: 0, _del: 0, ...valoresVacios(mod) };
      porId.set(it.id, Object.assign(f, it.campos));
    }
    const out = [...porId.values()].filter((f) => conBorrados || !f._del);
    out.forEach((f) => { f._pend = pend.has(f._id); });
    return out;
  }

  async obtener(clave, id) { return (await this.lista(clave)).find((f) => f._id === id) || null; }

  // valores: formulario completo (alta) o parcial (edición). Devuelve { id } o lanza Error con el motivo.
  async guardar(clave, id, valores) {
    const mod = MODULOS[clave];
    const actual = id ? await this.obtener(clave, id) : null;
    const v = validarFila(mod, valores, !!actual);
    if (v.errores.length) throw Object.assign(new Error(v.errores.map((e) => e.mensaje).join('\n')), { errores: v.errores });
    let campos = v.valores;
    if (actual) {
      campos = {};
      for (const c of mod.campos) {
        if (!(c.k in v.valores)) continue;
        const antes = actual[c.k] === undefined ? valorVacio(c) : actual[c.k];
        if (antes !== v.valores[c.k]) campos[c.k] = v.valores[c.k];
      }
      if (!Object.keys(campos).length) return { id, sinCambios: true };
    }
    const nuevoId = id || uid();
    await this.alm.encolar({
      opid: uid(), mod: clave, anio: mod.ambito === 'a' ? this.getAnio() : 0, id: nuevoId, campos,
      base: actual ? actual._upd_srv || 0 : 0, nuevo: !actual, eliminar: false, en: Date.now(),
    });
    bus.emit('datos', { mod: clave });
    return { id: nuevoId };
  }

  // motivo: texto libre que queda en la bitácora junto con una copia del registro eliminado.
  async eliminar(clave, id, motivo = '') {
    const mod = MODULOS[clave];
    const actual = await this.obtener(clave, id);
    await this.alm.encolar({
      opid: uid(), mod: clave, anio: mod.ambito === 'a' ? this.getAnio() : 0, id, campos: {},
      base: actual ? actual._upd_srv || 0 : 0, nuevo: false, eliminar: true, motivo: String(motivo || '').slice(0, 200), en: Date.now(),
    });
    bus.emit('datos', { mod: clave });
  }

  // ---------- respaldo en JSON (copia fuera de Google) ----------
  async exportar(perfil) {
    const filas = {};
    let total = 0;
    for (const clave of Object.keys(MODULOS)) {
      const mod = MODULOS[clave];
      if (mod.soloServidor || !perfil.permisos[clave] || !perfil.permisos[clave].leer) continue;
      const f = (await this.alm.filas(this.bucket(mod), clave)).filter((x) => !x._del);
      filas[clave] = f; total += f.length;
    }
    return { formato: 'sistema-escolar-respaldo', version: 1, exportado: new Date().toISOString(), escuela: perfil.config.escuela_nombre, anio: this.getAnio(), por: perfil.usuario.usuario, total, filas };
  }

  // Reinyecta filas faltantes por la cola normal: pasan por validación, permisos y bitácora del servidor.
  // Nunca pisa filas existentes.
  async importar(respaldo, perfil) {
    if (!respaldo || respaldo.formato !== 'sistema-escolar-respaldo' || respaldo.version !== 1 || typeof respaldo.filas !== 'object') {
      throw new Error('El archivo no es un respaldo válido de este sistema.');
    }
    if (Number(respaldo.anio) !== this.getAnio()) {
      throw new Error(`El respaldo es del año ${respaldo.anio}; cambie al año ${respaldo.anio} antes de importarlo.`);
    }
    let agregadas = 0, existentes = 0, invalidas = 0, sinPermiso = 0;
    for (const clave of Object.keys(respaldo.filas)) {
      const mod = MODULOS[clave];
      if (!mod || mod.soloServidor || !Array.isArray(respaldo.filas[clave])) continue;
      if (!perfil.permisos[clave] || !perfil.permisos[clave].escribir) { sinPermiso += respaldo.filas[clave].length; continue; }
      const ids = new Set((await this.lista(clave, { conBorrados: true })).map((f) => f._id));
      for (const f of respaldo.filas[clave]) {
        if (!f || !ID_RE.test(f._id || '')) { invalidas++; continue; }
        if (ids.has(f._id)) { existentes++; continue; }
        const datos = {};
        for (const c of mod.campos) datos[c.k] = f[c.k];
        const v = validarFila(mod, datos, false);
        if (v.errores.length) { invalidas++; continue; }
        await this.alm.encolar({ opid: uid(), mod: clave, anio: mod.ambito === 'a' ? this.getAnio() : 0, id: f._id, campos: v.valores, base: 0, nuevo: true, eliminar: false, en: Date.now() });
        agregadas++;
      }
    }
    bus.emit('datos', {});
    return { agregadas, existentes, invalidas, sinPermiso };
  }
}

function valoresVacios(mod) {
  const o = {};
  for (const c of mod.campos) o[c.k] = c.t === 'bool' ? false : c.t === 'dinero' || c.t === 'numero' ? null : '';
  return o;
}
