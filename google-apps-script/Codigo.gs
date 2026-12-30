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
  // Textos de los correos al cliente: el script los lee de este archivo del repositorio (solo texto, nunca código).
  // Cambiar un correo = editar ese archivo. Si no se puede leer, usa los textos de abajo (TEXTOS).
  TEXTOS_URL: 'https://raw.githubusercontent.com/ZimaBlack/meetings/main/google-apps-script/correos.json',
};

const PLANES = {
  esencial: {
    nombre: 'Esencial', mensual: '$50.000', premium: false,
    funciones: ['Página de turnos y agenda del equipo', 'Su nombre, su logo y colores base', 'Servicios, horarios y equipo cargados'],
    material: ['Logo: en buena calidad, PNG o PDF',
      'Marca: su Instagram o el material gráfico que tenga',
      'Servicios: nombre, duración y precio',
      'Horarios: días y franjas en que toman turnos',
      'Equipo: cada profesional y qué servicios hace'],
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
  'Fotos: del salón y del equipo',
  'Promociones: las que quiera mostrar (las redactamos nosotros)']);
PLANES.full.material = PLANES.estilo.material.concat([
  'Clientes: su lista actual, si la tiene',
  'Productos: los que vende, con precio y una foto']);

// Íconos del pedido de material (símbolos de texto en blanco y negro, no emoji de color)
const ICONOS = {
  Logo: '\u25C6\uFE0E', Marca: '\u25D0\uFE0E', Servicios: '\u2702\uFE0E', Horarios: '\u25F7\uFE0E',
  Equipo: '\u263A\uFE0E', Fotos: '\u25A3\uFE0E', Promociones: '\u2726\uFE0E',
  Clientes: '\u2630\uFE0E', Productos: '\u25EB\uFE0E', Dominio: '@',
}

const MEDIOS = {
  tarjeta: 'con tarjeta, débito o dinero en Mercado Pago',
  cuotas: 'en cuotas con tarjeta',
  efectivo: 'en efectivo (Pago Fácil o Rapipago)',
  transferencia: 'por transferencia',
};

