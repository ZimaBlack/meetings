import { rpc, auth, configurado, demo, ErrorApi, diaLocal, horaLocal, hoyLocal, sumarDias, ZONA } from '../api.js';

const $ = (s) => document.querySelector(s);
const el = (tag, props = {}, ...hijos) => { const n = Object.assign(document.createElement(tag), props); n.append(...hijos); return n; };
const CLAVE_SESION = 'reunion-panel';
const fmtPartes = new Intl.DateTimeFormat('es-AR', { timeZone: ZONA, weekday: 'long', day: 'numeric', month: 'long' });
const fmtDia = { format: (d) => { const p = Object.fromEntries(fmtPartes.formatToParts(d).map((x) => [x.type, x.value])); return `${p.weekday} ${p.day} de ${p.month}`; } };
const ESTADOS = { pendiente: 'Pendiente', confirmada: 'Confirmada', hecha: 'Hecha', cancelada: 'Cancelada' };
let ver = 'proximas';

// La sesión vive solo en esta pestaña (sessionStorage): al cerrarla hay que volver a entrar.
const sesion = {
  leer() { try { return JSON.parse(sessionStorage.getItem(CLAVE_SESION)); } catch { return null; } },
  guardar(s) { sessionStorage.setItem(CLAVE_SESION, JSON.stringify({ access_token: s.access_token, refresh_token: s.refresh_token, expires_at: s.expires_at })); },
  borrar() { sessionStorage.removeItem(CLAVE_SESION); },
};

async function token() {
  let s = sesion.leer();
  if (!s) return null;
  if (s.expires_at && s.expires_at * 1000 < Date.now() + 60e3) {
    try { s = await auth('token?grant_type=refresh_token', { refresh_token: s.refresh_token }); sesion.guardar(s); }
    catch { sesion.borrar(); return null; }
  }
  return s.access_token;
}

async function llamar(nombre, args) {
  const t = await token();
  if (!t) { mostrarAcceso('La sesión terminó. Entrá de nuevo.'); throw new ErrorApi('sin_sesion', 401); }
  try { return await rpc(nombre, args, t); }
  catch (e) {
    if (e.estado === 401 || e.codigo === 'no_autorizado') { sesion.borrar(); mostrarAcceso(e.codigo === 'no_autorizado' ? 'Esta cuenta no tiene acceso al panel.' : 'La sesión terminó. Entrá de nuevo.'); }
    throw e;
  }
}

function avisar(id, texto) { const a = $(id); a.textContent = texto || ''; a.hidden = !texto; }

function mostrar(id) {
  for (const s of ['#acceso', '#olvido', '#nueva', '#panel']) $(s).hidden = s !== id;
  $('#salir').hidden = id !== '#panel';
}

function mostrarAcceso(texto) {
  mostrar('#acceso');
  avisar('#aviso-acceso', texto);
}

// ─── Olvidé mi contraseña ───────────────────────────────────────────────────
// Supabase manda un correo con un enlace que vuelve a esta misma página con una sesión de recuperación.
// El aviso es siempre el mismo, exista o no el correo, para no revelar quién tiene cuenta.
const AVISO_OLVIDO = 'Si ese correo tiene acceso, en unos minutos te llega un enlace para crear una contraseña nueva. Revisá también la carpeta de spam.';

async function pedirRecuperacion(ev) {
  ev.preventDefault();
  const correo = $('#correo-olvido').value.trim();
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(correo)) { avisar('#aviso-olvido', 'Revisá el correo.'); return; }
  $('#enviar-olvido').disabled = true;
  try {
    const volver = location.origin + location.pathname;
    await auth(`recover?redirect_to=${encodeURIComponent(volver)}`, { email: correo });
    avisar('#aviso-olvido', AVISO_OLVIDO);
  } catch (e) {
    avisar('#aviso-olvido', e.codigo === 'sin_conexion' ? 'No pude conectar. Revisá la conexión.'
      : e.estado === 429 ? 'Ya se pidieron varios enlaces. Esperá un rato y probá de nuevo.' : AVISO_OLVIDO);
  } finally { $('#enviar-olvido').disabled = false; }
}

