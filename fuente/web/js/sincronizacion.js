// Sincronización con el servidor: sube la cola, baja lo nuevo, nunca pierde cambios locales.
import { MODULOS } from './compartido/esquema.js';
import { bus } from './util.js';
import { ErrorApi, ErrorRed } from './api.js';

const LOTE = 100;

export class Sincronizador {
  constructor({ almacen, api, getAnio, alSesionVencida }) {
    this.alm = almacen; this.api = api; this.getAnio = getAnio; this.alSesionVencida = alSesionVencida || (() => {});
    this.estado = { fase: 'inactivo', pendientes: 0, ultimo: null, mensaje: '' };
    this.corriendo = null; this.repetir = false; this.timer = null;
  }

  _set(p) { Object.assign(this.estado, p); bus.emit('estado', { ...this.estado }); }

  async refrescarPendientes() { this._set({ pendientes: (await this.alm.cola()).length }); }

  iniciar() {
    this.detener();
    const pedir = () => this.pedir(0);
    this._alVolver = () => { if (document.visibilityState === 'visible') pedir(); };
    window.addEventListener('online', pedir);
    document.addEventListener('visibilitychange', this._alVolver);
    this._alOffline = () => this._set({ fase: 'offline' });
    window.addEventListener('offline', this._alOffline);
    this.timer = setInterval(pedir, 60000);
    this._pedir = pedir;
    pedir();
  }
  detener() {
    clearInterval(this.timer); clearTimeout(this._t);
    if (this._pedir) window.removeEventListener('online', this._pedir);
    if (this._alVolver) document.removeEventListener('visibilitychange', this._alVolver);
    if (this._alOffline) window.removeEventListener('offline', this._alOffline);
    this._pedir = null;
  }

  pedir(ms = 800) { clearTimeout(this._t); this._t = setTimeout(() => this.ejecutar(), ms); }

  ejecutar() {
    if (this.corriendo) { this.repetir = true; return this.corriendo; }
    this.corriendo = this._ciclo().finally(() => {
      this.corriendo = null;
      if (this.repetir) { this.repetir = false; this.pedir(300); }
    });
    return this.corriendo;
  }

  async _ciclo() {
    this._set({ fase: 'sync', mensaje: '' });
    const resumen = { conflictos: 0, rechazos: 0 };
    try {
      for (let vuelta = 0; vuelta < 60; vuelta++) {
        const cola = await this.alm.cola();
        const lote = cola.slice(0, LOTE);
        lote.forEach((i) => this.alm.enVuelo.add(i.opid));
        const anio = this.getAnio();
        const desde = { g: await this.alm.meta('desde:g', 0), a: await this.alm.meta('desde:' + anio, 0) };
        let r;
        try {
          r = await this.api('sync', {
            anio, desde,
            cambios: lote.map(({ opid, mod, anio: a, id, campos, eliminar, base, motivo }) => ({ opid, mod, anio: a || undefined, id, campos, eliminar, base, motivo })),
          });
        } finally { lote.forEach((i) => this.alm.enVuelo.delete(i.opid)); }

        // 1) resultados de los cambios enviados
        const porOp = new Map((r.resultados || []).map((x) => [x.opid, x]));
        const terminados = [];
        for (const it of lote) {
          const res = porOp.get(it.opid);
          if (!res) continue;
          terminados.push(it.opid);
          if (res.estado === 'rechazado') {
            resumen.rechazos++;
            await this.alm.agregarRechazo({ mod: it.mod, id: it.id, eliminar: it.eliminar, campos: it.campos, mensaje: res.mensaje, cuando: Date.now() });
          } else if (res.estado === 'conflicto') {
            resumen.conflictos++;
            await this.alm.agregarRechazo({ mod: it.mod, id: it.id, conflicto: res.conflictos, campos: it.campos, mensaje: 'Otra persona cambió antes: ' + res.conflictos.join(', ') + '. Se conservó el valor del servidor.', cuando: Date.now() });
          }
        }
        await this.alm.quitar(terminados);

        // 2) filas nuevas del servidor
        for (const mod of Object.keys(r.filas || {})) {
          await this.alm.aplicarServidor(MODULOS[mod].ambito === 'g' ? 'g' : String(r.anio), mod, r.filas[mod]);
        }
        if (r.reloj && r.reloj.g !== undefined) await this.alm.setMeta('desde:g', r.reloj.g);
        if (r.reloj && r.reloj.a !== undefined) await this.alm.setMeta('desde:' + r.anio, r.reloj.a);
        bus.emit('datos', { remoto: true });
        await this.refrescarPendientes();
        if (!(r.hayMas || lote.length === LOTE)) break;
      }
      this._set({ fase: 'ok', ultimo: Date.now() });
      if (resumen.conflictos || resumen.rechazos) bus.emit('rechazos', resumen);
    } catch (e) {
      await this.refrescarPendientes();
      if (e instanceof ErrorApi && e.codigo === 'SESION') { this._set({ fase: 'sesion', mensaje: e.message }); this.alSesionVencida(e.message); }
      else if (e instanceof ErrorRed) this._set({ fase: 'offline', mensaje: e.message });
      else this._set({ fase: 'error', mensaje: e.message || String(e) });
    }
    return resumen;
  }
}