// ─── Textos de los correos al cliente ─────────────────────────────────────────
// Respaldo: los mismos textos que google-apps-script/correos.json. Los {{nombre}} se completan con los datos.
const TEXTOS = {
  consulta: {
    asunto: 'Recibimos su consulta, {{nombre}}',
    cuerpo: 'Hola, {{nombre}}:\n\nRecibimos su consulta por el sistema de turnos para {{local}}. Le respondemos dentro de las próximas 24 horas hábiles, por este correo{{o_whatsapp}}.\n\n» Su consulta: «{{consulta}}»\n\nMientras tanto, puede probar cómo reserva un cliente:\n{{demo}}\n\n{{firma}}',
  },
  reunion: {
    asunto: 'Reunión confirmada · {{cuando}}',
    cuerpo: 'Hola, {{nombre}}:\n\nSu reunión quedó confirmada.\n\nDía: {{cuando}} (hora de Mendoza)\nDuración: 30 minutos\nDónde: videollamada de Google Meet\n\n{{meet}}» También le llega la invitación del calendario, para agendarla con un toque.\n\nSi necesita cambiarla o tiene alguna pregunta, responda este correo o escríbanos por WhatsApp al {{whatsapp}}.\n\n{{firma}}',
  },
  bienvenida: {
    asunto: 'Bienvenido a Turnos, {{salon}}',
    cuerpo: 'Hola, {{nombre}}:\n\nRecibimos sus datos. Para empezar falta un solo paso: pagar la puesta en marcha.\n\n1. Pague la puesta en marcha\nMonto: {{monto}}\nCómo: {{como}}\nPlazo: hasta el {{vence}}\n{{pago}}\n» Todavía no es la suscripción. El abono de {{mensual}} por mes empieza recién cuando su página esté lista y usted la apruebe.\n\nDespués del pago:\n- Nos manda el material y el nombre de su dominio\n- Armamos su página en {{dias}} días hábiles\n- La revisa y activa la suscripción\n\nCualquier duda, responda este correo o escríbanos por WhatsApp al {{whatsapp}}.\n\n{{firma}}',
  },
  pagada: {
    asunto: 'Recibimos su pago, {{salon}}: ahora, el material',
    cuerpo: 'Hola, {{nombre}}:\n\nRecibimos el pago de la puesta en marcha. Para armar su página necesitamos dos cosas.\n\n1. El material del salón\n{{material}}\nResponda este correo con los links o mándelos por WhatsApp al {{whatsapp}}.\n\n2. Su dominio\nSi ya tiene uno (por ejemplo susalon.com.ar), mándenos el nombre y lo conectamos.\nSi no, mándenos dos o tres nombres. Le pasamos los pasos para registrarlo a nombre del salón en NIC Argentina, con la clave fiscal del titular.\n\n» Con todo eso, su página queda lista en {{dias}} días hábiles. Ahí le mandamos el link para activar la suscripción.\n\n{{firma}}',
  },
  activa: {
    asunto: 'La página de turnos de {{salon}} está lista',
    cuerpo: 'Hola, {{nombre}}:\n\nSu página de turnos está lista. Revísela y, si está todo bien, active la suscripción para abrirla a sus clientes.\n\n1. Revise su página\n{{pagina}}\n\n2. Active la suscripción\nPlan: {{plan}} · {{meses}} meses\nAbono: {{mensual}} por mes\nCobros: {{cobros}}\n{{suscripcion}}\n\n3. Compártala\nEn su Instagram y en WhatsApp, para que sus clientes reserven solos. El acceso al panel del salón se lo pasamos por WhatsApp.\n\n{{firma}}',
  },
  recordatorio: {
    asunto: 'Recordatorio: puesta en marcha de {{salon}}',
    cuerpo: 'Hola, {{nombre}}:\n\nEl plazo para pagar la puesta en marcha vence pronto. Con ese pago reserva su lugar y empezamos a armar su página.\n\n1. Pague la puesta en marcha\nMonto: {{monto}}\nCómo: {{como}}\nPlazo: hasta el {{vence}}\n{{pago}}\n» Si ya la pagó, responda este correo con el comprobante y lo dejamos registrado.\n\n{{firma}}',
  },
};

// Lee correos.json del repositorio (con caché de 10 minutos). Solo se usan textos: nada del archivo se ejecuta.
function textosRemotos() {
  const cache = CacheService.getScriptCache();
  let t = cache.get('textos-correos');
  if (!t && CONFIG.TEXTOS_URL) {
    try {
      const r = UrlFetchApp.fetch(CONFIG.TEXTOS_URL, { muteHttpExceptions: true, followRedirects: true });
      if (r.getResponseCode() === 200) { t = r.getContentText(); JSON.parse(t); cache.put('textos-correos', t, 600); }
      else console.log(`No se pudo leer correos.json (${r.getResponseCode()}): se usan los textos del script.`);
    } catch (e) { console.log(`correos.json no se pudo usar (${e}): se usan los textos del script.`); t = null; }
  }
  try { const j = t ? JSON.parse(t) : {}; return j && typeof j === 'object' ? j : {}; } catch (e) { return {}; }
}
const esTexto = (x, max) => typeof x === 'string' && x.length <= max;

// Asunto y cuerpo de un correo, con los {{datos}} completados. Si el archivo trae algo raro, usa el respaldo.
function texto(clave, datos) {
  const r = (textosRemotos().correos || {})[clave];
  const t = r && esTexto(r.asunto, 300) && esTexto(r.cuerpo, 20000) ? r : TEXTOS[clave];
  const llenar = (x) => x.replace(/\{\{(\w+)\}\}/g, (m, k) => (k in datos ? String(datos[k]) : ''));
  return { asunto: llenar(t.asunto).replace(/\s+/g, ' ').trim(), cuerpo: llenar(t.cuerpo) };
}

