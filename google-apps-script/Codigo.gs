/**
 * ZMA BLK — reuniones, consultas y altas de Turnos: Google Calendar y correos.
 *
 * Conviene instalarlo en la cuenta de Google de Zima Black (zma.blk.design@gmail.com):
 * así los correos a los clientes salen desde Zima Black y las respuestas vuelven ahí.
 *
 * Qué hace:
 *  - Reunión reservada en zimablack.github.io/meetings: crea el evento en el calendario con Meet,
 *    le manda la confirmación al visitante y el aviso a Zima Black. Si se cancela, borra el evento.
 *  - Consulta del formulario de la landing de turnos: confirmación al cliente y aviso a Zima Black.
 *  - Alta (el cliente se suscribió y completó sus datos en la página de gracias):
 *    bienvenida con el plazo para pagar la puesta en marcha según cómo eligió pagar,
 *    pedido de material (logo, colores, fotos…) según el plan, y aviso a Zima Black.
 *  - Desde el portal: "Pagada" manda la confirmación del pago; "Activa" manda la página lista y las
 *    funciones activadas (premium sí o no). Cada paso avisa a Zima Black.
 *  - Cada hora revisa altas sin pagar y manda un recordatorio un día antes de que venza el plazo.
 *  - Cada 15 minutos manda a Supabase los horarios ocupados del calendario.
 *
 * Antes de usarlo: completá CONFIG.SECRETO (sale al correr supabase/calendario.sql).
 */
const CONFIG = {
  SECRETO: 'PEGAR-ACA-EL-SECRETO',
  // Quién recibe los avisos internos de cada paso. La cuenta que corre el script también los recibe.
  AVISOS: ['zma.blk.design@gmail.com'],
  // Si querés también una copia en tu correo personal, agregala acá. Vacío = no.
  COPIA_PERSONAL: '',
  SUPABASE_URL: 'https://ntqghdshcrqjlqrqssus.supabase.co',
  SUPABASE_CLAVE: 'sb_publishable_QNk3B_wuW5hLScTAZHAvZg_AZlZOChw', // clave pública, la misma de la página
  CALENDARIO: 'primary',
  ZONA: 'America/Argentina/Mendoza',
  DIAS_ADELANTE: 31,
  FIRMA: 'Pablo\nZMA BLK',
  WHATSAPP: '261 471-2481',
  PAGO_PUESTA: 'https://mpago.la/2kpsPoD',
  PUESTA_MONTO: '$250.000',
  DEMO: 'https://zimablack.github.io/portfolio/turnos/demo/',
  // Datos para transferir la puesta en marcha (alias o CBU). Vacío = se le pide que responda el correo.
  DATOS_TRANSFERENCIA: '',
};

const PLANES = {
  esencial: {
    nombre: 'Esencial', mensual: '$50.000', premium: false,
    funciones: ['Página de turnos y agenda del equipo', 'Su nombre, su logo y colores base', 'Servicios, horarios y equipo cargados'],
    material: ['Logo: un link a la imagen en buena calidad (Google Drive, Dropbox o el que use), en PNG con fondo transparente o en PDF si lo tiene.',
      'Colores: los de su marca, o una foto o su Instagram para tomarlos de ahí.',
      'Servicios: nombre, duración y precio de cada uno.',
      'Horarios: días y franjas en que toman turnos.',
      'Equipo: nombre de cada profesional y qué servicios hace.'],
  },
  estilo: {
    nombre: 'Estilo', mensual: '$70.000', premium: true,
    funciones: ['Todo lo del plan Esencial', 'Paleta de colores y tipografía de su marca', 'Fotos del salón y del equipo', 'Textos y promociones iniciales redactados'],
    material: null, // se arma abajo: Esencial + lo de Estilo
  },
  full: {
    nombre: 'Full', mensual: '$120.000', premium: true,
    funciones: ['Todo lo del plan Estilo', 'Mantenimiento y control semanal del sistema', 'Base de clientes, con historial, notas y cumpleaños',
      'Venta de productos junto con la reserva', 'Base de datos custodiada, con copias verificadas fuera del servidor', 'Soporte técnico prioritario'],
    material: null,
  },
};
PLANES.estilo.material = PLANES.esencial.material.concat([
  'Tipografía: si su marca usa una en particular, el nombre o el archivo.',
  'Fotos: del salón y del equipo, en una carpeta compartida.',
  'Promociones: las que quiera mostrar al empezar (las redactamos nosotros).']);
