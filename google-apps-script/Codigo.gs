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
  // Links de suscripción de Mercado Pago (plan y meses). Se mandan cuando la página está lista:
  // el abono empieza a correr recién ahí. Los de 12 meses: 11 cobros, sin prueba gratis.
  SUSCRIPCIONES: {
    esencial: { 6: 'https://mpago.la/13htX8v', 12: 'https://mpago.la/2rK2kFx' },
    estilo: { 6: 'https://mpago.la/2xsrtiS', 12: 'https://mpago.la/1zdcYsT' },
    full: { 6: 'https://mpago.la/2CZMj4N', 12: 'https://mpago.la/1XtJ8QJ' },
  },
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
    `Su reunión quedó confirmada.\n\n` +
    `Día: ${cuando} (hora de Mendoza)\n` +
    `Duración: 30 minutos\n` +
    `Dónde: videollamada de Google Meet\n\n` +
    (meet ? `${meet}\n\n` : '') +
    `» También le llega la invitación del calendario, para agendarla con un toque.\n\n` +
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
    `» Su consulta: «${c.consulta}»\n\n` +
    `Mientras tanto, puede probar cómo reserva un cliente:\n${CONFIG.DEMO}\n\n` +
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
  const dias = c.dias_armado || 5;

  enviar(c.correo, `Bienvenido a Turnos, ${c.salon}: próximos pasos`,
    `Hola, ${c.nombre}:\n\n` +
    `Recibimos sus datos. Gracias por elegirnos.\n\n` +
    `Plan: ${p.nombre} · ${c.meses} meses\n` +
    `Abono: ${p.mensual} por mes, desde que su página esté lista\n` +
    `Funciones premium: ${p.premium ? 'incluidas' : 'no incluidas'}\n\n` +
    `1. Pagar la puesta en marcha\n` +
    `Monto: ${CONFIG.PUESTA_MONTO} (precio para los primeros 10)\n` +
    `Cómo paga: ${MEDIOS[c.medio]}\n` +
    `Plazo: hasta el ${vence}\n` +
    instruccionPago(c.medio) + `\n` +
    `2. Enviarnos el material del salón\n` +
    `Logo, colores, servicios, horarios y equipo. Le llega la lista en un correo aparte.\n\n` +
    `3. Registrar el dominio de su página\n` +
    `El dominio (por ejemplo susalon.com.ar) queda a nombre del salón. Si ya tiene uno, respóndanos con el nombre y lo conectamos. Si no, se registra en NIC Argentina con la clave fiscal del titular (nivel 2 o más), mientras armamos su marca. Le mandamos los pasos y elegimos juntos el nombre más conveniente.\n\n` +
    `4. Revisar su página y activar la suscripción\n` +
    `Con el pago, el material y el dominio, la dejamos lista en ${dias} días hábiles. Ahí le mandamos el link de la suscripción: el abono empieza a correr recién entonces.\n\n` +
    (p.premium ? '' : `» Si más adelante quiere las funciones premium, puede pasar a Estilo o Full.\n\n`) +
    `Cualquier duda, responda este correo o escríbanos por WhatsApp al ${CONFIG.WHATSAPP}.\n\n` +
    CONFIG.FIRMA);

  enviar(c.correo, `Material para armar la página de ${c.salon}`,
    `Hola, ${c.nombre}:\n\n` +
    `Para armar su página con la estética del salón necesitamos:\n\n` +
    p.material.map((m) => `- ${m}`).join('\n') + `\n\n` +
    `Dominio:\n` +
    `- Si ya tiene uno, el nombre (por ejemplo susalon.com.ar).\n` +
    `- Si no tiene, dos o tres nombres que le gusten: le decimos cuál conviene y cómo registrarlo en NIC Argentina con su clave fiscal.\n\n` +
    `» Puede responder este correo con los links o mandarlos por WhatsApp al ${CONFIG.WHATSAPP}.\n\n` +
    `Con el material completo, el dominio y la puesta en marcha paga, su página queda lista en ${dias} días hábiles.\n\n` +
    CONFIG.FIRMA);

  avisar(`Nueva alta: ${c.salon} · ${p.nombre} ${c.meses} meses`,
    detalleAlta(c) + `\n\nSe le mandó la bienvenida y el pedido de material. Cuando cobres la puesta en marcha, marcala como pagada en el portal.`,
    c.correo);
}

