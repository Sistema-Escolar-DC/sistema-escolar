// Editor de configuración: dibuja y lee cada tipo de opción (texto, número, dinero, colores, imágenes, listas, tablas…).
// Lo usan la pantalla de Configuración y el asistente inicial. Trabaja sobre un objeto `estado` (configuración tipada).
import { esc, $, $$, modal, confirmar, toast, icono } from './util.js';
import { ROLES, aCentavos, centavosATexto, formatoDinero } from './compartido/comun.js';
import {
  CONFIG_CAMPOS, CONFIG_ORDEN, MESES, MAX_LOGO, NIVELES_PERMISO, VARIABLES_BASE, VARIABLES_DOC, rellenarPlantilla,
  filaNueva, usosDeFila, etiquetaFila, opcionesDe, generarPeriodos, generarBloques, validarConfig,
} from './compartido/config-escuela.js';
import { itemsMenu } from './registro.js';

const dos = (n) => String(n).padStart(2, '0');
const quitarDe = (arr, x) => arr.filter((y) => y !== x);

// ---------- lectura/escritura de valores de texto ----------
export function bpATexto(bp) { return (Math.floor(bp / 100)) + '.' + dos(bp % 100); }
export function textoABp(t) {
  const m = /^(\d{1,3})(?:\.(\d{1,2}))?$/.exec(String(t).trim().replace(',', '.').replace('%', ''));
  return m ? Number(m[1]) * 100 + Number((m[2] || '').padEnd(2, '0') || 0) : NaN;
}

// Imagen del usuario -> PNG o JPG pequeño (cabe en una celda de Sheets).
export function reducirImagen(archivo) {
  return new Promise((ok, mal) => {
    if (!/^image\/(png|jpeg|webp)$/.test(archivo.type)) return mal(new Error('Use una imagen PNG, JPG o WEBP.'));
    if (archivo.size > 5e6) return mal(new Error('La imagen pesa demasiado (máximo 5 MB).'));
    const lector = new FileReader();
    lector.onerror = () => mal(new Error('No se pudo leer la imagen.'));
    lector.onload = () => {
      const img = new Image();
      img.onerror = () => mal(new Error('El archivo no es una imagen válida.'));
      img.onload = () => {
        for (const tipo of ['image/png', 'image/jpeg']) {
          for (const lado of [220, 170, 130, 100, 70]) {
            const k = Math.min(1, lado / Math.max(img.width, img.height));
            const c = document.createElement('canvas');
            c.width = Math.max(1, Math.round(img.width * k)); c.height = Math.max(1, Math.round(img.height * k));
            const g = c.getContext('2d');
            if (tipo === 'image/jpeg') { g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height); }
            g.drawImage(img, 0, 0, c.width, c.height);
            const url = c.toDataURL(tipo, 0.85);
            if (url.length <= MAX_LOGO - 500) return ok(url);
          }
        }
        mal(new Error('La imagen es demasiado compleja: use un logo más simple.'));
      };
      img.src = lector.result;
    };
    lector.readAsDataURL(archivo);
  });
}

export function limpiarReferencias(estado) {   // quita referencias a filas que ya no existen (al cambiar niveles, grados, turnos…)
  for (const k of CONFIG_ORDEN) {
    const c = CONFIG_CAMPOS[k];
    if (c.t !== 'tabla') continue;
    for (const col of c.cols) {
      if (!col.de) continue;
      const ids = (estado[col.de] || []).map((f) => f.id);
      if (col.t === 'multi') estado[k].forEach((f) => { f[col.k] = (f[col.k] || []).filter((x) => ids.includes(x)); });
      else if (col.opc) estado[k].forEach((f) => { if (f[col.k] && !ids.includes(f[col.k])) f[col.k] = ''; });
      else estado[k] = estado[k].filter((f) => ids.includes(f[col.k]));
    }
  }
}

export class Editor {
  constructor({ app, estado, alCambiar }) {
    this.app = app; this.estado = estado; this.alCambiar = alCambiar || (() => {});
  }

