// Validación amable de teléfonos y correos (El Salvador). Devuelve { ok, val, msg, fix } sin lanzar errores.
const TYPO = {
  'gmial.com': 'gmail.com', 'gmal.com': 'gmail.com', 'gmai.com': 'gmail.com', 'gamil.com': 'gmail.com', 'gmail.co': 'gmail.com', 'gmail.con': 'gmail.com',
  'gmail.cm': 'gmail.com', 'gmail.es': 'gmail.com', 'hotmial.com': 'hotmail.com', 'hotmail.co': 'hotmail.com', 'hotmal.com': 'hotmail.com',
  'clase.edu.sv': 'clases.edu.sv', 'clases.edu.com': 'clases.edu.sv', 'clases.edu': 'clases.edu.sv', 'outlok.com': 'outlook.com', 'yahoo.co': 'yahoo.com',
};

// 70491024, 7049-1024, +503 7049 1024 → 7049-1024
export function validarTelefono(v) {
  let d = String(v === undefined || v === null ? '' : v).replace(/\D/g, '');
  if (!d) return { ok: true, val: '', vacio: true };
  if (d.length >= 11 && d.startsWith('503')) d = d.slice(3);
  if (d.length !== 8) return { ok: false, val: String(v), msg: `Debe tener 8 dígitos (tiene ${d.length})` };
  if (!/^[267]/.test(d)) return { ok: false, val: d.slice(0, 4) + '-' + d.slice(4), msg: 'En El Salvador los números empiezan con 2 (fijo), 6 o 7 (celular)' };
  return { ok: true, val: d.slice(0, 4) + '-' + d.slice(4) };
}

export function validarCorreo(v) {
  const s = String(v === undefined || v === null ? '' : v).trim().toLowerCase();
  if (!s) return { ok: true, val: '', vacio: true };
  if (/[^\x00-\x7f]/.test(s)) {
    const f = s.normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/ñ/g, 'n');
    const arreglado = validarCorreo(f);
    return { ok: false, val: s, msg: 'Los correos no llevan tildes ni ñ', fix: arreglado.ok ? arreglado.val : undefined };
  }
  if (!/^[a-z0-9](?:[a-z0-9._%+-]*[a-z0-9])?@[a-z0-9](?:[a-z0-9-]*[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]*[a-z0-9])?)*\.[a-z]{2,}$/.test(s) || s.includes('..')) return { ok: false, val: s, msg: 'Formato no válido (ej. nombre@clases.edu.sv)' };
  const dom = s.split('@')[1];
  if (TYPO[dom]) return { ok: false, val: s, msg: `¿Quiso decir @${TYPO[dom]}?`, fix: s.split('@')[0] + '@' + TYPO[dom] };
  return { ok: true, val: s };
}

// DUI: 017992404 → 01799240-4
export function formatearDui(v) {
  const d = String(v || '').replace(/\D/g, '').slice(0, 9);
  return d.length > 8 ? d.slice(0, 8) + '-' + d.slice(8) : d;
}