// Al volver desde el correo: los datos llegan después del # de la dirección. Se leen y se borran de la barra.
function leerVueltaDeCorreo() {
  const datos = new URLSearchParams(location.hash.slice(1));
  const consulta = new URLSearchParams(location.search);
  const error = datos.get('error_code') || datos.get('error') || consulta.get('error_code') || consulta.get('error');
  if (!error && !datos.get('access_token')) return false;
  history.replaceState(null, '', location.pathname + (demo ? '?demo' : ''));
  if (error) { mostrarAcceso('El enlace venció o ya se usó. Pedí uno nuevo con «Olvidé mi contraseña».'); return true; }
  if (datos.get('type') !== 'recovery') return false;
  const expira = Number(datos.get('expires_at')) || Math.floor(Date.now() / 1000) + Number(datos.get('expires_in') || 3600);
  sesion.guardar({ access_token: datos.get('access_token'), refresh_token: datos.get('refresh_token'), expires_at: expira });
  mostrar('#nueva');
  $('#clave-nueva').focus();
  return true;
}

async function guardarNueva(ev) {
  ev.preventDefault();
  avisar('#aviso-nueva', '');
  const clave = $('#clave-nueva').value, repetida = $('#clave-repetir').value;
  if (clave.length < 8) { avisar('#aviso-nueva', 'Usá al menos 8 caracteres.'); return; }
  if (clave !== repetida) { avisar('#aviso-nueva', 'Las dos contraseñas no coinciden.'); return; }
  const t = await token();
  if (!t) { mostrarAcceso('El enlace venció. Pedí uno nuevo con «Olvidé mi contraseña».'); return; }
  $('#guardar-nueva').disabled = true;
  try {
    await auth('user', { password: clave }, t, 'PUT');
    $('#clave-nueva').value = ''; $('#clave-repetir').value = '';
    if (!(await llamar('reunion_es_admin'))) { sesion.borrar(); mostrarAcceso('La contraseña se cambió, pero esta cuenta no tiene acceso al panel.'); return; }
    await mostrarPanel();
  } catch (e) {
    if (e.codigo === 'sin_sesion' || e.codigo === 'no_autorizado') return;
    avisar('#aviso-nueva', e.codigo === 'same_password' ? 'Tiene que ser distinta de la anterior.'
      : e.codigo === 'weak_password' ? 'Elegí una contraseña más segura.'
      : e.estado === 401 || e.estado === 403 ? 'El enlace venció. Pedí uno nuevo con «Olvidé mi contraseña».'
      : 'No se pudo guardar. Probá de nuevo.');
  } finally { $('#guardar-nueva').disabled = false; }
}

async function mostrarPanel() {
  mostrar('#panel');
  await Promise.all([cargarReservas(), cargarBloqueos(), cargarAltas()]);
}

async function entrar(ev) {
  ev.preventDefault();
  avisar('#aviso-acceso', '');
  const correo = $('#correo').value.trim(), clave = $('#clave').value;
  if (!correo || !clave) { avisar('#aviso-acceso', 'Completá el correo y la contraseña.'); return; }
  $('#entrar').disabled = true;
  try {
    const s = await auth('token?grant_type=password', { email: correo, password: clave });
    sesion.guardar(s);
    $('#clave').value = '';
    if (!(await llamar('reunion_es_admin'))) { sesion.borrar(); mostrarAcceso('Esta cuenta no tiene acceso al panel.'); return; }
    await mostrarPanel();
  } catch (e) {
    if (e.codigo === 'sin_sesion' || e.codigo === 'no_autorizado') return;
    avisar('#aviso-acceso', e.codigo === 'sin_conexion' ? 'No pude conectar. Revisá la conexión.' : e.estado === 429 ? 'Demasiados intentos. Esperá un rato y probá de nuevo.' : 'Correo o contraseña incorrectos.');
  } finally { $('#entrar').disabled = false; }
}

async function salir() {
  const t = sesion.leer()?.access_token;
  sesion.borrar();
  if (t) auth('logout', {}, t).catch(() => {});
  mostrarAcceso('');
}

function telefonoWa(tel) { const d = (tel || '').replace(/\D/g, ''); return d.length >= 8 ? `https://wa.me/${d}` : null; }