  // --- datos de apoyo para listas desplegables ---
  modulos() { return Object.keys(this.app.esquema).filter((k) => !this.app.esquema[k].soloServidor).map((k) => ({ clave: k, titulo: this.app.esquema[k].titulo })); }
  rutas() {
    const v = new Map([['inicio', 'Inicio']]);
    for (const it of itemsMenu()) if (!v.has(it.ruta)) v.set(it.ruta, it.titulo);
    return [...v].map(([ruta, titulo]) => ({ ruta, titulo }));
  }
  ctx() { return { modulos: this.modulos().map((m) => m.clave), rutas: this.rutas().map((r) => r.ruta), roles: this.estado.roles_personalizados.map((r) => r.nombre) }; }
  menuEfectivo() {   // orden guardado primero; lo que no está en la lista, al final con su orden de fábrica
    const todas = itemsMenu(), orden = this.estado.menu_orden;
    const vistos = new Set(), out = [];
    for (const r of orden) { const it = todas.find((x) => x.ruta === r); if (it && !vistos.has(r)) { vistos.add(r); out.push(it); } }
    for (const it of todas) if (!vistos.has(it.ruta)) { vistos.add(it.ruta); out.push(it); }
    return out;
  }
  filasDe(tabla) { return this.estado[tabla] || []; }
  etiquetaRef(col, id) {
    const c = CONFIG_CAMPOS[col.de], f = this.filasDe(col.de).find((x) => x.id === id);
    return f ? etiquetaFila(c, f) : '';
  }