// Lista de material de cada plan e íconos: del archivo si son listas de textos válidas.
function materialDe(plan) {
  const m = (textosRemotos().material || {})[plan];
  return Array.isArray(m) && m.length && m.length <= 30 && m.every((x) => esTexto(x, 300)) ? m : (PLANES[plan] || PLANES.esencial).material;
}
function iconos() {
  const i = textosRemotos().iconos;
  return i && typeof i === 'object' && Object.values(i).every((x) => esTexto(x, 6)) ? i : ICONOS;
}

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

  const t = texto('reunion', { nombre: r.nombre, cuando, meet: meet ? meet + '\n\n' : '', whatsapp: CONFIG.WHATSAPP, firma: CONFIG.FIRMA });
  enviar(r.correo, t.asunto, t.cuerpo);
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
  const t = texto('consulta', { nombre: c.nombre, local: c.local, consulta: c.consulta, o_whatsapp: c.telefono ? ' o por WhatsApp' : '',
    demo: CONFIG.DEMO, firma: CONFIG.FIRMA });
  enviar(c.correo, t.asunto, t.cuerpo);

  avisar(`Nueva consulta: ${c.local} · ${c.nombre}`,
    [`Nombre: ${c.nombre}`, `Local: ${c.local}`, `Correo: ${c.correo}`, c.telefono ? `WhatsApp: ${c.telefono}` : null,
      c.origen ? `Vino de: ${c.origen}` : null, `\n${c.consulta}`].filter(Boolean).join('\n'),
    c.correo);
}

// ─── Altas ────────────────────────────────────────────────────────────────────
function altaNueva(c) {
  const p = PLANES[c.plan];
  if (!p) return;
  const vence = fechaLarga(c.vence);
  const dias = c.dias_armado || 5;

  // Un solo correo al dar el alta: lo único que tiene que hacer ahora es pagar la puesta en marcha.
  // El pedido de material y dominio va con la confirmación del pago (altaPagada).
  const t = texto('bienvenida', { nombre: c.nombre, salon: c.salon, monto: CONFIG.PUESTA_MONTO, como: MEDIOS[c.medio], vence,
    pago: instruccionPago(c.medio), mensual: p.mensual, dias, whatsapp: CONFIG.WHATSAPP, firma: CONFIG.FIRMA });
  enviar(c.correo, t.asunto, t.cuerpo);

  avisar(`Nueva alta: ${c.salon} · ${p.nombre} ${c.meses} meses`,
    detalleAlta(c) + `\n\nSe le mandó la bienvenida con el pago de la puesta en marcha. Cuando la cobres, marcala como pagada en el portal: ahí le llega el pedido de material y dominio.`,
    c.correo);
}

function altaPagada(c) {
  const p = PLANES[c.plan] || PLANES.esencial;
  const dias = c.dias_armado || 5;
  const t = texto('pagada', { nombre: c.nombre, salon: c.salon, material: materialDe(PLANES[c.plan] ? c.plan : 'esencial').map((m) => `- ${m}`).join('\n'),
    dias, whatsapp: CONFIG.WHATSAPP, firma: CONFIG.FIRMA });
  enviar(c.correo, t.asunto, t.cuerpo);
  avisar(`Puesta en marcha paga: ${c.salon}`, detalleAlta({ ...c, vence: null }) + `\n\nSe le pidió el material y el dominio. Cuando la página esté lista, marcala como activa en el portal con su link.`, c.correo);
}