function tarjeta(r) {
  const ini = new Date(r.inicio);
  const estado = el('span', { className: `chip reserva__estado estado--${r.estado}`, textContent: ESTADOS[r.estado] || r.estado });
  const cab = el('div', { className: 'reserva__cab' },
    el('span', { className: 'reserva__hora', textContent: horaLocal(ini) }),
    el('span', { className: 'reserva__nombre', textContent: r.nombre }), estado);
  const t = el('article', { className: `reserva reserva--${r.estado}` }, cab);
  if (r.negocio) t.append(el('p', { className: 'reserva__dato', textContent: r.negocio }));
  const contacto = el('p', { className: 'reserva__dato' });
  contacto.append(el('a', { href: `mailto:${encodeURIComponent(r.correo).replace('%40', '@')}`, textContent: r.correo }));
  if (r.telefono) {
    contacto.append(' · ');
    const wa = telefonoWa(r.telefono);
    contacto.append(wa ? el('a', { href: wa, target: '_blank', rel: 'noopener noreferrer', textContent: `WhatsApp ${r.telefono}` }) : r.telefono);
  }
  t.append(contacto);
  if (r.mensaje) {
    // Si el mensaje empieza con "Busca: …", los servicios elegidos se muestran como pastillas
    let texto = r.mensaje;
    const m = texto.match(/^(?:Busca|Le interesa): ([^\n]*)(?:\n+|$)/);
    if (m) {
      const fila = el('div', { className: 'reserva__interes' });
      m[1].split(',').map((x) => x.trim()).filter(Boolean).forEach((x) => fila.append(el('span', { className: 'chip', textContent: x })));
      t.append(fila);
      texto = texto.slice(m[0].length);
    }
    if (texto.trim()) t.append(el('p', { className: 'reserva__msg', textContent: texto.trim() }));
  }

  const acc = el('div', { className: 'reserva__acc' });
  const boton = (texto, nuevo) => {
    const b = el('button', { type: 'button', className: 'btn btn--chico', textContent: texto });
    b.addEventListener('click', async () => {
      if (nuevo === 'cancelada' && !confirm(`¿Cancelar la reunión con ${r.nombre}? El horario vuelve a quedar libre.`)) return;
      b.disabled = true; avisar('#aviso-panel', '');
      try { await llamar('reunion_admin_estado', { p_id: r.id, p_estado: nuevo }); await cargarReservas(); }
      catch (e) { if (e.codigo !== 'sin_sesion') avisar('#aviso-panel', e.codigo === 'horario_ocupado' ? 'Ese horario ya lo tomó otra persona: no se puede reactivar.' : 'No se pudo cambiar el estado.'); b.disabled = false; }
    });
    return b;
  };
  if (r.estado === 'pendiente') acc.append(boton('Confirmar', 'confirmada'));
  if (r.estado === 'pendiente' || r.estado === 'confirmada') acc.append(boton('Marcar hecha', 'hecha'), boton('Cancelar', 'cancelada'));
  if (r.estado === 'cancelada' || r.estado === 'hecha') acc.append(boton('Volver a pendiente', 'pendiente'));
  t.append(acc);
  return t;
}

async function cargarReservas() {
  const lista = $('#lista');
  lista.replaceChildren(el('p', { className: 'cargando', textContent: 'Cargando reuniones' }));
  avisar('#aviso-panel', '');
  try {
    const desde = ver === 'todas' ? sumarDias(hoyLocal(), -60) : null;
    let filas = await llamar('reunion_admin_reservas', { p_desde: desde });
    if (ver === 'proximas') filas = filas.filter((r) => r.estado !== 'cancelada' && r.estado !== 'hecha');
    lista.replaceChildren();
    if (!filas.length) { lista.append(el('p', { className: 'vacio', textContent: ver === 'proximas' ? 'No hay reuniones próximas.' : 'No hay reuniones en estos días.' })); return; }
    const grupos = new Map();
    for (const r of filas) { const k = diaLocal(new Date(r.inicio)); if (!grupos.has(k)) grupos.set(k, []); grupos.get(k).push(r); }
    const cont = el('div', { className: 'grupo' });
    for (const [k, rs] of grupos) {
      const largo = fmtDia.format(new Date(`${k}T15:00:00Z`));
      const g = el('div', { className: 'grupo' }, el('h2', { className: 'grupo__dia', textContent: `${largo}${k === hoyLocal() ? ' · hoy' : ''}` }));
      rs.forEach((r) => g.append(tarjeta(r)));
      cont.append(g);
    }
    lista.append(cont);
  } catch (e) {
    lista.replaceChildren();
    if (e.codigo !== 'sin_sesion') avisar('#aviso-panel', 'No pude cargar las reuniones.');
  }
}

// ─── Clientes de Turnos (altas) ───────────────────────────────────────────────
const PLANES = { esencial: 'Esencial', estilo: 'Estilo', full: 'Full' };
const MEDIOS = { tarjeta: 'tarjeta o débito', cuotas: 'cuotas', efectivo: 'efectivo', transferencia: 'transferencia' };
const ESTADOS_ALTA = { pendiente_pago: 'Falta pagar', pagada: 'Pagada', activa: 'Activa', cancelada: 'Cancelada' };
const COLOR_ALTA = { pendiente_pago: 'pendiente', pagada: 'confirmada', activa: 'hecha', cancelada: 'cancelada' };