  // --- control de un valor (campo suelto o columna de tabla) ---
  controlHtml(c, v, pref = '') {
    const id = pref + 'c_' + c.k, ent = (h) => `<label class="f" for="${id}">${esc(c.et)}${c.req ? ' *' : ''}${h}</label>`;
    const ayuda = c.ayuda ? `<span class="ayuda">${esc(c.ayuda)}</span>` : '';
    switch (c.t) {
      case 'bool': return `<label class="f chk"><input type="checkbox" id="${id}" ${v ? 'checked' : ''}> ${esc(c.et)}</label>${ayuda}`;
      case 'textoLargo': return ent(`<textarea class="i" id="${id}" rows="${c.max > 500 ? 6 : 3}" maxlength="${c.max || 2000}">${esc(v)}</textarea>`) + ayuda;
      case 'numero': return ent(`<input class="i num" id="${id}" type="number" step="1" min="${c.min ?? ''}" max="${c.max ?? ''}" value="${esc(v)}">`) + ayuda;
      case 'dinero': return ent(`<input class="i num" id="${id}" inputmode="decimal" value="${esc(centavosATexto(v))}" placeholder="0.00" autocomplete="off">`) + ayuda;
      case 'porcentaje': return ent(`<input class="i num" id="${id}" inputmode="decimal" value="${esc(bpATexto(v))}" placeholder="0.00" autocomplete="off">`) + ayuda;
      case 'hora': return ent(`<input class="i" id="${id}" type="time" value="${esc(v)}">`) + ayuda;
      case 'fecha': return ent(`<input class="i" id="${id}" type="date" value="${esc(v)}">`) + ayuda;
      case 'fechaflex': return ent(`<input class="i" id="${id}" value="${esc(v)}" placeholder="MM-DD o AAAA-MM-DD" maxlength="10" autocomplete="off">`) + ayuda;
      case 'color': return ent(`<input class="i color" id="${id}" type="color" value="${esc(v || '#000000')}">`) + ayuda;
      case 'correo': return ent(`<input class="i" id="${id}" type="email" value="${esc(v)}" maxlength="200" autocomplete="off">`) + ayuda;
      case 'mesdia': {
        const [m, d] = String(v).split('-');
        return ent(`<span class="row" style="gap:6px"><input class="i num" data-md="d" type="number" min="1" max="31" style="width:70px" value="${esc(Number(d) || '')}" aria-label="Día"><select class="i" data-md="m" id="${id}" aria-label="Mes">${MESES.map((x, i) => `<option value="${dos(i + 1)}" ${m === dos(i + 1) ? 'selected' : ''}>${x}</option>`).join('')}</select></span>`) + ayuda;
      }
      case 'lista': case 'rol': {
        const ops = opcionesDe(c, this.ctx());
        return ent(`<select class="i" id="${id}">${c.opc ? '<option value=""></option>' : ''}${ops.map((o) => `<option ${o === v ? 'selected' : ''}>${esc(o)}</option>`).join('')}</select>`) + ayuda;
      }
      case 'ruta': return ent(`<select class="i" id="${id}">${this.rutas().map((r) => `<option value="${esc(r.ruta)}" ${r.ruta === v ? 'selected' : ''}>${esc(r.titulo)}</option>`).join('')}</select>`) + ayuda;
      case 'ref': {
        const ops = this.filasDe(c.de);
        return ent(`<select class="i" id="${id}"><option value=""></option>${ops.map((f) => `<option value="${esc(f.id)}" ${f.id === v ? 'selected' : ''}>${esc(etiquetaFila(CONFIG_CAMPOS[c.de], f))}</option>`).join('')}</select>`) + ayuda;
      }
      case 'imagen': return `<div class="f"><span>${esc(c.et)}</span><div class="row"><span class="imgbox">${v ? `<img src="${esc(v)}" alt="">` : '<span class="small muted">Sin imagen</span>'}</span>
        <input type="hidden" data-img value="${esc(v)}"><label class="btn sm">${icono('subir')} Elegir…<input type="file" accept="image/png,image/jpeg,image/webp" data-img-file class="sr-only"></label>
        <button type="button" class="btn sm" data-img-quitar ${v ? '' : 'hidden'}>Quitar</button></div></div>${ayuda}`;
      case 'etiquetas': return `<div class="f"><span>${esc(c.et)}</span><div class="chips">${v.map((x) => this.chip(x)).join('')}</div>
        <div class="row"><input class="i" data-chip-nuevo maxlength="${c.maxLen || 60}" placeholder="Escriba y presione Enter" autocomplete="off" style="flex:1;min-width:140px"><button type="button" class="btn sm" data-chip-add>${icono('mas')} Agregar</button></div></div>${ayuda}`;
      case 'multi': {
        const ops = c.de ? this.filasDe(c.de).map((f) => [f.id, etiquetaFila(CONFIG_CAMPOS[c.de], f)]) : opcionesDe(c, this.ctx()).map((o) => [o, o]);
        return `<div class="f"><span>${esc(c.et)}</span><div class="checks">${ops.map(([val, et]) => `<label class="chk"><input type="checkbox" value="${esc(val)}" ${v.includes(val) ? 'checked' : ''}> ${esc(et)}</label>`).join('') || '<span class="small muted">Primero cree elementos en la tabla relacionada.</span>'}</div></div>${ayuda}`;
      }
      case 'modulos': return `<div class="checks col">${this.modulos().map((m) => `<label class="chk"><input type="checkbox" value="${esc(m.clave)}" ${v.includes(m.clave) ? '' : 'checked'}> ${esc(m.titulo)}</label>`).join('')}</div>`;
      case 'menu': return `<ol class="orden">${this.menuEfectivo().map((it) => `<li data-ruta="${esc(it.ruta)}"><span class="tag">${esc(it.seccion)}</span> <span class="grow">${esc(it.titulo)}</span>
        <button type="button" class="ib" data-mover="-1" aria-label="Subir">▲</button><button type="button" class="ib" data-mover="1" aria-label="Bajar">▼</button></li>`).join('')}</ol>`;
      case 'matriz': {
        const mods = this.modulos();
        return `<div class="f"><span>${esc(c.et)}</span><table class="t matriz"><tbody>${mods.map((m) => `<tr><td>${esc(m.titulo)}</td><td><select class="i" data-m="${esc(m.clave)}"><option value="">Hereda del rol base</option>${Object.entries(NIVELES_PERMISO).map(([k, t]) => `<option value="${k}" ${v[m.clave] === k ? 'selected' : ''}>${esc(t)}</option>`).join('')}</select></td></tr>`).join('')}</tbody></table></div>${ayuda}`;
      }
      default: return ent(`<input class="i" id="${id}" value="${esc(v)}" maxlength="${c.max || 200}" autocomplete="off">`) + ayuda;
    }
  }
  chip(x) { return `<span class="chip" data-v="${esc(x)}">${esc(x)}<button type="button" data-chip-del aria-label="Quitar ${esc(x)}">×</button></span>`; }

