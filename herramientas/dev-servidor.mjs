// Servidor de práctica local: sirve la web y simula Google (Sheets, Drive) en memoria.
// Sirve para probar y capacitar SIN tocar los datos reales. Todo se borra al detenerlo.
//   npm run build && npm run dev            (usa el puerto 8787)
//   npm run dev -- --demo                   (crea además el usuario director / Demo12345)
import http from 'node:http';
import { readFileSync, existsSync, statSync } from 'node:fs';
import { join, extname, normalize, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { crearServidorSimulado } from '../pruebas/gas-simulado.mjs';

const raiz = join(dirname(fileURLToPath(import.meta.url)), '..');
const sitio = join(raiz, 'sitio');
const puerto = Number(process.env.PORT) || 8787;
const demo = process.argv.includes('--demo');
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png', '.webmanifest': 'application/manifest+json' };

if (!existsSync(sitio)) { console.error('Falta la carpeta sitio/. Ejecute primero: npm run build'); process.exit(1); }
const gas = crearServidorSimulado();
const codigo = gas.instalar();
if (demo) {
  const r = gas.llamar({ accion: 'setup', codigo, usuario: 'director', nombre: 'Director de Práctica', cargo: 'Director', clave: 'Demo12345' });
  console.log(r.ok ? 'Usuario de práctica: director / Demo12345' : 'No se pudo crear el usuario: ' + r.mensaje);
} else console.log(`Código de instalación para crear el primer Director: ${codigo}`);

http.createServer((req, res) => {
  const u = new URL(req.url, 'http://x');
  if (u.pathname === '/api') {
    if (req.method !== 'POST') { res.writeHead(200, { 'Content-Type': 'application/json' }); return res.end(gas.ejecutar('doGet')({}).contenido); }
    const partes = [];
    req.on('data', (c) => partes.push(c));
    req.on('end', () => {
      const salida = gas.ejecutar('doPost')({ postData: { contents: Buffer.concat(partes).toString('utf8') } });
      res.writeHead(200, { 'Content-Type': 'application/json' }); res.end(salida.contenido);
    });
    return;
  }
  if (u.pathname === '/config.json') { res.writeHead(200, { 'Content-Type': 'application/json' }); return res.end('{"urlServidor":"/api"}'); }
  let ruta = normalize(join(sitio, decodeURIComponent(u.pathname)));
  if (!ruta.startsWith(sitio)) { res.writeHead(403); return res.end(); }
  if (existsSync(ruta) && statSync(ruta).isDirectory()) ruta = join(ruta, 'index.html');
  if (!existsSync(ruta)) { res.writeHead(404); return res.end('No encontrado'); }
  res.writeHead(200, { 'Content-Type': MIME[extname(ruta)] || 'application/octet-stream' });
  res.end(readFileSync(ruta));
}).listen(puerto, () => console.log(`Sistema de práctica en http://localhost:${puerto}`));
