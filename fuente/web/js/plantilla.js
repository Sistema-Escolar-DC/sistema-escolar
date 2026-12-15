// Personalización de esta escuela en la web: colores, tema, logo, formatos, orden del menú, pantalla inicial
// y cierre por inactividad. Todo sale de la configuración que guarda el Director (ver config-escuela.js).
import { configDeTextos, plantillaDe } from './compartido/config-escuela.js';
import { fijarPlantilla } from './compartido/comun.js';

const LS = {
  get(k) { try { return globalThis.localStorage ? globalThis.localStorage.getItem(k) : null; } catch { return null; } },
  set(k, v) { try { if (globalThis.localStorage) globalThis.localStorage.setItem(k, v); } catch { /* sin espacio */ } },
};
const COLOR_DEFECTO = '#1c3d8c';

function mezclar(hex, con, k) {   // k = cuánto del color `con` (0 a 1)
  const a = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
  const [x, y] = [a(hex), a(con)];
  return '#' + x.map((v, i) => Math.round(v * (1 - k) + y[i] * k).toString(16).padStart(2, '0')).join('');
}

let cfg = configDeTextos({});
let observador = null, intervalo = null, ultimaActividad = 0, oyentes = [];

function temaEfectivo(t) {
  if (t === 'Oscuro') return 'oscuro';
  if (t && t.startsWith('Autom')) return globalThis.matchMedia && globalThis.matchMedia('(prefers-color-scheme: dark)').matches ? 'oscuro' : 'claro';
  return 'claro';
}

function pintarMarca(m) {
  const raiz = document.documentElement;
  const primario = /^#[0-9a-f]{6}$/i.test(m.primario) ? m.primario : COLOR_DEFECTO;
  const acento = /^#[0-9a-f]{6}$/i.test(m.acento) ? m.acento : '#e5b10f';
  const oscuro = temaEfectivo(m.tema) === 'oscuro';
  const luz = (h) => { const [r, g, bl] = [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16) / 255); return 0.2126 * r + 0.7152 * g + 0.0722 * bl; };
  raiz.style.setProperty('--brand', primario);
  raiz.style.setProperty('--brand-ink', luz(primario) > 0.6 ? '#111111' : '#ffffff');   // texto legible sobre el color principal
  raiz.style.setProperty('--brand-txt', oscuro ? mezclar(primario, '#ffffff', luz(primario) > 0.5 ? 0.1 : 0.55) : primario);   // color de enlaces y detalles
  raiz.style.setProperty('--brand-soft', oscuro ? mezclar(primario, '#1a202c', 0.78) : mezclar(primario, '#ffffff', 0.9));
  raiz.style.setProperty('--brand-hover', mezclar(primario, '#000000', 0.15));
  raiz.style.setProperty('--side', primario === COLOR_DEFECTO ? '#14254f' : mezclar(primario, '#000000', 0.45));
  raiz.style.setProperty('--brand2', mezclar(primario, '#ffffff', 0.12));
  raiz.style.setProperty('--accent', acento);
  raiz.style.setProperty('--accent-soft', mezclar(acento, '#ffffff', 0.85));
  raiz.dataset.tema = temaEfectivo(m.tema);
  const meta = document.querySelector('meta[name=theme-color]'); if (meta) meta.content = primario;
  if (m.nombre) document.title = m.nombre;
  for (const caja of document.querySelectorAll('#side .brand .logo, #loginBox .logo')) {
    if (m.logo && /^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/.test(m.logo)) {
      if (!caja.querySelector('img') || caja.querySelector('img').src !== m.logo) { caja.innerHTML = ''; const im = new Image(); im.src = m.logo; im.alt = ''; caja.appendChild(im); caja.classList.add('conLogo'); }
    }
  }
  for (const h of document.querySelectorAll('#loginBox h2')) if (m.nombre && h.textContent === 'Sistema Escolar') h.textContent = m.nombre;
}

export const Plantilla = {
  tipada() { return cfg; },

  // Se llama al iniciar sesión, al refrescar el perfil y al guardar la configuración.
  aplicar(textos) {
    cfg = configDeTextos(textos);
    fijarPlantilla(plantillaDe(cfg));
    const m = { nombre: cfg.escuela_nombre, primario: cfg.color_primario, acento: cfg.color_secundario, tema: cfg.tema, logo: cfg.logo_izq };
    LS.set('se:marca', JSON.stringify(m));
    pintarMarca(m);
    this.observarAcceso();
  },

  // Antes de iniciar sesión: usa los colores y el nombre de la última vez en este equipo.
  marcaGuardada() {
    let m = null;
    try { m = JSON.parse(LS.get('se:marca') || 'null'); } catch { m = null; }
    if (m) { pintarMarca(m); this.observarAcceso(); }
  },
  observarAcceso() {
    if (observador || !globalThis.MutationObserver) return;
    const caja = document.getElementById('loginBox');
    if (!caja) return;
    observador = new MutationObserver(() => { let m = null; try { m = JSON.parse(LS.get('se:marca') || 'null'); } catch { m = null; } if (m) pintarMarca(m); });
    observador.observe(caja, { childList: true, subtree: false });
  },

  rolesPropios() { return cfg.roles_personalizados.map((r) => r.nombre); },

  // Orden del menú: lo que el Director ordenó va primero, el resto conserva su orden de fábrica.
  ordenar(items) {
    const o = cfg.menu_orden;
    if (!o.length) return items;
    const pos = (it) => { const i = o.indexOf(it.ruta); return i < 0 ? 1e6 : i; };
    return items.map((it, i) => [it, i]).sort((a, b) => pos(a[0]) - pos(b[0]) || a[1] - b[1]).map((x) => x[0]);
  },

  rutaInicial(rol, existe) {
    const fila = cfg.inicio_roles.find((f) => f.rol === rol);
    return fila && fila.ruta && existe(fila.ruta) ? fila.ruta : 'inicio';
  },
  widgets(rol) {
    const fila = cfg.inicio_roles.find((f) => f.rol === rol);
    return fila ? fila.widgets : ['Indicadores', 'Alertas', 'Pendientes de sincronizar'];
  },

  // Cierre por inactividad: sin tocar el sistema durante `minutos`, se cierra la sesión (los cambios sin enviar se conservan).
  vigilar(minutos, alVencer) {
    this.detener();
    if (!minutos) return;
    ultimaActividad = Date.now();
    const marca = () => { ultimaActividad = Date.now(); };
    for (const ev of ['pointerdown', 'keydown', 'touchstart', 'wheel']) { globalThis.addEventListener(ev, marca, { passive: true }); oyentes.push([ev, marca]); }
    intervalo = setInterval(() => { if (Date.now() - ultimaActividad > minutos * 60000) { this.detener(); alVencer(); } }, 15000);
  },
  detener() {
    if (intervalo) clearInterval(intervalo);
    intervalo = null;
    for (const [ev, fn] of oyentes) globalThis.removeEventListener(ev, fn);
    oyentes = [];
  },
};
