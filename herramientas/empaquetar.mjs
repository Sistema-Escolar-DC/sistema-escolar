// Arma el código del servidor (un solo archivo para pegar en Apps Script).
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import vm from 'node:vm';

const COMPARTIDOS = ['comun.js', 'esquema.js', 'fusion.js'];

export function quitarModulos(fuente, nombre) {
  if (/^\s*import\s/m.test(fuente)) throw new Error(`${nombre}: los archivos compartidos no pueden usar import`);
  return fuente.replace(/^export\s+(const|let|function|class)\s/gm, '$1 ');
}

export function empaquetarServidor(raiz, version) {
  const partes = [];
  for (const f of COMPARTIDOS) partes.push(`// ===== compartido/${f} =====\n` + quitarModulos(readFileSync(join(raiz, 'fuente/compartido', f), 'utf8'), f));
  const dirS = join(raiz, 'fuente/servidor');
  for (const f of readdirSync(dirS).filter((n) => n.endsWith('.gs')).sort()) {
    partes.push(`// ===== servidor/${f} =====\n` + readFileSync(join(dirS, f), 'utf8'));
  }
  const codigo = partes.join('\n').replace(/__VERSION__/g, version);
  new vm.Script(codigo, { filename: 'Codigo.gs' });   // falla si hay un error de sintaxis
  return codigo;
}
