// Esquema declarativo de datos. Una sola definición alimenta el servidor (validación,
// permisos, hojas de cálculo) y el navegador (listas, formularios, menú).
// Para agregar un módulo: añadir una entrada a MODULOS. No requiere más código.
//
// ambito: 'g' = global (catálogos, un solo archivo) | 'a' = anual (un archivo por año fiscal)
// campo:  { k, et (etiqueta), t (tipo), req, max, op (opciones), ref (módulo), def, min }
// tipos:  texto textoLargo correo numero dinero(centavos) fecha(AAAA-MM-DD) lista bool ref(id)
// ui:     { seccion, icono, columnas } solo describe cómo se muestra; el servidor lo ignora.

export const TODOS = '*';
const ADM = ['Director', 'Contador'];

export const MODULOS = {
  proveedores: {
    clave: 'proveedores', titulo: 'Proveedores', singular: 'Proveedor', ambito: 'g', etiqueta: 'nombre',
    campos: [
      { k: 'nombre', et: 'Nombre o razón social', t: 'texto', req: true, max: 150 },
      { k: 'nit', et: 'NIT / DUI', t: 'texto', max: 30 },
      { k: 'telefono', et: 'Teléfono', t: 'texto', max: 30 },
      { k: 'correo', et: 'Correo', t: 'correo' },
      { k: 'direccion', et: 'Dirección', t: 'textoLargo', max: 300 },
      { k: 'estado', et: 'Estado', t: 'lista', op: ['Activo', 'Inactivo'], def: 'Activo', req: true },
    ],
    permisos: { leer: TODOS, escribir: ['Director', 'Contador', 'Tesorero'], eliminar: ADM },
    ui: { seccion: 'Catálogos', icono: 'camion', columnas: ['nombre', 'nit', 'telefono', 'estado'] },
  },
  rubros: {
    clave: 'rubros', titulo: 'Rubros de ingreso y egreso', singular: 'Rubro', ambito: 'g', etiqueta: 'nombre',
    campos: [
      { k: 'nombre', et: 'Nombre del rubro', t: 'texto', req: true, max: 100 },
      { k: 'tipo', et: 'Tipo', t: 'lista', op: ['Ingreso', 'Egreso'], req: true },
      { k: 'precio', et: 'Precio sugerido (USD)', t: 'dinero', min: 0 },
      { k: 'estado', et: 'Estado', t: 'lista', op: ['Activo', 'Inactivo'], def: 'Activo', req: true },
    ],
    permisos: { leer: TODOS, escribir: ADM, eliminar: ['Director'] },
    ui: { seccion: 'Catálogos', icono: 'etiqueta', columnas: ['nombre', 'tipo', 'precio', 'estado'] },
  },
  periodos: {
    clave: 'periodos', titulo: 'Períodos contables', singular: 'Período', ambito: 'a', etiqueta: 'nombre',
    campos: [
      { k: 'nombre', et: 'Nombre (ej. Enero)', t: 'texto', req: true, max: 60 },
      { k: 'desde', et: 'Desde', t: 'fecha', req: true },
      { k: 'hasta', et: 'Hasta', t: 'fecha', req: true },
      { k: 'estado', et: 'Estado', t: 'lista', op: ['Abierto', 'Cerrado'], def: 'Abierto', req: true },
    ],
    permisos: { leer: TODOS, escribir: ADM, eliminar: ['Director'] },
    ui: { seccion: 'Catálogos', icono: 'calendario', columnas: ['nombre', 'desde', 'hasta', 'estado'] },
  },

  // Módulos que solo toca el servidor: nunca viajan por la sincronización.
  usuarios: {
    clave: 'usuarios', titulo: 'Usuarios', ambito: 'g', soloServidor: true, permisos: {},
    campos: [
      { k: 'usuario', t: 'texto', req: true, max: 30 },
      { k: 'nombre', t: 'texto', req: true, max: 120 },
      { k: 'cargo', t: 'texto', max: 80 },
      { k: 'rol', t: 'lista', op: ['Director', 'Contador', 'Tesorero', 'Digitador', 'Consulta'], req: true },
      { k: 'activo', t: 'bool' },
      { k: 'sal', t: 'texto', max: 80 },
      { k: 'hash', t: 'texto', max: 120 },
      { k: 'version_sesion', t: 'numero' },
    ],
  },
  bitacora: {
    clave: 'bitacora', titulo: 'Bitácora', ambito: 'g', soloServidor: true, permisos: {},
    campos: [
      { k: 'fecha', t: 'texto', max: 30 },
      { k: 'usuario_id', t: 'texto', max: 40 },
      { k: 'usuario', t: 'texto', max: 60 },
      { k: 'rol', t: 'texto', max: 20 },
      { k: 'accion', t: 'texto', max: 40 },
      { k: 'modulo', t: 'texto', max: 40 },
      { k: 'registro', t: 'texto', max: 40 },
      { k: 'detalle', t: 'textoLargo', max: 4000 },
      { k: 'dispositivo', t: 'texto', max: 80 },
    ],
  },
};

export const CONFIG_CLAVES = [
  { k: 'escuela_nombre', et: 'Nombre de la escuela', def: 'Centro Escolar' },
  { k: 'escuela_codigo', et: 'Código de infraestructura', def: '' },
  { k: 'escuela_direccion', et: 'Dirección', def: '' },
  { k: 'escuela_telefono', et: 'Teléfono', def: '' },
  { k: 'director_nombre', et: 'Nombre del director(a)', def: '' },
];

export function modulosSincronizables() {
  return Object.keys(MODULOS).filter((k) => !MODULOS[k].soloServidor);
}
