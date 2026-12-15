// ---------- Correo: envío de expedientes a los docentes ----------
// El correo sale de la cuenta que desplegó el sistema (MailApp). El servidor usa SIEMPRE el correo
// guardado del docente, nunca el que mande el cliente, y solo adjunta un PDF.

var MAX_PDF_BYTES = 1200000;

function correoValido_(c) {
  return typeof c === 'string' && c.length <= 120 && /^[^\s@,;<>]+@[^\s@,;<>]+\.[^\s@,;<>]+$/.test(c);
}

function accionCorreoCuota_(ctx) {
  return { cuota: MailApp.getRemainingDailyQuota() };
}

function accionExpedientesEnviar_(ctx, p) {
  var docente = String(p.docente || '');
  var asunto = String(p.asunto || '').trim();
  var mensaje = String(p.mensaje || '');
  var archivo = String(p.archivo || 'expediente.pdf').replace(/[^A-Za-z0-9._-]+/g, '_').slice(0, 80);
  if (!/\.pdf$/i.test(archivo)) archivo += '.pdf';
  if (!asunto || asunto.length > 150 || /[\r\n]/.test(asunto)) throw Err_('DATOS', 'El asunto es obligatorio, de una sola línea y de hasta 150 caracteres.');
  if (!mensaje.trim() || mensaje.length > 3000) throw Err_('DATOS', 'El mensaje es obligatorio y puede tener hasta 3000 caracteres.');
  if (typeof p.pdf !== 'string' || !p.pdf || p.pdf.length > Math.ceil(MAX_PDF_BYTES * 4 / 3) + 8) throw Err_('DATOS', 'El PDF falta o es demasiado grande.');
  var d = cargarMod_(ctx, MODULOS.docentes, null);
  var fila = d.filas[d.idx[docente]];
  if (!fila || fila._del) throw Err_('DATOS', 'El docente no existe.');
  var destino = String(fila.correo || '').trim().toLowerCase();
  if (!correoValido_(destino)) throw Err_('DATOS', fila.nombre + ' no tiene un correo válido guardado.');
  var bytes;
  try { bytes = Utilities.base64Decode(p.pdf); } catch (e) { throw Err_('DATOS', 'El PDF no se pudo leer.'); }
  if (!bytes || bytes.length < 100 || bytes.length > MAX_PDF_BYTES || bytes[0] !== 37 || bytes[1] !== 80 || bytes[2] !== 68 || bytes[3] !== 70) throw Err_('DATOS', 'El archivo adjunto no es un PDF válido.');
  if (MailApp.getRemainingDailyQuota() < 1) throw Err_('CUOTA', 'Se agotó la cuota diaria de correos de Google. Continúe mañana.');
  var cfg = leerConfig_(ctx);
  MailApp.sendEmail({
    to: destino, subject: asunto, body: mensaje,
    name: String(cfg.escuela_nombre || 'Centro Escolar').slice(0, 80),
    attachments: [Utilities.newBlob(bytes, 'application/pdf', archivo)],
  });
  bit_(ctx, 'correo_expediente', 'docentes', docente, { para: destino, archivo: archivo, bytes: bytes.length });
  return { enviado: true, para: destino, cuota: MailApp.getRemainingDailyQuota() };
}
