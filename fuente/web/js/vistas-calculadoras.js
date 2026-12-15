// Calculadoras: tiempo de permiso, fechas y días hábiles, antigüedad y calculadora general.
import { defView } from './registro.js';
import { $, $$, esc, hoyISO, formatoFecha } from './util.js';
import { horaAMin, diasEntre } from './compartido/comun.js';
import { configPersonal, conjuntoFeriados, sumarHabiles, habilesEntre, minATiempo, tiempoAMin, formatoTiempo, formatoHM, fechaLarga } from './compartido/reglas-personal.js';
import { evaluar, formatoNumero, aniosMesesDias } from './calculadora.js';

defView('calculadoras', 'Calculadoras', (cont, app) => {
  let tab = 'tiempo', hist = [];
  const cfg = configPersonal(app.perfil().config);
  const J = cfg.jornadaMin;
  const fer = () => (app.puede('feriados', 'leer') ? app.datos.lista('feriados') : Promise.resolve([])).then(conjuntoFeriados);
  const out = (html) => `<div class="alert info" style="margin-top:10px">${html}</div>`;

  const paneles = {
    tiempo: () => `<div class="grid g2" style="align-items:start">
      <div class="card stack"><h4>Duración con hora de salida y regreso</h4><div class="row"><label class="f">Salió a las<input class="i" type="time" id="c1s"></label><label class="f">Regresó a las<input class="i" type="time" id="c1r"></label></div><div id="o1"></div></div>
      <div class="card stack"><h4>Días, horas y minutos → total</h4><div class="small muted">Una jornada son ${formatoHM(J)} h (se cambia en Configuración).</div><div class="row"><label class="f">Días<input class="i num" type="number" min="0" id="c2d" style="width:80px"></label><label class="f">Horas<input class="i num" type="number" min="0" id="c2h" style="width:80px"></label><label class="f">Minutos<input class="i num" type="number" min="0" id="c2m" style="width:80px"></label></div><div id="o2"></div></div>
      <div class="card stack"><h4>Minutos → días, horas y minutos</h4><label class="f">Minutos (o varios separados por coma o +)<input class="i" id="c3" placeholder="Ej. 15, 8, 22"></label><div id="o3"></div></div></div>`,
    fechas: () => `<div class="grid g2" style="align-items:start">
      <div class="card stack"><h4>Fecha final de un permiso (días hábiles)</h4><div class="row"><label class="f">Desde<input class="i" type="date" id="f1d" value="${hoyISO()}"></label><label class="f">Días hábiles<input class="i num" type="number" min="1" id="f1n" style="width:90px" value="1"></label></div><div class="small muted">No cuenta fines de semana ni feriados del calendario.</div><div id="of1"></div></div>
      <div class="card stack"><h4>Días entre dos fechas</h4><div class="row"><label class="f">Desde<input class="i" type="date" id="f2a" value="${hoyISO()}"></label><label class="f">Hasta<input class="i" type="date" id="f2b" value="${hoyISO()}"></label></div><div id="of2"></div></div>
      <div class="card stack"><h4>Antigüedad o edad</h4><div class="row"><label class="f">Fecha de inicio o nacimiento<input class="i" type="date" id="f3a"></label><label class="f">Al<input class="i" type="date" id="f3b" value="${hoyISO()}"></label></div><div id="of3"></div></div></div>`,
    general: () => `<div class="card stack" style="max-width:560px"><h4>Calculadora</h4><div class="small muted">Use + − × ÷ ^ ( ) % y funciones como raiz(), redondear(x, 2), min(), max(), prom(). Ejemplo: <code>(85 + 92 + 78) / 3</code>.</div>
      <input class="i" id="g1" placeholder="Escriba la operación y presione Enter" autocomplete="off" style="font-size:16px"><div id="og"></div><div class="stack" id="hist" style="gap:4px"></div></div>`,
  };

  const pintar = () => {
    cont.innerHTML = `<div class="tabs"><button data-tab="tiempo" class="${tab === 'tiempo' ? 'on' : ''}">Tiempo de permisos</button><button data-tab="fechas" class="${tab === 'fechas' ? 'on' : ''}">Fechas y antigüedad</button><button data-tab="general" class="${tab === 'general' ? 'on' : ''}">Calculadora</button></div>` + paneles[tab]();
    if (tab === 'general') pintarHist();
    recalcular();
  };
  const pintarHist = () => { const h = $('#hist', cont); if (h) h.innerHTML = hist.map((x) => `<div class="small"><span class="muted">${esc(x[0])} =</span> <b>${esc(x[1])}</b></div>`).join(''); };

  const recalcular = async () => {
    if (tab === 'tiempo') {
      const s = horaAMin($('#c1s', cont).value), r = horaAMin($('#c1r', cont).value);
      $('#o1', cont).innerHTML = s !== null && r !== null ? (r > s ? out(`<b>${r - s} minutos</b> · ${esc(formatoTiempo(r - s, J))} (${formatoHM(r - s)} h)`) : out('La hora de regreso debe ser posterior a la de salida.')) : '';
      const d = Number($('#c2d', cont).value) || 0, h = Number($('#c2h', cont).value) || 0, m = Number($('#c2m', cont).value) || 0, tot = tiempoAMin(d, h, m, J);
      $('#o2', cont).innerHTML = tot ? out(`<b>${tot} minutos</b> · ${formatoHM(tot)} h · ${(Math.round((tot / J) * 100) / 100).toString().replace('.', ',')} jornadas`) : '';
      const mins = $('#c3', cont).value.split(/[,+;\s]+/).filter(Boolean).map(Number);
      const ok = mins.length && mins.every((x) => Number.isFinite(x) && x >= 0), suma = ok ? mins.reduce((a, b) => a + b, 0) : 0;
      $('#o3', cont).innerHTML = ok && suma ? out(`<b>${suma} minutos</b> = ${esc(formatoTiempo(suma, J))} (${formatoHM(suma)} h)`) : '';
    } else if (tab === 'fechas') {
      const F = await fer();
      const d = $('#f1d', cont).value, n = Number($('#f1n', cont).value);
      const fin = d && n >= 1 ? sumarHabiles(d, n, F) : null;
      $('#of1', cont).innerHTML = fin ? out(`Termina el <b>${esc(fechaLarga(fin))}</b>`) : '';
      const a = $('#f2a', cont).value, b = $('#f2b', cont).value;
      $('#of2', cont).innerHTML = a && b ? (b < a ? out('La segunda fecha es anterior a la primera.') : out(`<b>${diasEntre(a, b) + 1}</b> días calendario (contando ambos extremos) · <b>${habilesEntre(a, b, F)}</b> días hábiles`)) : '';
      const x = $('#f3a', cont).value, y = $('#f3b', cont).value;
      if (x && y && y >= x) { const r = aniosMesesDias(x, y); $('#of3', cont).innerHTML = out(`<b>${r.anios}</b> año(s), <b>${r.meses}</b> mes(es) y <b>${r.dias}</b> día(s)`); } else $('#of3', cont).innerHTML = x && y ? out('La fecha final es anterior a la inicial.') : '';
    }
  };

  cont.addEventListener('click', (e) => { const t = e.target.closest('[data-tab]'); if (t) { tab = t.dataset.tab; pintar(); } });
  cont.addEventListener('input', (e) => { if (e.target.id && e.target.id !== 'g1') recalcular(); });
  cont.addEventListener('keydown', (e) => {
    if (e.target.id !== 'g1' || e.key !== 'Enter') return;
    const o = $('#og', cont), txt = e.target.value;
    try { const r = formatoNumero(evaluar(txt)); hist.unshift([txt, r]); hist = hist.slice(0, 12); o.innerHTML = out(`<b style="font-size:18px">${esc(r)}</b>`); e.target.select(); pintarHist(); }
    catch (err) { o.innerHTML = `<div class="alert bad" style="margin-top:10px">${esc(err.message)}</div>`; }
  });
  pintar();
});