PLANES.full.material = PLANES.estilo.material.concat([
  'Clientes: si ya tiene una lista (planilla o agenda), un link para cargarla.',
  'Productos: los que quiere vender con la reserva, con precio y una foto de cada uno.']);

const MEDIOS = {
  tarjeta: 'con tarjeta, débito o dinero en Mercado Pago',
  cuotas: 'en cuotas con tarjeta',
  efectivo: 'en efectivo (Pago Fácil o Rapipago)',
  transferencia: 'por transferencia',
};

// ─── Avisos que llegan desde Supabase ─────────────────────────────────────────
function doPost(e) {
  let datos;
  try { datos = JSON.parse(e.postData.contents); } catch (err) { return responder('formato'); }
  if (!secretoValido(datos && datos.secreto)) return responder('no');

  const lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    if (datos.reserva) {
      const r = datos.reserva;
      if (!r.id || !r.inicio || !r.fin) return responder('formato');
      if (datos.tipo === 'nueva') reservaNueva(r);
      else if (datos.tipo === 'cancelada') reservaCancelada(r);
    } else if (datos.cliente) {
      const c = datos.cliente;
      if (!c.id || !c.correo) return responder('formato');
      if (yaProcesado(datos.tipo, c.id)) return responder('ok'); // el aviso llegó dos veces
      if (datos.tipo === 'consulta') consultaNueva(c);
      else if (datos.tipo === 'alta') altaNueva(c);
      else if (datos.tipo === 'pagada') altaPagada(c);
      else if (datos.tipo === 'activa') altaActiva(c);
      else if (datos.tipo === 'cancelada') altaCancelada(c);
    }
  } finally {
    lock.releaseLock();
  }
  return responder('ok');
}

