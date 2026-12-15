// Sesión y preferencias del equipo (localStorage). Nunca se guarda la contraseña, solo el token firmado.
import { puede } from './compartido/comun.js';
import { MODULOS } from './compartido/esquema.js';

const mem = new Map();
const LS = {
  get(k) { try { return globalThis.localStorage ? globalThis.localStorage.getItem(k) : mem.get(k) ?? null; } catch { return mem.get(k) ?? null; } },
  set(k, v) { try { if (globalThis.localStorage) globalThis.localStorage.setItem(k, v); else mem.set(k, v); } catch { mem.set(k, v); } },
  del(k) { try { if (globalThis.localStorage) globalThis.localStorage.removeItem(k); } catch { /* sin acceso */ } mem.delete(k); },
};

export const Sesion = {
  url() { return LS.get('se:url') || ''; },
  setUrl(u) { u ? LS.set('se:url', u.trim()) : LS.del('se:url'); },

  perfil() { try { return JSON.parse(LS.get('se:perfil') || 'null'); } catch { return null; } },
  guardar(perfil) { LS.set('se:perfil', JSON.stringify(perfil)); LS.set('se:ultimo', perfil.usuario.id); },
  cerrar() { LS.del('se:perfil'); },
  ultimoUsuario() { return LS.get('se:ultimo') || ''; },
  olvidarUltimo() { LS.del('se:ultimo'); },

  token() { const p = this.perfil(); return p ? p.token : ''; },
  vencida() {
    const p = this.perfil();
    if (!p || !p.token) return true;
    return Number(p.token.split('.')[1]) < Date.now();
  },
  rol() { const p = this.perfil(); return p ? p.usuario.rol : ''; },

  anio() {
    const p = this.perfil();
    const g = Number(LS.get('se:anio'));
    if (p && p.anios.includes(g)) return g;
    return p ? p.anio : 0;
  },
  setAnio(a) { LS.set('se:anio', String(a)); },

  // Turno con que se filtran las pantallas ('' = ambos). Es una preferencia de este equipo.
  turno() { const t = LS.get('se:turno'); return t === 'Matutino' || t === 'Vespertino' ? t : ''; },
  setTurno(t) { t ? LS.set('se:turno', t) : LS.del('se:turno'); },

  // Secciones del menú lateral que el usuario dejó abiertas (null = nunca eligió).
  menuAbierto() { try { const a = JSON.parse(LS.get('se:menu') || 'null'); return Array.isArray(a) ? a : null; } catch { return null; } },
  setMenuAbierto(a) { LS.set('se:menu', JSON.stringify(a)); },

  // Texto del buscador global para una pantalla que lo recoge al abrirse (se usa una sola vez).
  setBusqueda(q) { mem.set('busqueda', q); },
  tomarBusqueda() { const q = mem.get('busqueda') || ''; mem.delete('busqueda'); return q; },

  // Solo para mostrar u ocultar opciones: el servidor es quien decide de verdad.
  puede(clave, accion) {
    const m = MODULOS[clave];
    return !!m && puede(m, this.rol(), accion);
  },
  disp() {
    const ua = (globalThis.navigator && navigator.userAgent) || '';
    const nav = /Edg\//.test(ua) ? 'Edge' : /Chrome\//.test(ua) ? 'Chrome' : /Firefox\//.test(ua) ? 'Firefox' : /Safari\//.test(ua) ? 'Safari' : 'Navegador';
    const so = /Android/.test(ua) ? 'Android' : /iPhone|iPad/.test(ua) ? 'iOS' : /Windows/.test(ua) ? 'Windows' : /Mac/.test(ua) ? 'Mac' : /Linux/.test(ua) ? 'Linux' : '';
    return (nav + ' ' + so).trim();
  },
};
