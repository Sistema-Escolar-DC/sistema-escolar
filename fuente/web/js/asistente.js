// Asistente de configuración inicial: lleva al Director paso a paso por lo esencial de la escuela.
// Parte de valores genéricos (nada de ninguna escuela) y al final guarda todo junto, con una sola entrada en la bitácora.
import { $, $$, esc, toast, confirmar, icono } from './util.js';
import { CONFIG_CAMPOS, MESES, PAISES, configDeTextos, validarConfig, diffConfig, CONFIG_GRUPOS } from './compartido/config-escuela.js';
import { Editor, limpiarReferencias } from './config-ui.js';

const clonar = (o) => JSON.parse(JSON.stringify(o));
let abierto = false;

// ---------- propuestas ----------
const PAIS = {
  'El Salvador': ['USD', '$', 'Antes del monto', '1,234.50', 'DD/MM/AAAA', 'UTC-06:00'], 'Guatemala': ['GTQ', 'Q', 'Antes del monto', '1,234.50', 'DD/MM/AAAA', 'UTC-06:00'],
  'Honduras': ['HNL', 'L', 'Antes del monto', '1,234.50', 'DD/MM/AAAA', 'UTC-06:00'], 'Nicaragua': ['NIO', 'C$', 'Antes del monto', '1,234.50', 'DD/MM/AAAA', 'UTC-06:00'],
  'Costa Rica': ['CRC', '₡', 'Antes del monto', '1 234,50', 'DD/MM/AAAA', 'UTC-06:00'], 'Panamá': ['PAB', 'B/.', 'Antes del monto', '1,234.50', 'DD/MM/AAAA', 'UTC-05:00'],
  'México': ['MXN', '$', 'Antes del monto', '1,234.50', 'DD/MM/AAAA', 'UTC-06:00'], 'Colombia': ['COP', '$', 'Antes del monto', '1.234,50', 'DD/MM/AAAA', 'UTC-05:00'],
  'Ecuador': ['USD', '$', 'Antes del monto', '1.234,50', 'DD/MM/AAAA', 'UTC-05:00'], 'Perú': ['PEN', 'S/', 'Antes del monto', '1,234.50', 'DD/MM/AAAA', 'UTC-05:00'],
  'Chile': ['CLP', '$', 'Antes del monto', '1.234,50', 'DD/MM/AAAA', 'UTC-04:00'], 'Argentina': ['ARS', '$', 'Antes del monto', '1.234,50', 'DD/MM/AAAA', 'UTC-03:00'],
  'República Dominicana': ['DOP', 'RD$', 'Antes del monto', '1,234.50', 'DD/MM/AAAA', 'UTC-04:00'], 'España': ['EUR', '€', 'Después del monto', '1.234,50', 'DD/MM/AAAA', 'UTC+01:00'],
  'Estados Unidos': ['USD', '$', 'Antes del monto', '1,234.50', 'MM/DD/AAAA', 'UTC-05:00'],
};
const CLAVES_PAIS = ['moneda_codigo', 'moneda_simbolo', 'moneda_posicion', 'formato_numero', 'formato_fecha', 'zona_horaria'];