  leer(wrap, c) {
    const q = (s) => wrap.querySelector(s);
    switch (c.t) {
      case 'bool': return q('input[type=checkbox]').checked;
      case 'numero': { const r = q('input').value.trim(); return r === '' ? NaN : Number(r); }
      case 'dinero': { const r = q('input').value.trim(); if (!r) return 0; const n = aCentavos(r); return n === null ? NaN : n; }
      case 'porcentaje': { const r = q('input').value.trim(); return r ? textoABp(r) : 0; }
      case 'imagen': return q('[data-img]').value;
      case 'etiquetas': return $$('.chip', wrap).map((x) => x.dataset.v);
      case 'multi': return $$('input[type=checkbox]:checked', wrap).map((x) => x.value);
      case 'modulos': return $$('input[type=checkbox]:not(:checked)', wrap).map((x) => x.value);
      case 'menu': return $$('li', wrap).map((x) => x.dataset.ruta);
      case 'matriz': { const o = {}; $$('select[data-m]', wrap).forEach((s) => { if (s.value) o[s.dataset.m] = s.value; }); return o; }
      case 'mesdia': { const d = Number(q('[data-md=d]').value); return q('[data-md=m]').value + '-' + (d ? dos(d) : '00'); }
      default: return q('input,select,textarea').value;
    }
  }

