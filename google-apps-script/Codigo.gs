/**
 * Reuniones · ZMA BLK — conexión con Google Calendar y correos.
 *
 * Qué hace:
 *  - Cuando alguien reserva en zimablack.github.io/meetings, Supabase avisa a este script.
 *    El script crea el evento en tu calendario con el visitante como invitado y enlace de Meet
 *    (Google le manda la invitación), te avisa por correo y le manda una confirmación al visitante.
 *  - Si cancelás la reunión en el portal, borra el evento y Google le avisa al visitante.
 *  - Cada 15 minutos manda a Supabase tus horarios ocupados, para que la página no los ofrezca.
 *
 * Antes de usarlo: completá CONFIG.SECRETO (sale al correr supabase/calendario.sql).
 */
const CONFIG = {
  SECRETO: 'PEGAR-ACA-EL-SECRETO',
  // Dirección de Zima Black que recibe también las respuestas de los visitantes. Vacía = solo vos.
  COPIA_ZIMA: '',
  SUPABASE_URL: 'https://ntqghdshcrqjlqrqssus.supabase.co',
  SUPABASE_CLAVE: 'sb_publishable_QNk3B_wuW5hLScTAZHAvZg_AZlZOChw', // clave pública, la misma de la página
  CALENDARIO: 'primary',
  ZONA: 'America/Argentina/Mendoza',
  DIAS_ADELANTE: 31,
  FIRMA: 'Pablo · ZMA BLK',
};

// ─── Avisos que llegan desde Supabase ─────────────────────────────────────────
function doPost(e) {
  let datos;
  try { datos = JSON.parse(e.postData.contents); } catch (err) { return responder('formato'); }
  if (!secretoValido(datos && datos.secreto)) return responder('no');
  const r = datos.reserva || {};
  if (!r.id || !r.inicio || !r.fin) return responder('formato');

  const lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    if (datos.tipo === 'nueva') reservaNueva(r);
    else if (datos.tipo === 'cancelada') reservaCancelada(r);
  } finally {
    lock.releaseLock();
  }
  return responder('ok');
}

function reservaNueva(r) {
  if (buscarEvento(r.id)) return; // ya existe: el aviso llegó dos veces
  const evento = Calendar.Events.insert({
    summary: `Reunión ZMA BLK · ${r.nombre}`,
    description: detalle(r),
    start: { dateTime: r.inicio, timeZone: CONFIG.ZONA },
    end: { dateTime: r.fin, timeZone: CONFIG.ZONA },
    attendees: [{ email: r.correo, displayName: r.nombre }],
    conferenceData: { createRequest: { requestId: `reunion-${r.id}`, conferenceSolutionKey: { type: 'hangoutsMeet' } } },
    extendedProperties: { private: { reservaId: r.id } },
    guestsCanModify: false,
    guestsCanInviteOthers: false,
  }, CONFIG.CALENDARIO, { conferenceDataVersion: 1, sendUpdates: 'all' });

  const meet = evento.hangoutLink || '';
  const cuando = fechaLarga(r.inicio);
  const yo = Session.getEffectiveUser().getEmail();

  // Aviso para vos (si respondés, le contestás al visitante)
  const aviso = {
    to: yo,
    replyTo: r.correo,
    name: 'Reuniones ZMA BLK',
    subject: `Nueva reunión: ${r.nombre} · ${cuando}`,
    body: `${detalle(r)}\n\n${meet ? 'Meet: ' + meet + '\n' : ''}Calendario: ${evento.htmlLink}\n`,
  };
  if (CONFIG.COPIA_ZIMA) aviso.cc = CONFIG.COPIA_ZIMA;
  MailApp.sendEmail(aviso);

  // Confirmación para el visitante (sus respuestas te llegan a vos y a Zima Black)
  MailApp.sendEmail({
    to: r.correo,
    replyTo: [yo, CONFIG.COPIA_ZIMA].filter(Boolean).join(','),
    name: 'ZMA BLK',
    subject: `Reunión reservada · ${cuando}`,
    body:
      `Hola ${r.nombre}:\n\n` +
      `Quedó reservada la reunión para el ${cuando} (hora de Mendoza, Argentina).\n` +
      (meet ? `Enlace de la videollamada: ${meet}\n` : '') +
      `También le llega la invitación del calendario.\n\n` +
      `Si necesita cambiarla o tiene alguna pregunta, responda este correo.\n\n` +
      `${CONFIG.FIRMA}`,
  });
}

function reservaCancelada(r) {
  const ev = buscarEvento(r.id);
  if (ev) Calendar.Events.remove(CONFIG.CALENDARIO, ev.id, { sendUpdates: 'all' });
}

