// Arma el código del servidor (un solo archivo para pegar en Apps Script).
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import vm from 'node:vm';

// Orden de concatenación: lo que se usa al cargar (constantes) debe ir antes de quien lo usa.
const COMPARTIDOS = ['comun.js', 'config-escuela.js', 'reglas-personal.js', 'reglas-academico.js', 'reglas-agenda.js', 'esquema.js', 'fusion.js'];

export function quitarModulos(fuente, nombre) {
  // Solo se permite importar otro archivo compartido (`import { a } from './comun.js';` en una línea): en el servidor todo
  // comparte un mismo ámbito, así que esas líneas se quitan.
  const sinImports = fuente.replace(/^import\s+\{[^}]*\}\s+from\s+'\.\/[a-z-]+\.js';?[ \t]*$/gm, '');
  if (/^\s*import\s/m.test(sinImports)) throw new Error(`${nombre}: los archivos compartidos solo pueden importar otro archivo compartido (./nombre.js)`);
  return sinImports.replace(/^export\s+(const|let|function|class)\s/gm, '$1 ');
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
