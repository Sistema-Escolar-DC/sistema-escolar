// Construye sitio/ (web publicable) y dist/apps-script/ (servidor para pegar en Apps Script).
import { readFileSync, writeFileSync, mkdirSync, rmSync, cpSync, readdirSync, statSync } from 'node:fs';
import { join, relative, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createHash } from 'node:crypto';
import { empaquetarServidor } from './empaquetar.mjs';

const raiz = join(dirname(fileURLToPath(import.meta.url)), '..');
const pkg = JSON.parse(readFileSync(join(raiz, 'package.json'), 'utf8'));

function listar(dir) {
  return readdirSync(dir).flatMap((n) => {
    const p = join(dir, n);
    return statSync(p).isDirectory() ? listar(p) : [p];
  }).sort();
}

// ---------- 1. Revisión de secretos (el repositorio es público) ----------
const PATRONES = [
  [/-----BEGIN [A-Z ]*PRIVATE KEY-----/, 'llave privada'],
  [/\bgh[pousr]_[A-Za-z0-9]{30,}/, 'token de GitHub'],
  [/\bAIza[0-9A-Za-z_-]{35}\b/, 'llave de API de Google'],
  [/\b(PIMIENTA|CLAVE_TOKEN|CODIGO_INSTALACION|API_TOKEN|PASSWORD|SECRET)\s*[:=]\s*['"][^'"]{6,}['"]/i, 'secreto escrito en el código'],
];
const aRevisar = [...listar(join(raiz, 'fuente')), ...listar(join(raiz, 'docs')), join(raiz, 'README.md')];
const hallazgos = [];
for (const f of aRevisar) {
  if (/\.(png|ico)$/.test(f)) continue;
  const t = readFileSync(f, 'utf8');
  for (const [re, que] of PATRONES) if (re.test(t)) hallazgos.push(`${relative(raiz, f)}: ${que}`);
}
if (hallazgos.length) { console.error('Posibles secretos en el repositorio:\n  ' + hallazgos.join('\n  ')); process.exit(1); }

// ---------- 2. Versión ----------
const h = createHash('sha256');
for (const f of listar(join(raiz, 'fuente'))) { h.update(relative(raiz, f)); h.update(readFileSync(f)); }
const version = `${pkg.version}+${h.digest('hex').slice(0, 8)}`;

// ---------- 3. Servidor ----------
mkdirSync(join(raiz, 'dist/apps-script'), { recursive: true });
writeFileSync(join(raiz, 'dist/apps-script/Codigo.gs'), empaquetarServidor(raiz, version));
cpSync(join(raiz, 'fuente/servidor/appsscript.json'), join(raiz, 'dist/apps-script/appsscript.json'));

// ---------- 4. Web ----------
const sitio = join(raiz, 'sitio');
rmSync(sitio, { recursive: true, force: true });
cpSync(join(raiz, 'fuente/web'), sitio, { recursive: true });
cpSync(join(raiz, 'fuente/compartido'), join(sitio, 'js/compartido'), { recursive: true });

const url = (process.env.APPS_SCRIPT_URL || '').trim();
if (url) {
  if (!/^https:\/\/script\.google\.com\/macros\/s\/[A-Za-z0-9_-]+\/exec$/.test(url)) {
    console.error('APPS_SCRIPT_URL no tiene el formato https://script.google.com/macros/s/.../exec'); process.exit(1);
  }
  writeFileSync(join(sitio, 'config.json'), JSON.stringify({ urlServidor: url }, null, 2) + '\n');
}

const archivos = listar(sitio).map((f) => relative(sitio, f)).filter((f) => !['sw.js', 'config.json', 'version.json'].includes(f));
const sw = readFileSync(join(sitio, 'sw.js'), 'utf8').replace(/__VERSION__/g, version).replace('__ARCHIVOS__', JSON.stringify(['./', ...archivos]));
writeFileSync(join(sitio, 'sw.js'), sw);
const idx = readFileSync(join(sitio, 'index.html'), 'utf8').replace(/__VERSION__/g, version);
writeFileSync(join(sitio, 'index.html'), idx);
writeFileSync(join(sitio, 'version.json'), JSON.stringify({ version }) + '\n');
console.log(`Construido ${version}: ${archivos.length} archivos web + servidor en dist/apps-script/`);