  // Acciones de los controles compuestos (chips, imagen, orden). `aviso(wrap)` se llama cuando cambia el valor.
  enlazarControles(root, aviso) {
    root.addEventListener('click', async (e) => {
      const t = e.target.closest('[data-chip-del],[data-chip-add],[data-img-quitar],[data-mover]');
      if (!t) return;
      const wrap = t.closest('.cfg-campo');
      if (t.hasAttribute('data-chip-del')) { t.closest('.chip').remove(); aviso(wrap); }
      else if (t.hasAttribute('data-chip-add')) this.agregarChip(wrap, aviso);
      else if (t.hasAttribute('data-img-quitar')) { wrap.querySelector('[data-img]').value = ''; wrap.querySelector('.imgbox').innerHTML = '<span class="small muted">Sin imagen</span>'; t.hidden = true; aviso(wrap); }
      else if (t.dataset.mover) {
        const li = t.closest('li'), d = Number(t.dataset.mover);
        const otro = d < 0 ? li.previousElementSibling : li.nextElementSibling;
        if (otro) { d < 0 ? li.parentNode.insertBefore(li, otro) : li.parentNode.insertBefore(otro, li); aviso(wrap); }
      }
    });
    root.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' && e.target.matches('[data-chip-nuevo]')) { e.preventDefault(); this.agregarChip(e.target.closest('.cfg-campo'), aviso); }
    });
    root.addEventListener('change', async (e) => {
      if (e.target.matches('[data-img-file]')) {
        const wrap = e.target.closest('.cfg-campo'), f = e.target.files[0];
        if (!f) return;
        try {
          const url = await reducirImagen(f);
          wrap.querySelector('[data-img]').value = url;
          wrap.querySelector('.imgbox').innerHTML = `<img src="${esc(url)}" alt="">`;
          wrap.querySelector('[data-img-quitar]').hidden = false;
          aviso(wrap);
        } catch (err) { toast(err.message, 'err'); }
        e.target.value = '';
      }
    });
  }
  agregarChip(wrap, aviso) {
    const inp = wrap.querySelector('[data-chip-nuevo]'), t = inp.value.trim();
    if (!t) return;
    const ya = $$('.chip', wrap).some((x) => x.dataset.v.toLowerCase() === t.toLowerCase());
    if (ya) { toast('“' + t + '” ya está en la lista.', 'err'); return; }
    wrap.querySelector('.chips').insertAdjacentHTML('beforeend', this.chip(t));
    inp.value = ''; inp.focus(); aviso(wrap);
  }

  // --- campo de primer nivel ---
  campoHtml(c, opc = {}) {
    if (c.t === 'nota') return `<div class="alert info small">${esc(c.texto)} ${c.enlace ? `<a href="${esc(c.enlace)}">Abrir catálogo</a>` : ''}</div>`;
    if (c.t === 'tabla') return this.tablaHtml(c, opc);
    return `<div class="cfg-campo ${c.t === 'textoLargo' || c.t === 'modulos' || c.t === 'menu' ? 'ancho' : ''}" data-campo="${esc(c.k)}">${this.controlHtml(c, this.estado[c.k])}${c.vars ? this.chipsVariables(c) : ''}<span class="ferr" data-err="${esc(c.k)}"></span></div>`;
  }
  chipsVariables(c) {
    return `<div class="vars small muted">Variables: ${c.vars.map((v) => `<button type="button" class="chip var" data-var="${esc(v)}">{${esc(v)}}</button>`).join(' ')}</div>`;
  }

  // Enlaza la pantalla completa: los cambios se guardan en `estado` al instante.
  enlazar(root) {
    const actualizar = (wrap) => {
      if (!wrap || !wrap.dataset.campo) return;
      const c = CONFIG_CAMPOS[wrap.dataset.campo];
      if (!c) return;
      this.estado[c.k] = this.leer(wrap, c);
      const err = wrap.querySelector('.ferr'); if (err) err.textContent = '';
      this.alCambiar(c.k, false);
    };
    root.addEventListener('input', (e) => { if (e.target.closest('.cfg-campo') && !e.target.matches('[data-chip-nuevo],[type=file],select,[type=checkbox],[type=color]')) actualizar(e.target.closest('.cfg-campo')); });
    root.addEventListener('change', (e) => { if (e.target.closest('.cfg-campo') && !e.target.matches('[data-chip-nuevo],[data-img-file]')) actualizar(e.target.closest('.cfg-campo')); });
    this.enlazarControles(root, actualizar);
    root.addEventListener('click', (e) => {
      const v = e.target.closest('[data-var]');
      if (v) { const ta = v.closest('.cfg-campo').querySelector('textarea,input'); this.insertar(ta, '{' + v.dataset.var + '}'); actualizar(v.closest('.cfg-campo')); return; }
      const t = e.target.closest('[data-t]');
      if (t) this.accionTabla(t, root);
    });
  }
  insertar(el, txt) {
    const a = el.selectionStart ?? el.value.length, b = el.selectionEnd ?? el.value.length;
    el.value = el.value.slice(0, a) + txt + el.value.slice(b);
    el.focus(); el.selectionStart = el.selectionEnd = a + txt.length;
  }

  // --- tablas ---
  textoCol(col, v) {
    switch (col.t) {
      case 'bool': return v ? 'Sí' : 'No';
      case 'dinero': return formatoDinero(v);
      case 'porcentaje': return bpATexto(v) + ' %';
      case 'ref': return this.etiquetaRef(col, v) || '—';
      case 'multi': return col.de ? (v || []).map((x) => this.etiquetaRef(col, x)).filter(Boolean).join(', ') || 'Todos' : (v || []).join(', ') || '—';
      case 'mesdia': { const [m, d] = String(v).split('-'); return Number(d) + ' de ' + (MESES[Number(m) - 1] || '').toLowerCase(); }
      case 'ruta': return (this.rutas().find((r) => r.ruta === v) || { titulo: v }).titulo;
      case 'matriz': return Object.keys(v || {}).length ? Object.keys(v).length + ' módulo(s) con reglas' : 'Hereda todo';
      case 'color': return `<span class="sw" style="background:${esc(v)}"></span>`;
      default: { const s = String(v ?? ''); return s.length > 60 ? s.slice(0, 60) + '…' : s || '—'; }
    }
  }
  tablaHtml(c, opc = {}) {
    const cols = (c.resumen || c.cols.slice(0, 3).map((x) => x.k)).map((k) => c.cols.find((x) => x.k === k)).filter(Boolean);
    const filas = this.estado[c.k];
    const gens = { bloques: 'Generar bloques', plan: 'Asignar materias a grados' };
    const puedeAgregar = filas.length < (c.max || 200);
    return `<div class="cfg-tabla" data-tabla="${esc(c.k)}"><div class="row between">${opc.sinTitulo ? '<span></span>' : `<h4 style="margin:0">${esc(c.et)}</h4>`}<div class="row">
      ${c.k === 'periodos' ? '<button type="button" class="btn sm" data-t="periodos">Armar períodos según el tipo</button>' : ''}
      ${c.generador ? `<button type="button" class="btn sm" data-t="${c.generador}">${gens[c.generador]}</button>` : ''}
      <button type="button" class="btn sm primary" data-t="agregar" ${puedeAgregar ? '' : 'disabled'}>${icono('mas')} Agregar</button></div></div>
      <div class="tw"><table class="t"><thead><tr>${cols.map((x) => `<th>${esc(x.et.replace(/ \(.*/, ''))}</th>`).join('')}<th></th></tr></thead><tbody>
      ${filas.length ? filas.map((f) => `<tr data-fid="${esc(f.id)}">${cols.map((x) => `<td>${this.textoCol(x, f[x.k])}</td>`).join('')}<td class="acts">
        <button type="button" class="ib" data-t="subir" aria-label="Subir">▲</button><button type="button" class="ib" data-t="bajar" aria-label="Bajar">▼</button>
        <button type="button" class="ib" data-t="editar" aria-label="Editar">${icono('editar')}</button><button type="button" class="ib del" data-t="borrar" aria-label="Quitar">${icono('borrar')}</button></td></tr>`).join('')
        : `<tr><td colspan="${cols.length + 1}" class="empty">Sin elementos todavía. Use “Agregar”.</td></tr>`}</tbody></table></div>
      <span class="ferr" data-err="${esc(c.k)}"></span>${c.ayuda ? `<span class="ayuda">${esc(c.ayuda)}</span>` : ''}</div>`;
  }

  async accionTabla(t, root) {
    const caja = t.closest('.cfg-tabla');
    if (!caja) return;
    const k = caja.dataset.tabla, c = CONFIG_CAMPOS[k], filas = this.estado[k];
    const fid = t.closest('tr') && t.closest('tr').dataset.fid;
    const i = filas.findIndex((f) => f.id === fid);
    const cambio = () => { this.alCambiar(k, true); };
    switch (t.dataset.t) {
      case 'agregar': return this.editarFila(c, null, cambio);
      case 'editar': return this.editarFila(c, filas[i], cambio);
      case 'subir': if (i > 0) { [filas[i - 1], filas[i]] = [filas[i], filas[i - 1]]; cambio(); } return;
      case 'bajar': if (i >= 0 && i < filas.length - 1) { [filas[i + 1], filas[i]] = [filas[i], filas[i + 1]]; cambio(); } return;
      case 'borrar': {
        const f = filas[i];
        if (c.protegidos && f[c.protegidos]) { toast('Este campo viene de fábrica: no se puede quitar, pero sí ocultar (edítelo).', 'err'); return; }
        const usos = usosDeFila(this.estado, k, f.id);
        if (usos.length) { toast('No se puede quitar: lo usa ' + usos.map((u) => `${u.etiqueta} (${u.n})`).join(', ') + '. Cámbielo allí primero.', 'err', 8000); return; }
        const pide = ['roles_personalizados', 'niveles', 'turnos', 'grados', 'plan_cuentas'].includes(k);
        if (pide && !(await confirmar(`¿Quitar “${etiquetaFila(c, f)}”?`, { si: 'Quitar', peligro: true }))) return;
        filas.splice(i, 1); cambio(); return;
      }
      case 'periodos': if (this.armarPeriodos()) cambio(); else toast('Con el tipo “Personalizado” los períodos se arman a mano.', 'err'); return;
      case 'bloques': return this.generarBloquesUI(cambio);
      case 'plan': return this.generarPlanUI(cambio);
    }
  }

  // Reparte los meses del año escolar en el tipo de períodos elegido. false si el tipo es “Personalizado”.
  armarPeriodos() {
    const nuevos = generarPeriodos(this.estado.periodo_tipo, MESES.indexOf(this.estado.anio_mes_inicio) + 1, MESES.indexOf(this.estado.anio_mes_fin) + 1);
    if (!nuevos.length) return false;
    this.estado.periodos = nuevos;
    return true;
  }

  editarFila(c, fila, cambio) {
    const nueva = !fila;
    const f = fila || filaNueva(c);
    const m = modal({
      titulo: (nueva ? 'Agregar · ' : 'Editar · ') + c.et, ancho: 'wide',
      cuerpo: `<div class="fgrid" data-fila>${c.cols.map((col) => `<div class="cfg-campo ${col.t === 'textoLargo' || col.t === 'matriz' || col.t === 'multi' ? 'full' : ''}" data-campo="${esc(col.k)}">${this.controlHtml(col, f[col.k], 'f_')}${col.vars ? this.chipsVariables(col) : ''}</div>`).join('')}</div>
        ${c.vistaPrevia ? '<div class="vars small muted" style="margin-top:8px"></div><div class="card flat" style="margin-top:12px"><h4>Vista previa con datos de ejemplo</h4><div class="pre" data-previa></div></div>' : ''}
        <div class="alert bad hidden" data-msg style="margin-top:12px"></div>`,
      pie: '<button class="btn" data-no>Cancelar</button><button class="btn primary" data-si>Aceptar</button>',
    });
    const cuerpo = m.el.querySelector('[data-fila]');
    const previa = () => {
      const pv = m.el.querySelector('[data-previa]');
      if (!pv) return;
      const tipo = m.el.querySelector('#f_c_tipo').value;
      const txt = m.el.querySelector('#f_c_texto').value;
      pv.textContent = rellenarPlantilla(txt, this.ejemplo(tipo));
      const dis = VARIABLES_BASE.concat(VARIABLES_DOC[tipo] || []);
      const vars = m.el.querySelector('.vars');
      if (vars) vars.innerHTML = 'Variables para este tipo: ' + dis.map((v) => `<button type="button" class="chip var" data-var="${esc(v)}">{${esc(v)}}</button>`).join(' ');
    };
    this.enlazarControles(cuerpo, () => {});
    cuerpo.addEventListener('input', previa); cuerpo.addEventListener('change', previa);
    m.el.addEventListener('click', (e) => {
      const v = e.target.closest('[data-var]');
      if (v) { this.insertar(m.el.querySelector('textarea'), '{' + v.dataset.var + '}'); previa(); }
    });
    if (c.vistaPrevia) previa();
    m.el.querySelector('[data-no]').onclick = m.cerrar;
    m.el.querySelector('[data-si]').onclick = () => {
      const nuevaFila = { id: f.id };
      for (const col of c.cols) nuevaFila[col.k] = this.leer(cuerpo.querySelector(`[data-campo="${col.k}"]`), col);
      const lista = nueva ? this.estado[c.k].concat([nuevaFila]) : this.estado[c.k].map((x) => (x.id === f.id ? nuevaFila : x));
      const r = validarConfig(this.estado, { [c.k]: lista }, this.ctx());
      const propios = r.errores.filter((e) => e.k === c.k);
      if (propios.length) { const a = m.el.querySelector('[data-msg]'); a.textContent = propios.map((e) => e.mensaje.replace(/^.*?\(fila \d+\) › /, '')).join(' · '); a.classList.remove('hidden'); return; }
      this.estado[c.k] = r.config[c.k];
      m.cerrar(); cambio();
    };
  }

  ejemplo(tipo) {
    const e = this.estado;
    const base = { escuela: e.escuela_nombre, siglas: e.escuela_siglas || 'CE', codigo: e.escuela_codigo || '00000', lema: e.escuela_lema, direccion: e.escuela_direccion || 'Calle Principal 123', telefono: e.escuela_telefono || '2222-0000', correo: e.escuela_correo || 'escuela@ejemplo.org', director: e.director_nombre || 'Nombre del Director', cargo_director: e.director_cargo, lugar: e.escuela_lugar || 'Ciudad', fecha: new Date().toLocaleDateString('es'), anio: String(new Date().getFullYear()) };
    const extra = { nombre: 'María Pérez', cargo: 'Docente', documento: '0000000-0', fecha_ingreso: '01/02/2020', nombre_estudiante: 'Juan Gómez', grado: '3.º grado', seccion: 'A', anio_escolar: String(new Date().getFullYear()), responsable: 'Carlos López', estudiante: 'Juan Gómez', concepto: 'cuota de marzo', monto: formatoDinero(2500), vencimiento: '05/03', bien: 'Escritorio', codigo_bien: 'MOB-0001', estado: 'Bueno', motivo: 'Deterioro' };
    return Object.assign(base, extra);
  }

  generarBloquesUI(cambio) {
    const turnos = this.estado.turnos;
    const m = modal({
      titulo: 'Generar bloques del horario',
      cuerpo: `<div class="fgrid"><label class="f">Turno<select class="i" id="gb_t">${turnos.map((t) => `<option value="${esc(t.id)}">${esc(t.nombre)} (${esc(t.entrada)}–${esc(t.salida)})</option>`).join('')}</select></label>
        <label class="f">Duración de cada clase (minutos)<input class="i num" id="gb_c" type="number" min="15" max="180" value="${this.estado.hora_clase_min}"></label>
        <label class="f">Duración del recreo (minutos, 0 = sin recreo)<input class="i num" id="gb_r" type="number" min="0" max="60" value="20"></label>
        <label class="f">Recreo después de cuántas clases<input class="i num" id="gb_n" type="number" min="1" max="8" value="3"></label></div>
        <p class="small muted" style="margin-bottom:0">Reemplaza los bloques que ya tenga ese turno.</p>`,
      pie: '<button class="btn" data-no>Cancelar</button><button class="btn primary" data-si>Generar</button>',
    });
    m.el.querySelector('[data-no]').onclick = m.cerrar;
    m.el.querySelector('[data-si]').onclick = () => {
      const t = turnos.find((x) => x.id === m.el.querySelector('#gb_t').value);
      const nuevos = generarBloques(t, Number(m.el.querySelector('#gb_c').value) || 45, Number(m.el.querySelector('#gb_r').value) || 0, Number(m.el.querySelector('#gb_n').value) || 3);
      this.estado.bloques = this.estado.bloques.filter((b) => b.turno !== t.id).concat(nuevos);
      m.cerrar(); cambio();
    };
  }

  generarPlanUI(cambio) {
    const { grados, materias } = this.estado;
    if (!grados.length || !materias.length) { toast('Primero defina grados y materias.', 'err'); return; }
    const m = modal({
      titulo: 'Asignar materias a grados', ancho: 'wide',
      cuerpo: `<div class="grid g2"><div class="f"><span>Grados</span><div class="checks col" data-g>${grados.map((g) => `<label class="chk"><input type="checkbox" value="${esc(g.id)}" checked> ${esc(g.nombre)} <span class="small muted">(${esc(this.etiquetaRef({ de: 'niveles' }, g.nivel))})</span></label>`).join('')}</div></div>
        <div class="f"><span>Materias</span><div class="checks col" data-m>${materias.map((x) => `<label class="chk"><input type="checkbox" value="${esc(x.id)}" checked> ${esc(x.nombre)}</label>`).join('')}</div></div></div>
        <label class="f" style="margin-top:12px;max-width:260px">Horas por semana<input class="i num" id="gp_h" type="number" min="0" max="40" value="4"></label>
        <p class="small muted" style="margin-bottom:0">Agrega las combinaciones que falten; no cambia las que ya existen.</p>`,
      pie: '<button class="btn" data-no>Cancelar</button><button class="btn primary" data-si>Agregar</button>',
    });
    m.el.querySelector('[data-no]').onclick = m.cerrar;
    m.el.querySelector('[data-si]').onclick = () => {
      const gs = $$('[data-g] input:checked', m.el).map((x) => x.value), ms = $$('[data-m] input:checked', m.el).map((x) => x.value);
      const horas = Number(m.el.querySelector('#gp_h').value) || 0;
      let n = 0;
      for (const g of gs) for (const mt of ms) {
        if (this.estado.plan_estudios.some((p) => p.grado === g && p.materia === mt)) continue;
        this.estado.plan_estudios.push({ id: filaNueva(CONFIG_CAMPOS.plan_estudios).id, grado: g, materia: mt, horas }); n++;
      }
      m.cerrar(); toast(n + ' combinaciones agregadas.', 'ok'); cambio();
    };
  }
}