function altaPagada(c) {
  const p = PLANES[c.plan] || { nombre: c.plan };
  const dias = c.dias_armado || 5;
  enviar(c.correo, `Recibimos su pago, ${c.salon}`,
    `Hola, ${c.nombre}:\n\n` +
    `Recibimos el pago de la puesta en marcha. Ya empezamos a armar su página.\n\n` +
    `Pago recibido: ${CONFIG.PUESTA_MONTO}\n` +
    `Plan: ${p.nombre} · ${c.meses} meses\n\n` +
    `1. Material y dominio\n` +
    `Si todavía no nos los mandó (logo, colores, servicios, horarios, equipo y el nombre de su dominio), responda este correo con los links.\n\n` +
    `2. Armado\n` +
    `Con todo el material, la página queda lista en ${dias} días hábiles.\n\n` +
    `3. Revisión y suscripción\n` +
    `Le avisamos por correo para que la vea, con el link para activar la suscripción. El abono empieza a correr recién ahí.\n\n` +
    CONFIG.FIRMA);
  avisar(`Puesta en marcha paga: ${c.salon}`, detalleAlta({ ...c, vence: null }) + `\n\nCuando la página esté lista, marcala como activa en el portal con su link.`, c.correo);
}

function altaActiva(c) {
  const p = PLANES[c.plan];
  if (!p) return;
  const susc = (CONFIG.SUSCRIPCIONES[c.plan] || {})[c.meses];
  enviar(c.correo, `La página de turnos de ${c.salon} está lista`,
    `Hola, ${c.nombre}:\n\n` +
    `Su página de turnos está lista. Revísela y, si está todo bien, active la suscripción para abrirla a sus clientes.\n\n` +
    `1. Revise su página\n` +
    (c.enlace ? `${c.enlace}\n` : `Le pasamos el link por WhatsApp.\n`) + `\n` +
    `2. Active la suscripción\n` +
    `Plan: ${p.nombre} · ${c.meses} meses\n` +
    `Abono: ${p.mensual} por mes, por Mercado Pago\n` +
    (c.meses === 12 ? `Cobros: 11, el mes 12 es bonificado\n` : `Cobros: 6\n`) +
    (susc ? `${susc}\n` : `Le pasamos el link por WhatsApp.\n`) + `\n` +
    `3. Comparta el link\n` +
    `En su Instagram y en sus respuestas de WhatsApp, para que sus clientes reserven solos. El acceso al panel del salón se lo pasamos por WhatsApp.\n\n` +
    `Funciones activadas en su plan:\n` + p.funciones.map((f) => `- ${f}`).join('\n') + `\n\n` +
    (p.premium ? `» Funciones premium: activadas.\n\n` : `» Si quiere sumar las funciones premium, responda este correo.\n\n`) +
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
    `Le recordamos que el plazo para pagar la puesta en marcha vence pronto. Con ese pago reservamos su lugar entre los primeros 10 clientes y empezamos a armar su página.\n\n` +
    `Monto: ${CONFIG.PUESTA_MONTO}\n` +
    `Cómo paga: ${MEDIOS[c.medio] || c.medio}\n` +
    `Vence: el ${vence}\n\n` +
    instruccionPago(c.medio) + `\n` +
    `» Si ya la pagó, responda este correo con el comprobante y lo dejamos registrado.\n\n` +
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
  MailApp.sendEmail({ to: para, name: 'ZMA BLK', subject: asunto, body: cuerpo, htmlBody: plantilla(asunto, cuerpo, false) });
}

// ─── Diseño de los correos ────────────────────────────────────────────────────
// Toma el mismo texto del correo y lo arma con la estética de ZMA BLK: logo, papel claro, tinta negra
// y un acento. Un link solo en su renglón se vuelve botón; los renglones que empiezan con "- ", lista.
const ESTILO = {
  LOGO: 'https://zimablack.github.io/portfolio/correo/firma-zma-blk.png',
  WEB: 'https://zimablack.github.io/portfolio/turnos/',
  fondo: '#f2f2f2', papel: '#ffffff', tinta: '#111111', suave: '#6e6e6e', linea: '#e2e2e2', gris: '#f6f6f6',
  letra: "'Nunito Sans', Helvetica, Arial, sans-serif",
};

function etiquetaBoton(url) {
  if (url === CONFIG.PAGO_PUESTA) return 'Pagar la puesta en marcha';
  if (url === CONFIG.DEMO) return 'Probar la reserva';
  if (Object.values(CONFIG.SUSCRIPCIONES).some((p) => Object.values(p).includes(url))) return 'Activar la suscripción';
  if (/meet\.google\.com/.test(url)) return 'Entrar a la videollamada';
  if (/calendar\.google\.com/.test(url)) return 'Ver en el calendario';
  return 'Abrir la página';
}

function escapar(t) {
  return String(t).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

function enlazar(t) {
  return escapar(t).replace(/https:\/\/[^\s<]+/g, (u) => `<a href="${u}" style="color:${ESTILO.tinta};text-decoration:underline;">${u}</a>`);
}

function plantilla(asunto, cuerpo, interno) {
  const E = ESTILO;
  const F = `font-family:${E.letra};`;
  const txt = `margin:0 0 14px 0;${F}font-size:16px;line-height:1.6;color:${E.tinta};`;
  const esDato = (x) => /^[A-ZÁÉÍÓÚÑ¿][^:]{0,24}: \S/.test(x) && !/^https?:/.test(x);
  const esLink = (x) => /^https:\/\/\S+$/.test(x);
  const card = (inner, extra) => `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin:0 0 14px 0;background:${E.papel};border:1px solid ${E.linea};border-radius:14px;${extra || ''}"><tr><td style="padding:18px 20px;">${inner}</td></tr></table>`;
  const boton = (u) => `<table role="presentation" cellpadding="0" cellspacing="0" border="0" style="margin:8px 0 4px 0;"><tr><td style="border-radius:999px;background:${E.tinta};">` +
    `<a href="${u}" style="display:inline-block;padding:13px 24px;${F}font-size:13px;font-weight:800;letter-spacing:1.5px;text-transform:uppercase;color:#ffffff;text-decoration:none;">${escapar(etiquetaBoton(u))}</a></td></tr></table>`;
  const datos = (filas) => `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin:0 0 10px 0;">` +
    filas.map((x, i) => { const k = x.indexOf(': ');
      const borde = i ? `border-top:1px solid ${E.linea};` : '';
      return `<tr><td valign="top" style="${borde}padding:10px 12px 10px 0;${F}font-size:11px;font-weight:800;letter-spacing:1.5px;text-transform:uppercase;color:${E.suave};white-space:nowrap;">${escapar(x.slice(0, k))}</td>` +
        `<td style="${borde}padding:10px 0;${F}font-size:15px;font-weight:700;line-height:1.45;color:${E.tinta};text-align:right;">${enlazar(x.slice(k + 2))}</td></tr>`; }).join('') + `</table>`;
  const lista = (items) => `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin:0 0 10px 0;">` +
    items.map((x, i) => `<tr><td style="${i ? `border-top:1px solid ${E.linea};` : ''}padding:9px 0;${F}font-size:15px;line-height:1.5;color:${E.tinta};">${enlazar(x)}</td></tr>`).join('') + `</table>`;

  // Contenido de un bloque: datos (filas con líneas finas), lista, botón o texto
  function contenido(renglones, dentro) {
    let out = '', par = [], dat = [], lis = [];
    const p = dentro ? `margin:0 0 10px 0;${F}font-size:15px;line-height:1.6;color:${E.tinta};` : txt;
    const cerrar = () => {
      if (par.length) { out += `<p style="${p}">${par.map(enlazar).join('<br>')}</p>`; par = []; }
      if (dat.length) { out += dentro ? datos(dat) : card(datos(dat)); dat = []; }
      if (lis.length) { out += dentro ? lista(lis) : card(lista(lis)); lis = []; }
    };
    for (const r of renglones) {
      const x = r.trim();
      if (!x) continue;
      if (esLink(x) && !interno) { cerrar(); out += boton(x); }
      else if (/^- /.test(x)) { if (par.length || dat.length) cerrar(); lis.push(x.slice(2)); }
      else if (esDato(x)) { if (par.length || lis.length) cerrar(); dat.push(x); }
      else { if (dat.length || lis.length) cerrar(); par.push(x); }
    }
    cerrar();
    return out;
  }

  const firma = CONFIG.FIRMA.trim();
  let html = '';
  const bloques = String(cuerpo).replace(/\r/g, '').split(/\n{2,}/);
  for (let i = 0; i < bloques.length; i++) {
    const t = bloques[i].trim();
    if (!t || t === firma) continue;
    const renglones = t.split('\n');
    const paso = renglones[0].match(/^(\d+)\. (.+)$/);
    if (paso && !interno) {
      html += card(
        `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin:0 0 12px 0;"><tr>` +
        `<td valign="top" style="${F}font-size:11px;font-weight:800;letter-spacing:2px;text-transform:uppercase;color:${E.suave};padding:0 0 6px 0;">Paso ${paso[1]}</td></tr>` +
        `<tr><td style="${F}font-size:18px;font-weight:800;line-height:1.3;color:${E.tinta};padding:0 0 12px 0;border-bottom:1px solid ${E.linea};">${escapar(paso[2])}</td></tr></table>` +
        contenido(renglones.slice(1), true));
    } else if (/^» /.test(t)) {
      html += `<p style="margin:0 0 14px 0;padding:14px 18px;border-radius:14px;background:${E.gris};${F}font-size:14px;line-height:1.55;color:${E.tinta};">${enlazar(t.slice(2)).replace(/\n/g, '<br>')}</p>`;
    } else if (/:$/.test(renglones[0]) && renglones.slice(1).every((x) => /^- /.test(x.trim())) && renglones.length > 1) {
      // Un título con su lista: una card con el título arriba
      html += card(`<div style="${F}font-size:11px;font-weight:800;letter-spacing:2px;text-transform:uppercase;color:${E.suave};padding:0 0 4px 0;">${escapar(renglones[0].replace(/:$/, ''))}</div>` +
        lista(renglones.slice(1).map((x) => x.trim().slice(2))));
    } else {
      html += contenido(renglones, false);
    }
  }

  const etiqueta = interno ? 'Aviso interno' : 'Turnos';
  const pie = interno
    ? `Aviso automático para Zima Black. Respondé este correo para contestarle al cliente.`
    : `<span style="color:${E.tinta};font-weight:800;">${escapar(firma).replace(/\n/g, '<br>')}</span><br><a href="${E.WEB}" style="color:${E.suave};text-decoration:underline;">zimablack.github.io/portfolio/turnos</a> · WhatsApp ${escapar(CONFIG.WHATSAPP)}`;
  return `<!DOCTYPE html><html lang="es"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>${escapar(asunto)}</title></head>` +
    `<body style="margin:0;padding:0;background:${E.fondo};">` +
    `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background:${E.fondo};"><tr><td align="center" style="padding:24px 12px;">` +
    `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="max-width:560px;">` +
    `<tr><td style="padding:8px 4px 16px 4px;border-bottom:1px solid ${E.tinta};"><table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0"><tr>` +
    `<td valign="middle"><img src="${E.LOGO}" width="52" height="38" alt="ZMA BLK" style="display:block;border:0;"></td>` +
    `<td valign="middle" align="right" style="${F}font-size:11px;font-weight:800;letter-spacing:2px;text-transform:uppercase;color:${E.tinta};">${etiqueta}</td>` +
    `</tr></table></td></tr>` +
    `<tr><td style="padding:22px 4px 14px 4px;${F}font-size:22px;line-height:1.3;font-weight:800;color:${E.tinta};">${escapar(asunto)}</td></tr>` +
    `<tr><td style="padding:0;">${html}</td></tr>` +
    `<tr><td style="padding:16px 4px 8px 4px;border-top:1px solid ${E.linea};${F}font-size:13px;line-height:1.6;color:${E.suave};">${pie}</td></tr>` +
    `</table></td></tr></table></body></html>`;
}

// Aviso interno: a Zima Black (y a la cuenta que corre el script). Si respondés, le contestás al cliente.
function avisar(asunto, cuerpo, responderA) {
  const yo = Session.getEffectiveUser().getEmail();
  const destinos = [...new Set([yo].concat(CONFIG.AVISOS, CONFIG.COPIA_PERSONAL || []).filter(Boolean).map((x) => x.toLowerCase()))];
  const m = { to: destinos.join(','), name: 'Avisos ZMA BLK', subject: asunto, body: cuerpo, htmlBody: plantilla(asunto, cuerpo, true) };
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
