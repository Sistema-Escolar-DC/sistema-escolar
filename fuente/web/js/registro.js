// Registro declarativo: módulos de datos, vistas y menú.
//   defMod(def)                      módulo de datos (lista y formulario se generan solos)
//   defView(ruta, titulo, render, o) pantalla propia; render(contenedor, app) puede devolver una función de limpieza
//   defMenu(seccion, items)          entradas del menú lateral
//   defRegla(clave, fn)              validación previa en pantalla: fn(app, datos, fila) → { errores: [], avisos: [] }
const modulos = new Map();
const vistas = new Map();
const reglas = new Map();
const menu = [];

export function defMod(def) {
  modulos.set(def.clave, def);
  if (!def.soloServidor && def.ui && def.ui.seccion) {
    defMenu(def.ui.seccion, [{ ruta: 'm/' + def.clave, titulo: def.titulo, icono: def.ui.icono, modulo: def.clave, orden: def.ui.orden }]);
  }
}
export function defView(ruta, titulo, render, opciones = {}) {
  vistas.set(ruta, { ruta, titulo, render, ...opciones });
}
export function defMenu(seccion, items) {
  for (const it of items) menu.push({ seccion, ...it });
}

export function defRegla(clave, fn) { reglas.set(clave, fn); }

export const reglaDe = (clave) => reglas.get(clave);
export const modulo = (clave) => modulos.get(clave);
export const vistaDe = (ruta) => vistas.get(ruta);
export const itemsMenu = () => menu.slice();
