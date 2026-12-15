// Calculadora de expresiones sin eval ni Function (la política de seguridad del sistema no los permite).
// Gramática: suma → producto → potencia → unario → átomo. Acepta coma o punto decimal, % como "por cien" y funciones.
const FUNCIONES = {
  raiz: Math.sqrt, sqrt: Math.sqrt, abs: Math.abs, redondear: (x, n = 0) => { const f = Math.pow(10, n); return Math.round(x * f) / f; }, round: (x, n = 0) => { const f = Math.pow(10, n); return Math.round(x * f) / f; },
  piso: Math.floor, techo: Math.ceil, min: Math.min, max: Math.max, prom: (...v) => v.reduce((a, b) => a + b, 0) / v.length,
};
const CONSTANTES = { pi: Math.PI };

export function evaluar(texto) {
  const src = String(texto).replace(/\s+/g, ' ').trim().toLowerCase();
  if (!src) throw new Error('Escriba una operación.');
  if (src.length > 200) throw new Error('La operación es demasiado larga.');
  const tok = [];
  const re = /\s*(?:(\d+(?:[.,]\d+)?|[.,]\d+)|([a-záéíóúñ]+)|(\*\*|[-+*/^%(),×÷x]))/y;
  let pos = 0, m;
  while (pos < src.length) {
    re.lastIndex = pos; m = re.exec(src);
    if (!m) throw new Error('Carácter no válido: «' + src[pos] + '».');
    pos = re.lastIndex;
    if (m[1] !== undefined) tok.push({ t: 'n', v: parseFloat(m[1].replace(',', '.')) });
    else if (m[2] !== undefined) tok.push(m[2] === 'x' ? { t: 'o', v: '*' } : { t: 'id', v: m[2] });
    else tok.push({ t: 'o', v: m[3] === '×' || m[3] === 'x' ? '*' : m[3] === '÷' ? '/' : m[3] === '**' ? '^' : m[3] });
  }
  let i = 0;
  const ver = () => tok[i], tomar = () => tok[i++];
  const esperar = (v) => { const x = tomar(); if (!x || x.t !== 'o' || x.v !== v) throw new Error('Falta «' + v + '».'); };
  function suma() {
    let a = producto();
    while (ver() && ver().t === 'o' && (ver().v === '+' || ver().v === '-')) { const o = tomar().v; const b = producto(); a = o === '+' ? a + b : a - b; }
    return a;
  }
  function producto() {
    let a = unario();
    while (ver() && ((ver().t === 'o' && (ver().v === '*' || ver().v === '/')) || (ver().t === 'o' && ver().v === '%' && esBinario()))) {
      const o = tomar().v; const b = unario();
      if (o === '/') { if (b === 0) throw new Error('No se puede dividir entre cero.'); a /= b; } else if (o === '%') { if (b === 0) throw new Error('No se puede dividir entre cero.'); a %= b; } else a *= b;
    }
    return a;
  }
  // «50%» es 0,5 (por cien); «7 % 3» es el resto. Es resto si lo que sigue empieza un número, paréntesis o función.
  function esBinario() { const s = tok[i + 1]; return !!s && (s.t === 'n' || s.t === 'id' || (s.t === 'o' && s.v === '(')); }
  function potencia() {
    const a = porCien();
    if (ver() && ver().t === 'o' && ver().v === '^') { tomar(); return Math.pow(a, unario()); }
    return a;
  }
  function unario() {
    if (ver() && ver().t === 'o' && (ver().v === '-' || ver().v === '+')) { const o = tomar().v; const v = unario(); return o === '-' ? -v : v; }
    return potencia();
  }
  function porCien() {
    let a = atomo();
    while (ver() && ver().t === 'o' && ver().v === '%' && !esBinario()) { tomar(); a /= 100; }
    return a;
  }
  function atomo() {
    const x = tomar();
    if (!x) throw new Error('La operación está incompleta.');
    if (x.t === 'n') return x.v;
    if (x.t === 'o' && x.v === '(') { const v = suma(); esperar(')'); return v; }
    if (x.t === 'id') {
      if (x.v in CONSTANTES && !(ver() && ver().t === 'o' && ver().v === '(')) return CONSTANTES[x.v];
      const f = FUNCIONES[x.v];
      if (!f) throw new Error('No conozco «' + x.v + '».');
      esperar('(');
      const args = [];
      if (!(ver() && ver().t === 'o' && ver().v === ')')) { args.push(suma()); while (ver() && ver().t === 'o' && ver().v === ',') { tomar(); args.push(suma()); } }
      esperar(')');
      if (!args.length) throw new Error('«' + x.v + '» necesita al menos un número.');
      return f(...args);
    }
    throw new Error('Operación no válida cerca de «' + x.v + '».');
  }
  const r = suma();
  if (i < tok.length) throw new Error('Sobra «' + tok[i].v + '».');
  if (!Number.isFinite(r)) throw new Error('El resultado no es un número.');
  return r;
}

export const formatoNumero = (n) => (Math.round(n * 1e9) / 1e9).toLocaleString('es-SV', { maximumFractionDigits: 9 });

// Diferencia entre dos fechas ISO como años, meses y días (para antigüedad o edad).
export function aniosMesesDias(desde, hasta) {
  let [y1, m1, d1] = desde.split('-').map(Number); const [y2, m2, d2] = hasta.split('-').map(Number);
  let a = y2 - y1, m = m2 - m1, d = d2 - d1;
  if (d < 0) { m--; d += new Date(Date.UTC(y2, m2 - 1, 0)).getUTCDate(); }
  if (m < 0) { a--; m += 12; }
  return { anios: a, meses: m, dias: d };
}
