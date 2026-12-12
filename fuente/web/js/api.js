// Cliente HTTP del servidor (Apps Script). POST con cuerpo de texto para evitar el preflight de CORS.
// El token viaja en el cuerpo, nunca en la dirección.
export class ErrorApi extends Error {
  constructor(codigo, mensaje) { super(mensaje); this.name = 'ErrorApi'; this.codigo = codigo; }
}
export class ErrorRed extends Error {
  constructor(mensaje) { super(mensaje); this.name = 'ErrorRed'; }
}

export function crearApi({ url, token, disp, fetchFn, timeoutMs = 60000 }) {
  return async function llamar(accion, datos = {}) {
    const u = typeof url === 'function' ? url() : url;
    if (!u) throw new ErrorRed('Falta la dirección del servidor. Configúrela en la pantalla de inicio de sesión.');
    const f = fetchFn || globalThis.fetch.bind(globalThis);
    const ctl = new AbortController();
    const t = setTimeout(() => ctl.abort(), timeoutMs);
    let resp;
    try {
      resp = await f(u, {
        method: 'POST', redirect: 'follow', signal: ctl.signal,
        headers: { 'Content-Type': 'text/plain;charset=utf-8' },
        body: JSON.stringify({ accion, token: token ? token() : undefined, disp: disp ? disp() : undefined, ...datos }),
      });
    } catch (e) {
      throw new ErrorRed(e && e.name === 'AbortError' ? 'El servidor tardó demasiado en responder.' : 'Sin conexión con el servidor.');
    } finally { clearTimeout(t); }
    let json;
    try { json = await resp.json(); } catch { throw new ErrorRed('El servidor respondió algo inesperado. Revise la dirección en la configuración.'); }
    if (!json || json.ok !== true) throw new ErrorApi((json && json.codigo) || 'ERROR', (json && json.mensaje) || 'Error del servidor.');
    return json;
  };
}