// ─── Reuniones ────────────────────────────────────────────────────────────────
function reservaNueva(r) {
  if (buscarEvento(r.id)) return; // ya existe: el aviso llegó dos veces
  const evento = Calendar.Events.insert({
    summary: `Reunión ZMA BLK · ${r.nombre}`,
    description: detalleReunion(r),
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

  avisar(`Nueva reunión: ${r.negocio || r.nombre} · ${cuando}`,
    `${detalleReunion(r)}\n\n${meet ? 'Meet: ' + meet + '\n' : ''}Calendario: ${evento.htmlLink}\n`, r.correo);

  enviar(r.correo, `Reunión confirmada · ${cuando}`,
    `Hola, ${r.nombre}:\n\n` +
    `Su reunión quedó confirmada para el ${cuando} (hora de Mendoza, Argentina).\n` +
    (meet ? `Enlace de la videollamada: ${meet}\n` : '') +
    `También le llega la invitación del calendario.\n\n` +
    `Si necesita cambiarla o tiene alguna pregunta, responda este correo o escríbanos por WhatsApp al ${CONFIG.WHATSAPP}.\n\n` +
    CONFIG.FIRMA);
}

function reservaCancelada(r) {
  const ev = buscarEvento(r.id);
  if (ev) Calendar.Events.remove(CONFIG.CALENDARIO, ev.id, { sendUpdates: 'all' });
  avisar(`Reunión cancelada: ${r.negocio || r.nombre} · ${fechaLarga(r.inicio)}`,
    `${detalleReunion(r)}\n\nSe borró del calendario y Google le avisó al visitante.`);
}

function buscarEvento(reservaId) {
  const res = Calendar.Events.list(CONFIG.CALENDARIO, { privateExtendedProperty: `reservaId=${reservaId}`, showDeleted: false, maxResults: 5 });
  return (res.items || []).find((e) => e.status !== 'cancelled') || null;
}

// ─── Consultas de la landing ──────────────────────────────────────────────────
function consultaNueva(c) {
  enviar(c.correo, `Recibimos su consulta, ${c.nombre}`,
    `Hola, ${c.nombre}:\n\n` +
    `Recibimos su consulta por el sistema de turnos para ${c.local}. Le respondemos dentro de las próximas 24 horas hábiles, por este correo` +
    (c.telefono ? ' o por WhatsApp' : '') + `.\n\n` +
    `Mientras tanto, puede probar cómo reserva un cliente:\n${CONFIG.DEMO}\n\n` +
    `Su consulta:\n«${c.consulta}»\n\n` +
    CONFIG.FIRMA);

  avisar(`Nueva consulta: ${c.local} · ${c.nombre}`,
    [`Nombre: ${c.nombre}`, `Local: ${c.local}`, `Correo: ${c.correo}`, c.telefono ? `WhatsApp: ${c.telefono}` : null,
      c.origen ? `Vino de: ${c.origen}` : null, `\n${c.consulta}`, `\nRespondé este correo para contestarle.`].filter(Boolean).join('\n'),
    c.correo);
}

// ─── Altas ────────────────────────────────────────────────────────────────────
function altaNueva(c) {
  const p = PLANES[c.plan];
  if (!p) return;
  const vence = fechaLarga(c.vence);

  enviar(c.correo, `Bienvenido a Turnos, ${c.salon}: próximos pasos`,
    `Hola, ${c.nombre}:\n\n` +
    `Su suscripción al plan ${p.nombre} por ${c.meses} meses quedó registrada. Gracias por sumarse.\n\n` +
    `Para dejar su página de turnos funcionando faltan dos pasos:\n\n` +
    `1. Pagar la puesta en marcha: ${CONFIG.PUESTA_MONTO}, como uno de los primeros 10 clientes. ` +
    `Eligió pagarla ${MEDIOS[c.medio]}. El plazo es hasta el ${vence}.\n` +
    instruccionPago(c.medio) + `\n` +
    `2. Enviarnos el material de su salón. Le llega en un correo aparte, con la lista.\n\n` +
    (p.premium
      ? `Su plan incluye las funciones premium. Las activamos junto con su página.\n\n`
      : `Su plan no incluye las funciones premium. Si más adelante las quiere, puede pasar a Estilo o Full.\n\n`) +
    `Cualquier duda, responda este correo o escríbanos por WhatsApp al ${CONFIG.WHATSAPP}.\n\n` +
    CONFIG.FIRMA);

  enviar(c.correo, `Material para armar la página de ${c.salon}`,
    `Hola, ${c.nombre}:\n\n` +
    `Para armar su página con la estética del salón necesitamos:\n\n` +
    p.material.map((m) => `- ${m}`).join('\n') + `\n\n` +
    `Puede responder este correo con los links o mandarlos por WhatsApp al ${CONFIG.WHATSAPP}. ` +
    `Con el material completo y la puesta en marcha paga, su página queda lista en ${c.dias_armado || 5} días hábiles.\n\n` +
    CONFIG.FIRMA);

  avisar(`Nueva alta: ${c.salon} · ${p.nombre} ${c.meses} meses`,
    detalleAlta(c) + `\n\nSe le mandó la bienvenida y el pedido de material.\nPuesta en marcha pendiente: vence el ${vence}.\nCuando la cobres, marcala como pagada en el portal.`,
    c.correo);
}

function altaPagada(c) {
  const p = PLANES[c.plan] || { nombre: c.plan };
  enviar(c.correo, `Recibimos su pago, ${c.salon}`,
    `Hola, ${c.nombre}:\n\n` +
    `Recibimos el pago de la puesta en marcha. Ya empezamos a armar su página.\n\n` +
    `Si todavía no nos mandó el material (logo, colores, servicios, horarios y equipo), responda este correo con los links. ` +
    `Cuando esté todo, la página queda lista en ${c.dias_armado || 5} días hábiles y le avisamos para que la revise.\n\n` +
    CONFIG.FIRMA);
  avisar(`Puesta en marcha paga: ${c.salon}`, detalleAlta({ ...c, vence: null }) + `\n\nPlan ${p.nombre}. Cuando la página esté lista, marcala como activa en el portal con su link.`, c.correo);
}

function altaActiva(c) {
  const p = PLANES[c.plan];
  if (!p) return;
  enviar(c.correo, `La página de turnos de ${c.salon} está lista`,
    `Hola, ${c.nombre}:\n\n` +
    `Su página de turnos ya está funcionando:\n${c.enlace || '(le pasamos el link por WhatsApp)'}\n\n` +
    `Funciones activadas en su plan ${p.nombre}:\n` + p.funciones.map((f) => `- ${f}`).join('\n') + `\n\n` +
    (p.premium ? `Funciones premium: activadas.\n\n`
      : `Funciones premium: no están incluidas en su plan. Si las quiere sumar, responda este correo.\n\n`) +
    `Para que sus clientes reserven solos, comparta el link en su Instagram y en sus respuestas de WhatsApp. ` +
    `El acceso al panel del salón se lo pasamos por WhatsApp.\n\n` +
    `El abono mensual de ${p.mensual} se cobra por Mercado Pago, en la suscripción que ya hizo.\n\n` +
    CONFIG.FIRMA);
  avisar(`Activado: ${c.salon} · ${p.nombre} · premium ${p.premium ? 'sí' : 'no'}`, detalleAlta({ ...c, vence: null }) + (c.enlace ? `\nPágina: ${c.enlace}` : ''), c.correo);
}

function altaCancelada(c) {
  avisar(`Alta cancelada: ${c.salon}`, detalleAlta(c) + `\n\nNo se le mandó ningún correo al cliente.`, c.correo);
}

// ─── Recordatorios de pago (cada hora) ───────────────────────────────────────
function recordarPagos() {
  const resp = UrlFetchApp.fetch(`${CONFIG.SUPABASE_URL}/rest/v1/rpc/turnos_para_recordar`, {
    method: 'post', contentType: 'application/json', headers: { apikey: CONFIG.SUPABASE_CLAVE },
    payload: JSON.stringify({ p_secreto: CONFIG.SECRETO }), muteHttpExceptions: true,
  });
  if (resp.getResponseCode() >= 300) throw new Error(`Supabase respondió ${resp.getResponseCode()}: ${resp.getContentText()}`);
  const lista = JSON.parse(resp.getContentText() || '[]');
  lista.forEach(recordarPago);
  console.log(`Recordatorios enviados: ${lista.length}`);
}

function recordarPago(c) {
  const vence = fechaLarga(c.vence);
  enviar(c.correo, `Recordatorio: puesta en marcha de ${c.salon}`,
    `Hola, ${c.nombre}:\n\n` +
    `Le recordamos que el plazo para pagar la puesta en marcha de ${CONFIG.PUESTA_MONTO} vence el ${vence}. ` +
    `Con ese pago reservamos su lugar entre los primeros 10 clientes y empezamos a armar su página.\n\n` +
    instruccionPago(c.medio) + `\n` +
    `Si ya la pagó, responda este correo con el comprobante y lo dejamos registrado.\n\n` +
    CONFIG.FIRMA);
  avisar(`Puesta en marcha sin pagar: ${c.salon}, vence ${vence}`, detalleAlta(c) + `\n\nSe le mandó el recordatorio.`, c.correo);
}

function instruccionPago(medio) {
  if (medio === 'transferencia') {
    return CONFIG.DATOS_TRANSFERENCIA
      ? `Datos para transferir:\n${CONFIG.DATOS_TRANSFERENCIA}\nCuando transfiera, responda este correo con el comprobante.\n`
      : `Responda este correo y le pasamos los datos para transferir.\n`;
  }
  if (medio === 'efectivo') return `En este link elige pagar en efectivo y le da el cupón para Pago Fácil o Rapipago:\n${CONFIG.PAGO_PUESTA}\n`;
  if (medio === 'cuotas') return `En este link elige la tarjeta y la cantidad de cuotas:\n${CONFIG.PAGO_PUESTA}\n`;
  return `Puede pagarla acá:\n${CONFIG.PAGO_PUESTA}\n`;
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
    if (['sincronizarCalendario', 'recordarPagos'].includes(t.getHandlerFunction())) ScriptApp.deleteTrigger(t);
  }
  ScriptApp.newTrigger('sincronizarCalendario').timeBased().everyMinutes(15).create();
  ScriptApp.newTrigger('recordarPagos').timeBased().everyHours(1).create();
  sincronizarCalendario();
  console.log('Listo: horarios cada 15 minutos y recordatorios de pago cada hora.');
}

// ─── Ayudas ──────────────────────────────────────────────────────────────────
function enviar(para, asunto, cuerpo) {
  MailApp.sendEmail({ to: para, name: 'ZMA BLK', subject: asunto, body: cuerpo });
}

// Aviso interno: a Zima Black (y a la cuenta que corre el script). Si respondés, le contestás al cliente.
function avisar(asunto, cuerpo, responderA) {
  const yo = Session.getEffectiveUser().getEmail();
  const destinos = [...new Set([yo].concat(CONFIG.AVISOS, CONFIG.COPIA_PERSONAL || []).filter(Boolean).map((x) => x.toLowerCase()))];
  const m = { to: destinos.join(','), name: 'Avisos ZMA BLK', subject: asunto, body: cuerpo };
  if (responderA) m.replyTo = responderA;
  MailApp.sendEmail(m);
}

// Evita mandar dos veces el mismo correo si Supabase reintenta el aviso
function yaProcesado(tipo, id) {
  const props = PropertiesService.getScriptProperties();
  const clave = `hecho:${tipo}:${id}`;
  if (props.getProperty(clave)) return true;
  props.setProperty(clave, new Date().toISOString());
  return false;
}

function secretoValido(s) {
  if (typeof s !== 'string' || s.length !== CONFIG.SECRETO.length || CONFIG.SECRETO.length < 32) return false;
  let dif = 0;
  for (let i = 0; i < s.length; i++) dif |= s.charCodeAt(i) ^ CONFIG.SECRETO.charCodeAt(i);
  return dif === 0;
}

function detalleReunion(r) {
  return [
    `Nombre: ${r.nombre}`,
    r.negocio ? `Negocio: ${r.negocio}` : null,
    `Correo: ${r.correo}`,
    r.telefono ? `WhatsApp: ${r.telefono}` : null,
    r.mensaje ? `\n${r.mensaje}` : null,
    `\nReservada desde zimablack.github.io/meetings`,
  ].filter(Boolean).join('\n');
}

function detalleAlta(c) {
  const p = PLANES[c.plan] || { nombre: c.plan, premium: false };
  return [
    `Salón: ${c.salon}`,
    `Nombre: ${c.nombre}`,
    `Correo: ${c.correo}`,
    c.telefono ? `WhatsApp: ${c.telefono}` : null,
    `Plan: ${p.nombre} · ${c.meses} meses · premium ${p.premium ? 'sí' : 'no'}`,
    `Puesta en marcha: ${MEDIOS[c.medio] || c.medio}${c.vence ? ', vence el ' + fechaLarga(c.vence) : ''}`,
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