const grados = (pre, n, sufijo) => Array.from({ length: n }, (_, i) => `${i + 1}.º ${sufijo}`.replace('{p}', pre));
const ESTRUCTURAS = [
  { et: 'Educación Inicial, Primaria (1.º a 6.º) y Secundaria (1.º a 3.º año)', niveles: [['Educación Inicial', 'INI', ['Inicial 1', 'Inicial 2', 'Inicial 3']], ['Primaria', 'PRI', grados('', 6, 'grado')], ['Secundaria', 'SEC', grados('', 3, 'año')]] },
  { et: 'Solo primaria (1.º a 6.º grado)', niveles: [['Primaria', 'PRI', grados('', 6, 'grado')]] },
  { et: 'Parvularia, Educación Básica (1.º a 9.º grado) y Bachillerato (1.º y 2.º año)', niveles: [['Parvularia', 'PAR', ['Parvularia 4', 'Parvularia 5', 'Parvularia 6']], ['Educación Básica', 'BAS', grados('', 9, 'grado')], ['Bachillerato', 'BAC', grados('', 2, 'año')]] },
  { et: 'Primaria (1.º a 6.º grado) y Secundaria (7.º a 11.º grado)', niveles: [['Primaria', 'PRI', grados('', 6, 'grado')], ['Secundaria', 'SEC', [7, 8, 9, 10, 11].map((n) => `${n}.º grado`)]] },
  { et: 'Solo secundaria o bachillerato (1.º a 3.º año)', niveles: [['Secundaria', 'SEC', grados('', 3, 'año')]] },
];
const TURNOS = [
  ['Matutino', '07:00', '12:00'], ['Vespertino', '13:00', '18:00'], ['Tiempo completo', '07:00', '15:00'], ['Nocturno', '18:00', '22:00'],
];
const RUBROS = [
  ['Matrícula', 'Ingreso'], ['Cuota mensual', 'Ingreso'], ['Uniformes', 'Ingreso'], ['Material didáctico', 'Ingreso'], ['Constancias y certificados', 'Ingreso'], ['Actividades y festivales', 'Ingreso'],
  ['Salarios y prestaciones', 'Egreso'], ['Servicios básicos (agua, luz, teléfono)', 'Egreso'], ['Papelería y útiles', 'Egreso'], ['Mantenimiento y reparaciones', 'Egreso'], ['Limpieza', 'Egreso'], ['Actividades escolares', 'Egreso'],
];

const PASOS = [
  { id: 'bienvenida', titulo: 'Bienvenida', texto: true },
  { id: 'escuela', titulo: 'Su escuela', ayuda: 'Estos datos salen en el membrete de recibos, reportes y documentos. Puede dejar en blanco lo que no tenga.',
    campos: ['escuela_nombre', 'escuela_siglas', 'escuela_codigo', 'escuela_lema', 'escuela_direccion', 'escuela_telefono', 'escuela_correo', 'escuela_lugar', 'director_nombre', 'director_cargo'] },
  { id: 'imagen', titulo: 'Logos y colores', ayuda: 'Los logos se reducen solos. El color principal se usa en el menú y los botones.', campos: ['logo_izq', 'logo_der', 'color_primario', 'color_secundario', 'tema'] },
  { id: 'pais', titulo: 'País, moneda y formatos', ayuda: 'Al elegir el país se proponen la moneda, los formatos y la zona horaria; ajústelos si hace falta.', campos: ['pais', 'moneda_codigo', 'moneda_simbolo', 'moneda_posicion', 'formato_numero', 'formato_fecha', 'zona_horaria'], extra: 'pais' },
  { id: 'niveles', titulo: 'Niveles, grados y secciones', ayuda: 'Elija la estructura que más se parezca a la suya y luego agregue, quite o renombre lo que haga falta.', campos: ['secciones_nombres', 'secciones_max_alumnos'], tablas: ['niveles', 'grados'], extra: 'estructura' },
  { id: 'turnos', titulo: 'Turnos y año escolar', ayuda: 'Marque los turnos que tiene la escuela y ajuste sus horas. Los períodos se arman según el tipo que elija.', campos: ['hora_clase_min', 'anio_mes_inicio', 'anio_mes_fin', 'periodo_tipo'], tablas: ['turnos', 'periodos'], extra: 'turnos' },
  { id: 'dinero', titulo: 'Dinero y recibos', ayuda: 'Cómo se numeran los recibos y qué impuestos y métodos de pago se usan.', campos: ['recibo_serie', 'recibo_formato', 'recibo_digitos', 'recibo_reinicio'], tablas: ['impuestos', 'metodos_pago'], extra: 'rubros' },
  { id: 'modulos', titulo: 'Módulos', ayuda: 'Desmarque lo que su escuela no va a usar; se oculta del menú y se puede volver a activar cuando quiera.', campos: ['modulos_off'] },
  { id: 'seguridad', titulo: 'Seguridad y respaldos', ayuda: 'Valores recomendados ya puestos. Con 30 minutos de inactividad se cierra la sesión sola.', campos: ['seg_clave_min', 'seg_intentos_max', 'seg_bloqueo_min', 'seg_inactividad_min', 'resp_frecuencia', 'resp_copias', 'avisos_activo', 'avisos_destinatarios'] },
  { id: 'resumen', titulo: 'Resumen', resumen: true },
];