function buscarEvento(reservaId) {
  const res = Calendar.Events.list(CONFIG.CALENDARIO, { privateExtendedProperty: `reservaId=${reservaId}`, showDeleted: false, maxResults: 5 });
  return (res.items || []).find((e) => e.status !== 'cancelled') || null;
}

// ─── Horarios ocupados → Supabase (cada 15 minutos) ──────────────────────────
function sincronizarCalendario() {
  const desde = new Date();
  const hasta = new Date(desde.getTime() + CONFIG.DIAS_ADELANTE * 864e5);
  const ocupados = [];
  let pagina;
  do {
    const res = Calendar.Events.list(CONFIG.CALENDARIO, {
      timeMin: desde.toISOString(), timeMax: hasta.toISOString(), singleEvents: true, orderBy: 'startTime',
      maxResults: 250, pageToken: pagina,
    });
    for (const e of res.items || []) {
      if (e.status === 'cancelled' || e.transparency === 'transparent') continue; // "Disponible" no bloquea
      if (e.extendedProperties && e.extendedProperties.private && e.extendedProperties.private.reservaId) continue; // las reuniones de esta página ya están en Supabase
      const yo = (e.attendees || []).find((a) => a.self);
      if (yo && yo.responseStatus === 'declined') continue;
      const ini = e.start.dateTime ? new Date(e.start.dateTime) : fechaDeDia(e.start.date);
      const fin = e.end.dateTime ? new Date(e.end.dateTime) : fechaDeDia(e.end.date);
      ocupados.push({ desde: ini.toISOString(), hasta: fin.toISOString() });
    }
    pagina = res.nextPageToken;
  } while (pagina && ocupados.length < 1000);

  const resp = UrlFetchApp.fetch(`${CONFIG.SUPABASE_URL}/rest/v1/rpc/reunion_sync_calendario`, {
    method: 'post',
    contentType: 'application/json',
    headers: { apikey: CONFIG.SUPABASE_CLAVE },
    payload: JSON.stringify({ p_secreto: CONFIG.SECRETO, p_eventos: ocupados.slice(0, 1000) }),
    muteHttpExceptions: true,
  });
  if (resp.getResponseCode() >= 300) throw new Error(`Supabase respondió ${resp.getResponseCode()}: ${resp.getContentText()}`);
  console.log(`Horarios ocupados enviados: ${resp.getContentText()}`);
}

// ─── Se corre una sola vez, a mano, desde el editor ──────────────────────────
function configurar() {
  if (CONFIG.SECRETO.length < 32) throw new Error('Falta pegar el secreto en CONFIG.SECRETO.');
  for (const t of ScriptApp.getProjectTriggers()) {
    if (t.getHandlerFunction() === 'sincronizarCalendario') ScriptApp.deleteTrigger(t);
  }
  ScriptApp.newTrigger('sincronizarCalendario').timeBased().everyMinutes(15).create();
  sincronizarCalendario();
  console.log('Listo: tus horarios ocupados se mandan cada 15 minutos.');
}

// ─── Ayudas ──────────────────────────────────────────────────────────────────
function secretoValido(s) {
  if (typeof s !== 'string' || s.length !== CONFIG.SECRETO.length || CONFIG.SECRETO.length < 32) return false;
  let dif = 0;
  for (let i = 0; i < s.length; i++) dif |= s.charCodeAt(i) ^ CONFIG.SECRETO.charCodeAt(i);
  return dif === 0;
}

function detalle(r) {
  return [
    `Nombre: ${r.nombre}`,
    r.negocio ? `Negocio: ${r.negocio}` : null,
    `Correo: ${r.correo}`,
    r.telefono ? `WhatsApp: ${r.telefono}` : null,
    r.mensaje ? `\n${r.mensaje}` : null,
    `\nReservada desde zimablack.github.io/meetings`,
  ].filter(Boolean).join('\n');
}

function fechaLarga(iso) {
  const d = new Date(iso);
  const dias = ['domingo', 'lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado'];
  const meses = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];
  const [, m, dia, dow, hora] = Utilities.formatDate(d, CONFIG.ZONA, 'yyyy|M|d|u|HH:mm').split('|');
  return `${dias[Number(dow) % 7]} ${dia} de ${meses[Number(m) - 1]} a las ${hora} h`;
}

function fechaDeDia(ymd) {
  // Eventos de todo el día: medianoche de Mendoza (UTC-3)
  return new Date(`${ymd}T00:00:00-03:00`);
}

function responder(texto) {
  return ContentService.createTextOutput(texto);
}