function altaActiva(c) {
  const p = PLANES[c.plan];
  if (!p) return;
  const susc = (CONFIG.SUSCRIPCIONES[c.plan] || {})[c.meses];
  const t = texto('activa', { nombre: c.nombre, salon: c.salon, pagina: c.enlace || 'Le pasamos el link por WhatsApp.',
    plan: p.nombre, meses: c.meses, mensual: p.mensual, cobros: c.meses === 12 ? '11, el mes 12 es bonificado' : '6',
    suscripcion: susc || 'Le pasamos el link por WhatsApp.', firma: CONFIG.FIRMA });
  enviar(c.correo, t.asunto, t.cuerpo);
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
  const t = texto('recordatorio', { nombre: c.nombre, salon: c.salon, monto: CONFIG.PUESTA_MONTO, como: MEDIOS[c.medio] || c.medio, vence,
    pago: instruccionPago(c.medio), firma: CONFIG.FIRMA });
  enviar(c.correo, t.asunto, t.cuerpo);
  avisar(`Puesta en marcha sin pagar: ${c.salon}, vence ${vence}`, detalleAlta(c) + `\n\nSe le mandó el recordatorio.`, c.correo);
}

function instruccionPago(medio) {
  if (medio === 'transferencia') {
    return CONFIG.DATOS_TRANSFERENCIA
      ? `Datos para transferir: ${CONFIG.DATOS_TRANSFERENCIA}\nCuando transfiera, responda este correo con el comprobante.\n`
      : `Responda este correo y le pasamos los datos para transferir.\n`;
  }
  if (medio === 'efectivo') return `En el link elija pagar en efectivo: le da el cupón para Pago Fácil o Rapipago.\n${CONFIG.PAGO_PUESTA}\n`;
  if (medio === 'cuotas') return `En el link elija la tarjeta y las cuotas.\n${CONFIG.PAGO_PUESTA}\n`;
  return `${CONFIG.PAGO_PUESTA}\n`;
}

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
  const wa = escapar(CONFIG.WHATSAPP);
  return escapar(t).replace(/https:\/\/[^\s<]+/g, (u) => `<a href="${u}" style="color:${ESTILO.tinta};text-decoration:underline;">${u}</a>`)
    .split(wa).join(`<a href="${linkWhatsApp()}" style="color:${ESTILO.tinta};text-decoration:underline;">${wa}</a>`);
}
// El número de WhatsApp como link (wa.me): 261 471-2481 -> 5492614712481
function linkWhatsApp() {
  return 'https://wa.me/549' + String(CONFIG.WHATSAPP).replace(/\D/g, '');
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
  // Un renglón de lista con ícono si empieza con una palabra de ICONOS ("Logo: ..."): ícono, nombre en negrita y detalle
  const renglon = (x, borde) => {
    const k = x.indexOf(': '), ic = k > 0 ? iconos()[x.slice(0, k)] : null;
    if (!ic) return `<tr><td colspan="2" style="${borde}padding:9px 0;${F}font-size:15px;line-height:1.5;color:${E.tinta};">${enlazar(x)}</td></tr>`;
    return `<tr><td width="40" valign="top" style="${borde}padding:10px 12px 10px 0;">` +
      `<div style="width:30px;height:30px;line-height:30px;border:1px solid ${E.tinta};border-radius:999px;text-align:center;${F}font-size:14px;font-weight:800;color:${E.tinta};">${escapar(ic)}</div></td>` +
      `<td valign="top" style="${borde}padding:10px 0;${F}font-size:15px;line-height:1.45;color:${E.tinta};"><b>${escapar(x.slice(0, k))}</b><br><span style="color:${E.suave};">${enlazar(x.slice(k + 2))}</span></td></tr>`;
  };
  const lista = (items) => `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin:0 0 10px 0;">` +
    items.map((x, i) => renglon(x, i ? `border-top:1px solid ${E.linea};` : '')).join('') + `</table>`;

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
    ? `Aviso automático para Zima Black · <a href="https://zimablack.github.io/meetings/portal/" style="color:${E.tinta};font-weight:800;text-decoration:underline;">Abrir el portal</a>`
    : `<span style="color:${E.tinta};font-weight:800;">${escapar(firma).replace(/\n/g, '<br>')}</span><br><a href="${E.WEB}" style="color:${E.suave};text-decoration:underline;">zimablack.github.io/portfolio/turnos</a> · WhatsApp <a href="${linkWhatsApp()}" style="color:${E.suave};text-decoration:underline;">${escapar(CONFIG.WHATSAPP)}</a>`;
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