function aplicarPais(d, pais) {
  const p = PAIS[pais];
  if (!p) return;
  CLAVES_PAIS.forEach((k, i) => { d[k] = p[i]; });
}
function aplicarEstructura(d, est) {
  d.niveles = []; d.grados = [];
  est.niveles.forEach(([nombre, abrev, gs], i) => {
    const id = 'nv' + (i + 1);
    d.niveles.push({ id, nombre, abrev });
    gs.forEach((g, j) => d.grados.push({ id: `gr${i + 1}x${j + 1}`, nombre: g, nivel: id }));
  });
  limpiarReferencias(d);
}

export function sugerirAsistente(app) {
  const p = app.perfil();
  if (!p || p.usuario.rol !== 'Director' || abierto) return;
  if (configDeTextos(p.config).config_asistente !== 'pendiente') return;
  try { if (sessionStorage.getItem('se:asistente-omitido')) return; } catch { /* sin sessionStorage */ }
  abrirAsistente(app, {});
}

export async function abrirAsistente(app, { alTerminar } = {}) {
  if (abierto) return;
  abierto = true;
  const base = configDeTextos(app.perfil().config);
  const d = clonar(base);
  let paso = 0, errores = [], rubrosSel = new Set(), existentes = new Set();
  const puedeRubros = app.puede('rubros', 'escribir');
  if (puedeRubros) { try { (await app.datos.lista('rubros')).forEach((r) => existentes.add(String(r.nombre).toLowerCase())); } catch { /* sin datos locales */ } }

  const ov = document.createElement('div');
  ov.className = 'ov asist';
  ov.innerHTML = `<div class="modal wide asistente" role="dialog" aria-modal="true" aria-label="Asistente de configuración">
    <div class="mh"><h3>${icono('escuela')} Asistente de configuración</h3><span class="small muted" data-pos></span></div>
    <div class="progreso"><i></i></div><div class="mb" data-cuerpo></div>
    <div class="mf"><button class="btn ghost" data-omitir>Hacerlo después</button><span class="grow"></span><button class="btn" data-ant>Anterior</button><button class="btn primary" data-sig>Siguiente</button></div></div>`;
  document.body.appendChild(ov);
  const cuerpo = $('[data-cuerpo]', ov);

  const editor = new Editor({ app, estado: d, alCambiar: (k, estructural) => {
    if (k === 'pais') { aplicarPais(d, d.pais); pintar(); }
    else if (k === 'anio_mes_inicio' || k === 'anio_mes_fin' || k === 'periodo_tipo') { editor.armarPeriodos(); pintar(); }
    else if (estructural) { limpiarReferencias(d); pintar(); }
  } });
  editor.enlazar(cuerpo);

  const cambiosMapa = () => {
    const m = {};
    for (const c of diffConfig(base, d)) m[c.k] = d[c.k];
    return m;
  };
  const clavesPaso = (p) => (p.campos || []).concat(p.tablas || []);

  function extra(p) {
    if (p.extra === 'pais') return `<p class="small muted">Si su país no está en la lista, elija “Otro” y complete los datos a mano.</p>`;
    if (p.extra === 'estructura') return `<div class="card flat"><h4>Estructuras de ejemplo</h4><div class="stack">${ESTRUCTURAS.map((e, i) => `<div class="row between"><span>${esc(e.et)}</span><button class="btn sm" data-est="${i}">Usar esta</button></div>`).join('')}</div></div>`;
    if (p.extra === 'turnos') return `<div class="card flat"><h4>Agregar un turno de ejemplo</h4><div class="row">${TURNOS.map((t, i) => `<button class="btn sm" data-turno="${i}" ${d.turnos.some((x) => x.nombre === t[0]) ? 'disabled' : ''}>${esc(t[0])} ${esc(t[1])}–${esc(t[2])}</button>`).join('')}</div></div>`;
    if (p.extra === 'rubros') {
      if (!puedeRubros) return '';
      return `<div class="card flat"><h4>Rubros de ingreso y egreso sugeridos</h4><p class="small muted" style="margin:0 0 8px">Marque los que quiere crear en el catálogo (después puede editarlos o agregar los suyos en Catálogos › Rubros).</p>
        <div class="checks">${RUBROS.map(([n, t], i) => `<label class="chk"><input type="checkbox" data-rubro="${i}" ${existentes.has(n.toLowerCase()) ? 'disabled' : rubrosSel.has(i) ? 'checked' : ''}> ${esc(n)} <span class="tag ${t === 'Ingreso' ? 'ok' : 'warn'}">${t}</span>${existentes.has(n.toLowerCase()) ? ' <span class="small muted">(ya existe)</span>' : ''}</label>`).join('')}</div></div>`;
    }
    return '';
  }

  function resumen() {
    const lista = diffConfig(base, d);
    const grupos = CONFIG_GRUPOS.map((g) => [g, lista.filter((x) => x.grupo === g.id)]).filter(([, l]) => l.length);
    return `<p>Esto es lo que se va a guardar. Todo lo demás queda con valores genéricos y se puede cambiar cuando quiera en <b>Configuración</b> (personal y permisos, inventario, roles propios, documentos, etc.).</p>
      ${grupos.length ? grupos.map(([g, l]) => `<div class="card flat" style="margin-bottom:8px"><h4>${esc(g.titulo)} <span class="tag b2">${l.length}</span></h4><ul class="small" style="margin:0;padding-left:18px">${l.slice(0, 12).map((c) => `<li>${esc(c.et)}: <span class="muted">${esc(c.antes)}</span> → <b>${esc(c.despues)}</b></li>`).join('')}${l.length > 12 ? `<li>…y ${l.length - 12} más</li>` : ''}</ul></div>`).join('') : '<div class="alert info">No cambió ninguna opción: se guardará la configuración de fábrica.</div>'}
      ${rubrosSel.size ? `<div class="card flat"><h4>Rubros que se van a crear <span class="tag b2">${rubrosSel.size}</span></h4><p class="small" style="margin:0">${[...rubrosSel].map((i) => esc(RUBROS[i][0])).join(', ')}</p></div>` : ''}`;
  }

  function pintar() {
    const p = PASOS[paso];
    $('[data-pos]', ov).textContent = `Paso ${paso + 1} de ${PASOS.length} · ${p.titulo}`;
    $('.progreso i', ov).style.width = Math.round(((paso + 1) / PASOS.length) * 100) + '%';
    $('[data-ant]', ov).disabled = paso === 0;
    $('[data-sig]', ov).textContent = paso === PASOS.length - 1 ? 'Guardar y terminar' : paso === 0 ? 'Empezar' : 'Siguiente';
    const aviso = errores.length ? `<div class="alert bad" style="margin-bottom:12px"><ul style="margin:0;padding-left:18px">${errores.slice(0, 6).map((e) => `<li>${esc(e.mensaje)}</li>`).join('')}</ul></div>` : '';
    if (p.texto) {
      cuerpo.innerHTML = `<h3 style="margin-top:0">Vamos a dejar el sistema a la medida de su escuela</h3>
        <p>En pocos pasos define el nombre y los logos, el país y la moneda, los niveles y grados, los turnos, cómo se numeran los recibos y la seguridad. Los valores iniciales son genéricos: ningún dato de otra escuela.</p>
        <ul><li>Puede volver atrás en cualquier momento.</li><li>Nada se guarda hasta el último paso.</li><li>Todo se puede cambiar después en <b>Configuración</b>, y cada cambio queda en la bitácora.</li></ul>`;
      return;
    }
    if (p.resumen) { cuerpo.innerHTML = aviso + resumen(); return; }
    const simples = (p.campos || []).map((k) => CONFIG_CAMPOS[k]).filter((c) => c.t !== 'tabla');
    cuerpo.innerHTML = `${aviso}<p class="muted" style="margin-top:0">${esc(p.ayuda)}</p>
      <div class="${simples.some((c) => c.t === 'modulos') ? 'stack' : 'fgrid'} cfg-campos">${simples.map((c) => editor.campoHtml(c)).join('')}</div>
      ${(p.tablas || []).map((k) => `<div style="margin-top:14px">${editor.campoHtml(CONFIG_CAMPOS[k])}</div>`).join('')}
      <div style="margin-top:14px">${extra(p)}</div>`;
  }

  cuerpo.addEventListener('click', (e) => {
    const est = e.target.closest('[data-est]'), tu = e.target.closest('[data-turno]');
    if (est) { aplicarEstructura(d, ESTRUCTURAS[Number(est.dataset.est)]); pintar(); }
    if (tu) {
      const [nombre, entrada, salida] = TURNOS[Number(tu.dataset.turno)];
      d.turnos.push({ id: 'tu' + Math.random().toString(36).slice(2, 8), nombre, entrada, salida, responsable: '', cargo: '' }); pintar();
    }
  });
  cuerpo.addEventListener('change', (e) => {
    const r = e.target.closest('[data-rubro]');
    if (r) { r.checked ? rubrosSel.add(Number(r.dataset.rubro)) : rubrosSel.delete(Number(r.dataset.rubro)); }
  });

  const cerrar = () => { ov.remove(); abierto = false; };
  $('[data-omitir]', ov).onclick = () => { try { sessionStorage.setItem('se:asistente-omitido', '1'); } catch { /* ok */ } cerrar(); toast('Puede abrir el asistente cuando quiera desde Configuración.', ''); };
  $('[data-ant]', ov).onclick = () => { errores = []; paso = Math.max(0, paso - 1); pintar(); };
  $('[data-sig]', ov).onclick = async () => {
    const p = PASOS[paso];
    const v = validarConfig(base, cambiosMapa(), editor.ctx());
    if (paso < PASOS.length - 1) {
      const mias = new Set(clavesPaso(p));
      errores = v.errores.filter((x) => mias.has(x.k));
      if (errores.length) { pintar(); return; }
      errores = []; paso++; pintar(); cuerpo.scrollTop = 0; return;
    }
    errores = v.errores;
    if (errores.length) { pintar(); return; }
    const btn = $('[data-sig]', ov); btn.disabled = true; btn.textContent = 'Guardando…';
    try {
      const mapa = cambiosMapa(); mapa.config_asistente = 'completo';
      const r = await app.api('config.guardar', { config: mapa, rev: base.config_rev, origen: 'asistente', nota: 'Asistente de configuración inicial' });
      let creados = 0;
      for (const i of rubrosSel) {
        try { await app.datos.guardar('rubros', null, { nombre: RUBROS[i][0], tipo: RUBROS[i][1], precio: null, estado: 'Activo' }); creados++; } catch { /* ya existía o sin permiso */ }
      }
      if (creados) app.sync.pedir();
      await app.actualizarPerfil({ config: r.config });
      cerrar();
      toast('Configuración inicial guardada' + (creados ? ` y ${creados} rubros creados` : ''), 'ok', 7000);
      if (alTerminar) alTerminar();
      if (location.hash !== '#/inicio') location.hash = '#/inicio';
    } catch (err) {
      errores = [{ k: '', mensaje: (err && err.message) || 'No se pudo guardar.' }]; pintar();
      btn.disabled = false; btn.textContent = 'Guardar y terminar';
    }
  };
  pintar();
}
