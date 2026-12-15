// Gráficos SVG sin dependencias (la política de seguridad del sistema no admite librerías externas).
// Reglas de diseño: marcas finas con extremos redondeados de 4 px, 2 px de separación entre segmentos,
// cuadrícula tenue, valores en texto neutro (nunca del color de la serie) y una etiqueta <title> en cada marca
// para el hover. Cada gráfico se acompaña de una tabla de datos (ver `tablaDatos`).
import { esc } from './util.js';

// Colores categóricos validados (orden fijo, nunca cíclico). Si se acaban, el resto se agrupa en «Otros».
export const PALETA = ['#257de0', '#f47230', '#00b894', '#f2a600', '#ee7fac', '#008a17', '#6a4ce2', '#7a8699'];

function escala(max) {
  if (!(max > 0)) return { tope: 1, pasos: [0, 1] };
  const exp = Math.pow(10, Math.floor(Math.log10(max))), f = max / exp;
  const paso = (f <= 1 ? 0.2 : f <= 2 ? 0.5 : f <= 5 ? 1 : 2) * exp;
  const tope = Math.ceil(max / paso) * paso, pasos = [];
  for (let v = 0; v <= tope + paso / 1000; v += paso) pasos.push(Math.round(v * 1000) / 1000);
  return { tope, pasos };
}
const fmt = (v) => (Math.abs(v - Math.round(v)) < 1e-9 ? String(Math.round(v)) : (Math.round(v * 10) / 10).toString().replace('.', ','));

// Rectángulo con las esquinas superiores redondeadas (el extremo del dato) y la base recta.
function barraV(x, y, w, h, r) {
  if (h <= 0) return '';
  r = Math.min(r, h, w / 2);
  return `M${x},${y + h}V${y + r}Q${x},${y} ${x + r},${y}H${x + w - r}Q${x + w},${y} ${x + w},${y + r}V${y + h}Z`;
}

// Barras verticales, apiladas o simples. etiquetas: eje X; series: [{ nombre, color, valores: [] }]
export function barras({ etiquetas, series, alto = 260, unidad = '', apilado = true }) {
  const W = 640, H = alto, mi = 36, md = 8, ms = 12, mb = 28, ancho = W - mi - md, altoP = H - ms - mb;
  const totales = etiquetas.map((_, i) => (apilado ? series.reduce((s, x) => s + (x.valores[i] || 0), 0) : Math.max(...series.map((x) => x.valores[i] || 0))));
  const { tope, pasos } = escala(Math.max(...totales, 0));
  const y = (v) => ms + altoP - (v / tope) * altoP;
  const banda = ancho / etiquetas.length, bw = Math.min(28, banda * 0.62);
  let out = `<svg viewBox="0 0 ${W} ${H}" role="img" class="gr" preserveAspectRatio="xMidYMid meet">`;
  for (const p of pasos) out += `<line x1="${mi}" x2="${W - md}" y1="${y(p)}" y2="${y(p)}" class="gl"/><text x="${mi - 6}" y="${y(p) + 4}" text-anchor="end" class="gt">${fmt(p)}</text>`;
  etiquetas.forEach((et, i) => {
    const cx = mi + banda * i + banda / 2;
    out += `<text x="${cx}" y="${H - 9}" text-anchor="middle" class="gt">${esc(et)}</text>`;
    if (apilado) {
      let base = 0;
      const act = series.filter((s) => (s.valores[i] || 0) > 0);
      act.forEach((s, k) => {
        const v = s.valores[i], top = y(base + v), h = y(base) - top - (k < act.length - 1 ? 0 : 0);
        const gap = k > 0 ? 2 : 0;
        out += `<path d="${barraV(cx - bw / 2, top, bw, Math.max(0, h - gap), k === act.length - 1 ? 4 : 0)}" fill="${s.color}"><title>${esc(et)} · ${esc(s.nombre)}: ${fmt(v)}${unidad}</title></path>`;
        base += v;
      });
    } else {
      const n = series.length, w = bw / n;
      series.forEach((s, k) => { const v = s.valores[i] || 0; out += `<path d="${barraV(cx - bw / 2 + k * w, y(v), Math.max(2, w - 2), y(0) - y(v), 4)}" fill="${s.color}"><title>${esc(et)} · ${esc(s.nombre)}: ${fmt(v)}${unidad}</title></path>`; });
    }
  });
  return out + '</svg>';
}

// Barras horizontales ordenadas: items [{ etiqueta, valor, color? }]
export function barrasH({ items, color = PALETA[0], unidad = '', ancho = 640 }) {
  const fila = 26, mi = 150, md = 56, W = ancho, H = items.length * fila + 8;
  const { tope } = escala(Math.max(...items.map((x) => x.valor), 0));
  let out = `<svg viewBox="0 0 ${W} ${H}" role="img" class="gr" preserveAspectRatio="xMidYMid meet">`;
  items.forEach((it, i) => {
    const w = Math.max(it.valor > 0 ? 3 : 0, (it.valor / tope) * (W - mi - md)), yy = i * fila + 4;
    const nom = it.etiqueta.length > 24 ? it.etiqueta.slice(0, 23) + '…' : it.etiqueta;
    out += `<text x="${mi - 8}" y="${yy + 14}" text-anchor="end" class="gt">${esc(nom)}</text><path d="M${mi},${yy + 3}H${mi + w - 4}Q${mi + w},${yy + 3} ${mi + w},${yy + 7}V${yy + 11}Q${mi + w},${yy + 15} ${mi + w - 4},${yy + 15}H${mi}Z" fill="${it.color || color}"><title>${esc(it.etiqueta)}: ${fmt(it.valor)}${unidad}</title></path>
      <text x="${mi + w + 6}" y="${yy + 14}" class="gv">${fmt(it.valor)}${unidad}</text>`;
  });
  return out + '</svg>';
}

export function leyenda(series) {
  return `<div class="gleg">${series.map((s) => `<span><i style="background:${s.color}"></i>${esc(s.nombre)}</span>`).join('')}</div>`;
}

// Tabla equivalente al gráfico (accesibilidad y copia a Excel).
export function tablaDatos({ etiquetas, series, unidad = '' }) {
  return `<details class="gtab"><summary>Ver los datos</summary><div class="tw"><table class="t"><thead><tr><th></th>${series.map((s) => `<th class="right">${esc(s.nombre)}</th>`).join('')}</tr></thead><tbody>${etiquetas.map((e, i) => `<tr><td>${esc(e)}</td>${series.map((s) => `<td class="right">${fmt(s.valores[i] || 0)}${unidad}</td>`).join('')}</tr>`).join('')}</tbody></table></div></details>`;
}