function tarjetaAlta(a) {
  const vencida = a.estado === 'pendiente_pago' && new Date(a.vence) < new Date();
  const cab = el('div', { className: 'reserva__cab' },
    el('span', { className: 'reserva__nombre', textContent: a.salon }),
    el('span', { className: `chip reserva__estado estado--${COLOR_ALTA[a.estado]}`, textContent: vencida ? 'Plazo vencido' : ESTADOS_ALTA[a.estado] }));
  const t = el('article', { className: `reserva reserva--${COLOR_ALTA[a.estado]}` }, cab);
  t.append(el('p', { className: 'reserva__dato', textContent: `${a.nombre} · plan ${PLANES[a.plan] || a.plan} · ${a.meses} meses · paga ${MEDIOS[a.medio] || a.medio}` }));
  if (a.estado === 'pendiente_pago') {
    const vence = new Date(a.vence);
    t.append(el('p', { className: 'reserva__dato', textContent: `Vence ${fmtDia.format(vence)} a las ${horaLocal(vence)} h${a.recordada ? ' · recordatorio enviado' : ''}` }));
  }
  const contacto = el('p', { className: 'reserva__dato' });
  contacto.append(el('a', { href: `mailto:${encodeURIComponent(a.correo).replace('%40', '@')}`, textContent: a.correo }));
  if (a.telefono) {
    contacto.append(' · ');
    const wa = telefonoWa(a.telefono);
    contacto.append(wa ? el('a', { href: wa, target: '_blank', rel: 'noopener noreferrer', textContent: `WhatsApp ${a.telefono}` }) : a.telefono);
  }
  t.append(contacto);
  if (a.enlace) t.append(el('p', { className: 'reserva__dato' }, el('a', { href: a.enlace, target: '_blank', rel: 'noopener noreferrer', textContent: a.enlace })));

  const acc = el('div', { className: 'reserva__acc' });
  const cambiar = async (b, nuevo, enlace) => {
    b.disabled = true; avisar('#aviso-altas', '');
    try { await llamar('turnos_admin_estado', { p_id: a.id, p_estado: nuevo, p_enlace: enlace || null }); await cargarAltas(); }
    catch (e) { if (e.codigo !== 'sin_sesion') avisar('#aviso-altas', e.codigo === 'datos_invalidos' ? 'Revisá el link: tiene que empezar con https://' : 'No se pudo cambiar el estado.'); b.disabled = false; }
  };
  const boton = (texto, alHacer) => { const b = el('button', { type: 'button', className: 'btn btn--chico', textContent: texto }); b.addEventListener('click', () => alHacer(b)); return b; };
  if (a.estado === 'pendiente_pago') {
    acc.append(boton('Marcar pagada', (b) => { if (confirm(`¿Confirmás que ${a.salon} pagó la puesta en marcha? Le llega el correo de pago recibido.`)) cambiar(b, 'pagada'); }));
  }
  if (a.estado === 'pagada') {
    const campo = el('input', { type: 'url', placeholder: 'https://… (la página del salón)', maxLength: 300, className: 'alta__enlace' });
    campo.setAttribute('aria-label', `Link de la página de ${a.salon}`);
    acc.append(campo, boton('Activar', (b) => {
      const v = campo.value.trim();
      if (!/^https:\/\//.test(v)) { avisar('#aviso-altas', 'Pegá el link de la página del salón (empieza con https://).'); campo.focus(); return; }
      if (confirm(`¿Activar ${a.salon}? Le llega el correo de página lista con ese link.`)) cambiar(b, 'activa', v);
    }));
  }
  if (a.estado !== 'cancelada') {
    const aviso = a.estado === 'activa'
      ? `¿Dar de baja a ${a.salon}? Deja de figurar como activo. Al cliente no le llega ningún correo y a Zima Black, un aviso. La suscripción de Mercado Pago y su página no se tocan: eso se hace aparte.`
      : `¿Cancelar el alta de ${a.salon}? Se frena el recordatorio de pago. Al cliente no le llega ningún correo y a Zima Black, un aviso.`;
    acc.append(boton(a.estado === 'activa' ? 'Dar de baja' : 'Cancelar alta', (b) => { if (confirm(aviso)) cambiar(b, 'cancelada'); }));
  }
  if (acc.childNodes.length) t.append(acc);
  return t;
}

let verAltas = 'vigentes'; // las canceladas quedan aparte, detrás del botón «Canceladas»
async function cargarAltas() {
  const caja = $('#altas');
  caja.replaceChildren(el('p', { className: 'cargando', textContent: 'Cargando clientes' }));
  try {
    const todas = await llamar('turnos_admin_altas');
    const canceladas = todas.filter((a) => a.estado === 'cancelada');
    const filas = verAltas === 'canceladas' ? canceladas : todas.filter((a) => a.estado !== 'cancelada');
    const bc = document.querySelector('[data-altas="canceladas"]');
    if (bc) bc.textContent = canceladas.length ? `Canceladas (${canceladas.length})` : 'Canceladas';
    caja.replaceChildren();
    if (!filas.length) { caja.append(el('p', { className: 'vacio', textContent: verAltas === 'canceladas' ? 'No hay clientes cancelados.' : (todas.length ? 'No hay clientes en curso.' : 'Todavía no hay altas.') })); return; }
    filas.forEach((a) => caja.append(tarjetaAlta(a)));
  } catch (e) {
    caja.replaceChildren();
    if (e.codigo !== 'sin_sesion') avisar('#aviso-altas', 'No pude cargar los clientes. ¿Corriste supabase/clientes.sql?');
  }
}

async function cargarBloqueos() {
  const caja = $('#bloqueos');
  try {
    const bs = await llamar('reunion_admin_bloqueos');
    caja.replaceChildren();
    for (const b of bs) {
      const quitar = el('button', { type: 'button', className: 'btn btn--chico', textContent: 'Quitar' });
      quitar.addEventListener('click', async () => { quitar.disabled = true; try { await llamar('reunion_admin_desbloquear', { p_id: b.id }); await cargarBloqueos(); } catch { quitar.disabled = false; } });
      const texto = fmtDia.format(new Date(+new Date(b.desde) + 12 * 3600e3));
      caja.append(el('div', { className: 'bloqueo' }, el('span', { textContent: b.motivo ? `${texto} · ${b.motivo}` : texto }), quitar));
    }
  } catch { /* el aviso ya lo muestra la lista */ }
}

async function bloquear(ev) {
  ev.preventDefault();
  const dia = $('#bloq-dia').value;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dia)) { avisar('#aviso-panel', 'Elegí un día para bloquear.'); return; }
  try { await llamar('reunion_admin_bloquear_dia', { p_dia: dia, p_motivo: $('#bloq-motivo').value.trim() || null }); $('#bloq-dia').value = ''; $('#bloq-motivo').value = ''; await cargarBloqueos(); }
  catch (e) { if (e.codigo !== 'sin_sesion') avisar('#aviso-panel', 'No se pudo bloquear el día.'); }
}

if (!configurado) {
  avisar('#aviso-acceso', 'Falta completar config.js con los datos de Supabase.');
  $('#entrar').disabled = true;
} else {
  $('#form-acceso').addEventListener('submit', entrar);
  $('#salir').addEventListener('click', salir);
  $('#form-bloqueo').addEventListener('submit', bloquear);
  $('#bloq-dia').min = hoyLocal();
  for (const b of document.querySelectorAll('[data-altas]')) {
    b.addEventListener('click', () => { verAltas = b.dataset.altas; document.querySelectorAll('[data-altas]').forEach((x) => x.setAttribute('aria-pressed', String(x === b))); cargarAltas(); });
  }
  for (const b of document.querySelectorAll('[data-ver]')) {
    b.addEventListener('click', () => { ver = b.dataset.ver; document.querySelectorAll('[data-ver]').forEach((x) => x.setAttribute('aria-pressed', String(x === b))); cargarReservas(); });
  }
  $('#ir-olvido').addEventListener('click', () => { $('#correo-olvido').value = $('#correo').value; avisar('#aviso-olvido', ''); mostrar('#olvido'); $('#correo-olvido').focus(); });
  $('#volver-acceso').addEventListener('click', () => mostrarAcceso(''));
  $('#form-olvido').addEventListener('submit', pedirRecuperacion);
  $('#form-nueva').addEventListener('submit', guardarNueva);
  if (demo) { $('#correo').value = 'demo@ejemplo.com'; }
  if (!leerVueltaDeCorreo() && sesion.leer()) llamar('reunion_es_admin').then((ok) => (ok ? mostrarPanel() : mostrarAcceso('Esta cuenta no tiene acceso al panel.'))).catch(() => {});
}
