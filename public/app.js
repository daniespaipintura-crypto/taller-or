'use strict';
let VERSION = '', nueva = false;
const EST = { pendiente: 'Pendiente', en_curso: 'En curso', parada: 'Parada', terminada: 'Terminada', entregada: 'Entregada' };
const ESTOP = { pendiente: 'Pendiente', en_curso: 'En curso', parada: 'Parado', terminada: 'Validado' };
const $ = s => document.querySelector(s);
/** Crea elementos. El texto siempre entra como texto, nunca como HTML. */
function h(t, p, ...hijos) {
  const [tag, ...c] = t.split('.'), e = document.createElement(tag || 'div'); if (c.length) e.className = c.join(' ');
  for (const k in p || {}) { const v = p[k]; if (v == null || v === false) continue; if (k.startsWith('on')) e.addEventListener(k.slice(2), v); else if (k === 'value' || k === 'checked') e[k] = v; else e.setAttribute(k, v === true ? '' : v); }
  e.append(...hijos.flat(3).filter(x => x != null && x !== false && x !== '')); return e;
}
let yo = null, vista = null, firma = '', pedido = 0;
const filtro = { op: '', q: '', entregadas: false };
let fin; const aviso = t => { $('#aviso').textContent = t; clearTimeout(fin); fin = setTimeout(() => $('#aviso').textContent = '', 4000); };
async function api(m, r, c) {
  let x; const blob = c instanceof Blob;
  try { x = await fetch('/api' + r, { method: m, headers: m === 'GET' ? {} : { 'X-Taller': '1', 'Content-Type': blob ? 'image/jpeg' : 'application/json' }, body: c === undefined ? undefined : blob ? c : JSON.stringify(c) }); } catch { throw Error('Sin conexión. Comprueba internet e inténtalo de nuevo.'); }
  const v = x.headers.get('X-Version'); if (v && VERSION && v !== VERSION) { nueva = true; recarga(); }
  const d = await x.json().catch(() => ({}));
  if (!x.ok) { if (x.status === 401 && yo && r !== '/yo/clave') { yo = null; document.querySelector('dialog')?.close(); entrada(false); } throw Error(d.error || 'Algo ha fallado.'); }
  return d;
}
/** Hay una versión nueva en el servidor: se recarga la app en cuanto no haya nada a medias. */
function recarga() { if (nueva && !document.querySelector('dialog') && !document.activeElement?.matches('input,textarea,select')) location.reload(); }
document.addEventListener('close', recarga, true); document.addEventListener('focusout', () => setTimeout(recarga, 500));
const hace = async (b, f, ok) => { if (b) b.disabled = true; try { await f(); if (ok) aviso(ok); await carga(true); } catch (e) { aviso(e.message); } finally { if (b) b.disabled = false; } };

const hm = ms => { const m = Math.floor(ms / 60000); return `${Math.floor(m / 60)} h ${String(m % 60).padStart(2, '0')} min`; };
const hms = ms => { const s = Math.max(0, Math.floor(ms / 1000)); return [s / 3600, s / 60 % 60, s % 60].map(n => String(Math.floor(n)).padStart(2, '0')).join(':'); };
const cuando = t => new Date(t).toLocaleString('es-ES', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
const dia = s => new Date(s + 'T12:00').toLocaleDateString('es-ES', { weekday: 'short', day: 'numeric', month: 'short' });
const local = t => { const d = new Date(t); return new Date(t - d.getTimezoneOffset() * 60000).toISOString().slice(0, 19); };
/** Contador que sigue corriendo entre consulta y consulta. */
const cuenta = (ms, n, f = hm) => { const e = h('span.cuenta', null, f(ms)); if (n) { e._c = { ms, n, f, t: performance.now() }; } return e; };
setInterval(() => document.querySelectorAll('.cuenta').forEach(e => { if (e._c) e.textContent = e._c.f(e._c.ms + e._c.n * (performance.now() - e._c.t)); }), 1000);
const mat = (m, g) => h('span.mat' + (g ? '.gr' : ''), null, m.replace(/^(\d{4})([A-Z]{3})$/, '$1 $2'));

function dialogo(titulo, campos, boton, f) {
  const err = h('p.error', { role: 'alert' }), d = h('dialog', { 'aria-label': titulo });
  const b = boton && h('button.pri.crece', null, boton);
  d.append(h('form', { onsubmit: async e => { e.preventDefault(); b.disabled = true; err.textContent = ''; try { await f(e.target); d.close(); await carga(true); } catch (x) { err.textContent = x.message; b.disabled = false; } } },
    h('h2', null, titulo), campos, err, h('div.fila', null, h('button', { type: 'button', onclick: () => d.close() }, boton ? 'Cancelar' : 'Cerrar'), b)));
  d.addEventListener('close', () => d.remove()); document.body.append(d); d.showModal(); return d;
}
const campo = (t, p, tag = 'input') => h('label', null, t, typeof tag === 'function' ? tag() : h(tag, p));
const confirma = (t, txt, boton, f) => dialogo(t, h('p', null, txt), boton, f);

// --- Dibujo del vehículo en planta (la parte delantera, arriba) ---
const rueda = y => `M24 ${y}L48 ${y}Q54 ${y} 54 ${y + 6}L54 ${y + 48}Q54 ${y + 54} 48 ${y + 54}L24 ${y + 54}Q16 ${y + 54} 16 ${y + 46}L16 ${y + 8}Q16 ${y} 24 ${y}Z`;
// Las llantas van primero: la aleta se dibuja encima.
const LADO = [['llanta_del', 'Llanta delantera', rueda(94), 33, 121], ['llanta_tras', 'Llanta trasera', rueda(400), 33, 427], ['faro', 'Faro', 'M51 67L56 46L74 42L80 63Z', 66, 55], ['piloto', 'Piloto', 'M51 481L81 477L75 499L57 497Z', 66, 488],
  ['aleta_del', 'Aleta delantera', 'M80 68L88 164L42 168L42 150Q64 122 42 94L50 72Z', 70, 106], ['puerta_del', 'Puerta delantera', 'M90 172L100 214L100 276L42 276L42 176Z', 71, 228], ['puerta_tras', 'Puerta trasera', 'M100 282L100 346L90 390L58 390L42 366L42 282Z', 71, 326],
  ['aleta_tras', 'Aleta trasera', 'M88 397L84 472L50 476L42 456Q64 428 44 397Z', 71, 430], ['talonera', 'Talonera', 'M12 186L36 182L36 364L12 360Z', 24, 272], ['retrovisor', 'Retrovisor', 'M36 152L36 174L14 172Q4 162 14 152Z', 22, 162]];
const O = /^(retrovisor|faro|piloto)$/;
const PIEZAS = [['paragolpes_del', 'Paragolpes delantero', 'M78 40Q150 2 222 40L216 62Q150 30 84 62Z', 150, 34], ['capo', 'Capó', 'M88 68Q150 38 212 68L206 158Q150 140 94 158Z', 150, 102], ['techo', 'Techo', 'M106 218Q150 206 194 218L194 342Q150 350 106 342Z', 150, 279],
  ['maletero', 'Maletero o portón', 'M94 398Q150 410 206 398L210 470Q150 492 90 470Z', 150, 441], ['paragolpes_tras', 'Paragolpes trasero', 'M84 477Q150 501 216 477L222 499Q150 537 78 499Z', 150, 504],
  ...LADO.flatMap(([i, n, d, x, y]) => [[i + '_izq', n + ' izquierd' + (O.test(i) ? 'o' : 'a'), d, x, y], [i + '_der', n + ' derech' + (O.test(i) ? 'o' : 'a'), d, 300 - x, y, true]])];
const nombres = ids => PIEZAS.filter(p => ids.includes(p[0])).map(p => p[1]).join(', ');
function s(t, p, ...c) { const e = document.createElementNS('http://www.w3.org/2000/svg', t); for (const k in p) if (p[k] != null) e.setAttribute(k, p[k]); e.append(...c.flat().filter(Boolean)); return e; }
/** Si recibe «alCambiar», las piezas se pueden marcar y desmarcar. */
function plano(ids, clase, alCambiar) {
  const raiz = s('svg', { viewBox: '0 0 300 540', class: 'plano ' + clase, role: alCambiar ? 'group' : 'img', 'aria-label': alCambiar ? 'Marca las piezas' : 'Piezas marcadas: ' + (nombres(ids) || 'ninguna') });
  const esp = der => der ? 'translate(300)scale(-1,1)' : null;
  for (const d of ['M94 164Q150 146 206 164L194 212Q150 200 106 212Z', 'M106 348Q150 356 194 348L206 392Q150 404 94 392Z']) raiz.append(s('path', { d, class: 'luna' }));
  for (const [id, n, d, x, y, der] of PIEZAS) {
    const r = /^(talonera|retrovisor|faro|piloto|llanta)/.test(id) ? 9 : /^paragolpes/.test(id) ? 12 : 18, si = ids.includes(id), g = s('g', { class: 'pieza ' + id.split('_')[0] + (si ? ' x' : '') }, s('path', { d, transform: esp(der), class: 'chapa' }), s('path', { d: `M${x - r} ${y - r}L${x + r} ${y + r}M${x + r} ${y - r}L${x - r} ${y + r}`, class: 'equis' }));
    if (alCambiar) { const pulsa = () => { const a = g.classList.toggle('x'); g.setAttribute('aria-checked', a); alCambiar(id, a); };
      for (const [k, v] of Object.entries({ role: 'checkbox', tabindex: 0, 'aria-checked': si, 'aria-label': n })) g.setAttribute(k, v);
      g.addEventListener('click', pulsa); g.addEventListener('keydown', e => { if (e.key === ' ' || e.key === 'Enter') { e.preventDefault(); pulsa(); } }); }
    raiz.append(g);
  }
  if (clase !== 'mini') raiz.append(s('text', { x: 150, y: 12 }, 'Delante'), s('text', { x: 150, y: 538 }, 'Detrás'), s('text', { x: 24, y: 60 }, 'Izq.'), s('text', { x: 276, y: 60 }, 'Der.'));
  return raiz;
}

// --- Entrada ---
function entrada(instalar) {
  vista = null; firma = ''; const err = h('p.error', { role: 'alert' });
  const env = async e => { e.preventDefault(); const f = e.target, b = f.querySelector('button'); b.disabled = true; err.textContent = '';
    try { const v = Object.fromEntries(new FormData(f)); if (instalar && v.clave !== v.clave2) throw Error('Las contraseñas no coinciden.'); await api('POST', instalar ? '/instalar' : '/entrar', v); await arranca(); } catch (x) { err.textContent = x.message; b.disabled = false; } };
  $('#app').replaceChildren(h('div.entrar', null, h('form', { onsubmit: env }, h('h1', null, instalar ? 'Crea el perfil maestro' : 'Taller'),
    instalar && [h('p', null, 'Solo se hace una vez. Este perfil lo ve y lo gestiona todo.'), campo('Código inicial', { name: 'codigo', required: true, autocomplete: 'off' }), campo('Tu nombre', { name: 'nombre', required: true })],
    campo('Usuario', { name: 'usuario', required: true, autocomplete: 'username', autocapitalize: 'none', spellcheck: 'false' }),
    campo(instalar ? 'Contraseña (mínimo 10 caracteres)' : 'Contraseña', { name: 'clave', type: 'password', required: true, autocomplete: instalar ? 'new-password' : 'current-password' }),
    instalar && campo('Repite la contraseña', { name: 'clave2', type: 'password', required: true, autocomplete: 'new-password' }), err, h('button.pri', null, instalar ? 'Crear y entrar' : 'Entrar'))));
}
async function arranca() { const r = await api('GET', '/yo'); VERSION = r.version || ''; yo = r.yo; firma = ''; if (!yo) return entrada(r.instalar); if (yo.rol !== 'maestro' && location.hash === '#equipo') location.hash = ''; await carga(true); }

// --- Carga y refresco ---
const ruta = () => { const m = /^#or-(\d+)$/.exec(location.hash); return m ? { v: 'or', id: m[1] } : { v: location.hash === '#equipo' && yo?.rol === 'maestro' ? 'equipo' : 'lista' }; };
const inicioDia = () => { const d = new Date(); d.setHours(0, 0, 0, 0); return d; };
async function carga(obliga) {
  if (!yo) return; const r = ruta(), n = ++pedido; let d;
  try {
    if (r.v === 'or') d = await api('GET', '/ordenes/' + r.id);
    else if (r.v === 'equipo') { const l = inicioDia(), hoy = +l; l.setDate(l.getDate() - (l.getDay() + 6) % 7); d = await api('GET', `/operarios?hoy=${hoy}&semana=${+l}`); }
    else d = await api('GET', '/ordenes' + (filtro.entregadas && yo.rol === 'maestro' ? '?entregadas=1' : ''));
  } catch (e) { if (n !== pedido || !yo) return; if (r.v === 'or' && /no existe/.test(e.message)) { location.hash = ''; aviso(e.message); } else if (obliga) { aviso(e.message); if (!vista) $('#app').replaceChildren(h('p.vacio', null, e.message), h('p.vacio', null, h('button.pri', { onclick: () => carga(true) }, 'Reintentar'))); } return; }
  if (n !== pedido) return;
  const f = r.v + JSON.stringify(d, (k, v) => ['ahora', 'tiempo', 'hoy', 'semana'].includes(k) ? undefined : v);
  if (f === firma && !obliga) return; if (!obliga && document.querySelector('dialog')) return;
  firma = f; const foco = document.activeElement?.id, y = scrollY, igual = vista === r.v + r.id; vista = r.v + r.id;
  pinta(r, d); if (foco) { const e = document.getElementById(foco); e?.focus(); if (foco === 'q' && e) e.setSelectionRange(99, 99); } scrollTo(0, igual ? y : 0);
}
setInterval(() => { if (!document.hidden) carga(); }, 15000);
document.addEventListener('visibilitychange', () => { if (!document.hidden) carga(); });
addEventListener('hashchange', () => carga(true));

function pinta(r, d) {
  const nav = (t, hash) => h('button', { 'aria-current': (r.v === 'equipo') === (hash === '#equipo') ? 'page' : null, onclick: () => { if (location.hash === hash || (!location.hash && hash === '#')) carga(true); else location.hash = hash; } }, t);
  const m = yo.rol === 'maestro';
  $('#app').replaceChildren(h('header', null, h('b', null, yo.nombre), m && [nav('Órdenes', '#'), nav('Operarios', '#equipo'), h('button', { onclick: ajustes }, 'Ajustes')], h('button', { onclick: salir }, 'Salir')),
    h('main', null, h('small.version', null, 'Versión ' + VERSION), r.v === 'or' ? detalle(d, m) : r.v === 'equipo' ? equipo(d) : m ? listaMaestro(d) : listaOperario(d)));
}
async function salir() { try { await api('POST', '/salir'); yo = null; location.hash = ''; entrada(false); } catch (e) { aviso(e.message); } }
function ajustes() {
  dialogo('Ajustes', [h('p', null, h('a', { href: '/api/copia', download: '' }, 'Descargar copia de los datos')), h('small', null, 'Incluye órdenes, tiempos, notas y materiales. Las fotos no van en la copia.'), h('button', { type: 'button', onclick: e => { e.target.closest('dialog').close(); editaProcesos(); } }, 'Cambiar la lista de apartados'), h('h3', null, 'Cambiar contraseña'),
    campo('Contraseña actual', { name: 'actual', type: 'password', required: true, autocomplete: 'current-password' }), campo('Contraseña nueva (mínimo 10 caracteres)', { name: 'nueva', type: 'password', required: true, autocomplete: 'new-password' })],
    'Cambiar contraseña', async f => { await api('PUT', '/yo/clave', Object.fromEntries(new FormData(f))); aviso('Contraseña cambiada'); });
}

async function editaProcesos() {
  let l; try { l = await api('GET', '/procesos'); } catch (e) { return aviso(e.message); }
  dialogo('Lista de apartados', [campo('Uno por línea, en el orden de trabajo', { name: 'l', rows: 8, required: true, value: l.join('\n') }, 'textarea'), h('small', null, 'Vale para las OR nuevas. Las que ya existen no cambian.')], 'Guardar lista', async f => { await api('PUT', '/procesos', { lista: f.l.value.split('\n') }); aviso('Lista guardada'); });
}

// --- Listas ---
/** Barra con un tramo por apartado; el operario solo ve los suyos. */
const avance = (o, m) => { const l = m ? o.operaciones : o.operaciones.filter(p => p.mia), n = l.filter(p => p.estado === 'terminada').length;
  return h('span.avance', null, h('span.tramos', { 'aria-hidden': 'true' }, l.map(p => h('i.' + p.estado))), h('small', null, m ? `${n} de ${l.length} validados` : l.map(p => p.proceso).join(', '))); };
const tarjeta = (o, m) => h('button.or.' + o.estado, { onclick: () => location.hash = '#or-' + o.id },
  h('div.fila', null, mat(o.matricula), o.urgente ? h('span.urg', null, 'Urgente') : h('small', null, 'OR ' + o.numero)),
  h('div.resumen', null, plano(o.piezas, 'mini'), h('div', null, h('b', null, o.vehiculo), h('span.trab', null, nombres(o.piezas)))),
  avance(o, m),
  h('small', null, [o.urgente && 'OR ' + o.numero, o.entrega && 'Entrega ' + dia(o.entrega), m && o.operaciones.some(p => !p.usuario_id && p.estado !== 'terminada') && 'Hay apartados sin asignar'].filter(Boolean).join(' · ')),
  o.desde && o.desde < +inicioDia() && h('small.olvido', null, 'Tiempo en marcha desde ' + cuando(o.desde) + '. ¿Se olvidó parar?'),
  m && o.abiertos > 0 && h('small', null, h('b', null, o.operaciones.filter(p => p.trabajando).map(p => `${p.operario}: ${p.proceso}`).join(', '))));
const columnas = (l, est, c, m) => h('div.tablero.' + c, null, est.map(e => [e, l.filter(o => o.estado === e)]).filter(([, x]) => c === 'm' || x.length).map(([e, x]) => h('section.col', null, h('h2', null, EST[e], h('span.sua', null, String(x.length))), x.map(o => tarjeta(o, m)))));
function listaMaestro(l) {
  const zona = h('div'), norm = s => s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f\s-]/g, '');
  const ops = [...new Map(l.flatMap(o => o.operaciones).filter(p => p.usuario_id).map(p => [String(p.usuario_id), p.operario])).entries()].sort((a, b) => a[1].localeCompare(b[1]));
  if (!ops.some(([i]) => i === filtro.op) && filtro.op !== 'nadie') filtro.op = '';
  const ver = () => { const x = l.filter(o => (!filtro.op || o.operaciones.some(p => filtro.op === 'nadie' ? !p.usuario_id : String(p.usuario_id) === filtro.op)) && norm([o.numero, o.matricula, o.vehiculo, o.color, o.bastidor, nombres(o.piezas), ...o.operaciones.map(p => p.proceso + ' ' + p.detalle)].join('|')).includes(norm(filtro.q)));
    zona.replaceChildren(x.length ? columnas(x, filtro.entregadas ? ['entregada'] : ['pendiente', 'en_curso', 'parada', 'terminada'], filtro.entregadas ? 'e' : 'm', true) : h('p.vacio', null, l.length ? 'Ninguna OR coincide con la búsqueda.' : filtro.entregadas ? 'Todavía no hay órdenes entregadas.' : 'No hay órdenes abiertas. Crea la primera con «Nueva OR».')); };
  ver();
  return [h('div.fila', null, h('h1.crece', null, 'Órdenes de reparación'), h('button.pri', { onclick: () => editaOrden() }, 'Nueva OR')),
    h('div.fila.filtros', null, h('input', { id: 'q', type: 'search', placeholder: 'Matrícula, OR, vehículo…', 'aria-label': 'Buscar', value: filtro.q, oninput: e => { filtro.q = e.target.value; ver(); } }),
      h('select', { id: 'op', 'aria-label': 'Operario', onchange: e => { filtro.op = e.target.value; ver(); } }, h('option', { value: '' }, 'Todos los operarios'), h('option', { value: 'nadie', selected: filtro.op === 'nadie' }, 'Sin asignar'), ops.map(([i, n]) => h('option', { value: i, selected: filtro.op === i }, n))),
      h('button', { onclick: () => { filtro.entregadas = !filtro.entregadas; carga(true); } }, filtro.entregadas ? 'Ver abiertas' : 'Ver entregadas')), zona];
}
/** Botón que abre la cámara o la galería y sube las fotos a la dirección indicada. */
/** Pantalla de cámara propia de la app: muestra la cámara trasera en directo y no permite elegir de la galería.
 *  Se pueden hacer varias fotos seguidas; al terminar se recarga la OR. */
async function camara(r, alSubir) {
  let st;
  try { st = await navigator.mediaDevices.getUserMedia({ audio: false, video: { facingMode: { ideal: 'environment' }, width: { ideal: 1920 }, height: { ideal: 1440 } } }); }
  catch (e) { return aviso(e.name === 'NotAllowedError' ? 'La app no tiene permiso para usar la cámara. Toca el candado junto a la dirección (o Ajustes del móvil > Apps > Chrome > Permisos) y permite la cámara.' : 'No se ha podido abrir la cámara.'); }
  const v = h('video', { autoplay: true, playsinline: true, muted: true }), foto = h('img', { alt: 'Foto hecha', hidden: true }), err = h('p.error', { role: 'alert' });
  v.srcObject = st; let blob = null;
  let subidas = 0; const salir = h('button', { type: 'button', onclick: () => cerrar() }, 'Cancelar');
  const cerrar = () => { st.getTracks().forEach(x => x.stop()); if (foto.src) URL.revokeObjectURL(foto.src); d.close(); if (subidas) alSubir(); };
  const disparo = h('button.disparo', { type: 'button', 'aria-label': 'Hacer foto', onclick: () => {
    if (!v.videoWidth) return; const k = Math.min(1, 1600 / Math.max(v.videoWidth, v.videoHeight)), c = h('canvas', { width: Math.round(v.videoWidth * k), height: Math.round(v.videoHeight * k) });
    c.getContext('2d').drawImage(v, 0, 0, c.width, c.height);
    c.toBlob(b => { if (!b) return; blob = b; foto.src = URL.createObjectURL(b); foto.hidden = false; v.hidden = true; modo(true); }, 'image/jpeg', .85); } });
  const repetir = h('button', { type: 'button', onclick: () => { URL.revokeObjectURL(foto.src); foto.hidden = true; v.hidden = false; blob = null; modo(false); } }, 'Repetir');
  const usar = h('button.pri', { type: 'button', onclick: async () => { usar.disabled = true; usar.textContent = 'Subiendo…'; err.textContent = '';
    try { await api('POST', r, blob); subidas++; aviso(subidas > 1 ? `${subidas} fotos añadidas` : 'Foto añadida'); salir.textContent = 'Terminar'; repetir.click(); } catch (x) { err.textContent = x.message; } usar.disabled = false; usar.textContent = 'Usar foto'; } }, 'Usar foto');
  const hueco = h('span.hueco'), modo = hecha => { disparo.hidden = hueco.hidden = hecha; repetir.hidden = usar.hidden = !hecha; };
  const d = h('dialog.camara', { 'aria-label': 'Cámara' }, h('div.visor', null, v, foto), err,
    h('div.mandos', null, salir, disparo, hueco, repetir, usar));
  d.addEventListener('cancel', e => { e.preventDefault(); cerrar(); }); d.addEventListener('close', () => d.remove());
  modo(false); document.body.append(d); d.showModal();
}

/** Con «camara», abre la cámara de la app; si el navegador no la permite, la del móvil, y solo acepta fotos recién hechas. */
function botonFoto(r, t, conCamara, alPulsar) {
  const b = h('button', { type: 'button', onclick: () => alPulsar ? alPulsar() : conCamara && navigator.mediaDevices?.getUserMedia ? camara(r, () => carga(true)) : i.click() }, t), i = h('input', { type: 'file', accept: 'image/*', multiple: !conCamara, capture: conCamara && 'environment', hidden: true, onchange: async () => {
    const fs = [...i.files]; let mal = 0, msg = ''; if (!fs.length) return;
    if (conCamara && fs.some(f => Date.now() - f.lastModified > 10 * 60000)) { i.value = ''; return aviso('Haz la foto con la cámara en este momento; no se pueden subir fotos de la galería.'); } b.disabled = true; b.textContent = 'Subiendo…';
    for (const f of fs) try { await api('POST', r, await reduce(f)); } catch (x) { mal++; msg = x.message; }
    if (!yo) return; aviso(mal ? `No se han subido ${mal} de ${fs.length}. ${msg}` : fs.length > 1 ? 'Fotos añadidas' : 'Foto añadida'); b.disabled = false; b.textContent = t; i.value = ''; carga(true); } });
  return [i, b];
}
const galeria = (l, puede) => h('div.fotos', null, l.map(f => h('button', { 'aria-label': `Foto de ${f.autor}, ${cuando(f.creado)}`, onclick: () => { const d = dialogo(`${f.autor}, ${cuando(f.creado)}`, [h('img', { src: '/api/fotos/' + f.id, alt: 'Foto de la OR' }),
  puede(f) && h('button.mal', { type: 'button', onclick: () => { d.close(); confirma('Borrar foto', 'No se puede deshacer.', 'Borrar', () => api('DELETE', '/fotos/' + f.id)); } }, 'Borrar foto')]); } }, h('img', { src: '/api/fotos/' + f.id, alt: '', loading: 'lazy' }))));
/** Botón del maestro: elegir entre hacer las fotos con la cámara o subirlas de la galería. */
function fotosValoracion(o) {
  const r = `/ordenes/${o.id}/valoracion`, [entrada, boton] = botonFoto(r, 'Añadir fotos', false, () => {
    const d = dialogo('Fotos de la valoración', [h('p', null, '¿Cómo quieres añadirlas?'), h('div.dos', null,
      h('button.pri', { type: 'button', onclick: () => { d.close(); navigator.mediaDevices?.getUserMedia ? camara(r, () => carga(true)) : aviso('Este navegador no permite usar la cámara desde la app.'); } }, 'Cámara'),
      h('button', { type: 'button', onclick: () => { d.close(); entrada.click(); } }, 'Galería'))]);
  });
  return [entrada, boton];
}
const FALTA = 'Haz al menos una foto del trabajo para poder validar.';
const manda = (r, ok) => e => hace(e.target, () => api('POST', r), ok);
const valida = (o, p) => () => confirma(`Validar ${p.proceso}, OR ${o.numero}`, (p.tiempo || p.trabajando ? 'Das por hecho este apartado y se para su tiempo.' : 'Este apartado no tiene ningún tiempo registrado. ¿Lo das por hecho igualmente?') + (yo.rol === 'maestro' ? '' : ' Después solo el maestro puede reabrirlo.'), 'Validar', async () => { await api('POST', `/apartados/${p.id}/validar`); aviso(p.proceso + ' validado'); });
const bloque = (o, p) => h('section.ahora', null, h('div.fila', null, mat(o.matricula, true), h('span', null, 'OR ' + o.numero)), h('div.resumen', null, plano(o.piezas, 'mini'), h('div', null, h('b', null, o.vehiculo), h('span', null, nombres(o.piezas)))),
  h('div', null, h('h2', null, p.proceso), p.detalle && h('p.obra', null, p.detalle)), h('div', null, h('div.reloj', null, cuenta(p.tiempo, 1, hms)), 'Tu tiempo en este apartado'),
  h('div.fila', null, h('button', { onclick: manda(`/apartados/${p.id}/parar`, 'Tiempo parado') }, 'Parar'), botonFoto(`/apartados/${p.id}/fotos`, 'Hacer foto', true), h('button', { disabled: !p.fotos.length, onclick: valida(o, p) }, 'Validar')), h('p', null, p.fotos.length ? `Fotos de este apartado: ${p.fotos.length}` : FALTA), h('button.txt', { onclick: () => location.hash = '#or-' + o.id }, 'Ver la OR completa'));
function listaOperario(l) {
  const a = l.find(o => o.abiertos), r = l.filter(o => o !== a);
  return [h('h1', null, a ? 'Trabajando ahora' : 'Tus órdenes'), a && bloque(a, a.operaciones.find(p => p.mia && p.trabajando)), r.length ? columnas(r, ['en_curso', 'parada', 'pendiente', 'terminada'], 'o') : !a && h('p.vacio', null, 'No tienes ninguna OR asignada.')];
}

// --- Detalle ---
function detalle(o, m) {
  const mio = x => m || x.usuario_id === yo.id;
  const quita = (t, x, q) => mio(x) && h('button.txt', { 'aria-label': 'Borrar ' + q, onclick: () => confirma('Borrar ' + q, 'No se puede deshacer.', 'Borrar', () => api('DELETE', `/${t}/${x.id}`)) }, 'Borrar');
  const sec = (t, b, c) => h('section.sec', null, h('div.fila', null, h('h2', null, t), b), c), lista = (l, f, v) => l.length ? h('ul.lista', null, l.map(f)) : h('p.sua', null, v);
  const dato = (k, v) => v && h('div', null, h('dt', null, k), h('dd', null, v));
  const acciones = m && [
    o.estado === 'terminada' && h('button.pri', { onclick: manda(`/ordenes/${o.id}/entregar`, 'OR entregada') }, 'Marcar entregada'),
    o.estado === 'entregada' ? h('button', { onclick: manda(`/ordenes/${o.id}/reabrir`, 'OR reabierta') }, 'Reabrir') : h('button', { onclick: () => editaOrden(o) }, 'Editar y asignar'),
    h('button.txt.mal', { onclick: () => confirma('Borrar la OR ' + o.numero, 'Se borran también sus apartados, tiempos, notas, materiales y fotos. No se puede deshacer.', 'Borrar la OR', async () => { await api('DELETE', '/ordenes/' + o.id); location.hash = ''; }) }, 'Borrar')];
  const apartado = p => { const puede = p.mia || m, abierto = p.estado !== 'terminada' && o.estado !== 'entregada';
    return h('article.op.' + p.estado + (puede ? '' : '.otro'), null, h('div.fila', null, h('h3.crece', null, p.proceso), h('b', null, ESTOP[p.estado])), p.detalle && h('p.obra', null, p.detalle),
      h('small', null, [p.mia ? 'Asignado a ti' : p.operario || 'Sin asignar', p.validada_en && `validado por ${p.validador || 'el maestro'}, ${cuando(p.validada_en)}`].filter(Boolean).join(' · ')),
      puede && h('div.tiempo', null, h('span', null, p.trabajando ? 'Tiempo en marcha' : 'Tiempo fichado'), h('b', null, cuenta(p.tiempo, p.trabajando ? 1 : 0, hms))),
      puede && p.fotos.length > 0 && galeria(p.fotos, f => abierto && mio(f)), puede && abierto && !p.fotos.length && h('small', null, FALTA),
      puede && h('div.fila', null, abierto && [p.mia && !p.trabajando && h('button.pri', { onclick: manda(`/apartados/${p.id}/empezar`, 'Tiempo en marcha') }, p.tiempo ? 'Seguir' : 'Empezar'), p.trabajando && h('button', { onclick: manda(`/apartados/${p.id}/parar`, 'Tiempo parado') }, 'Parar'), botonFoto(`/apartados/${p.id}/fotos`, 'Hacer foto', true), h('button', { disabled: !p.fotos.length, onclick: valida(o, p) }, 'Validar')],
        m && p.estado === 'terminada' && o.estado !== 'entregada' && h('button', { onclick: manda(`/apartados/${p.id}/reabrir`, 'Apartado reabierto') }, 'Reabrir'))); };
  return [h('div', null, h('button.txt', { onclick: () => location.hash = '' }, 'Volver a las órdenes')), h('section.ficha.' + o.estado, null,
    h('div.cab', null, h('div.fila', null, h('h1', null, 'OR ' + o.numero), h('b.est', null, EST[o.estado]), o.urgente ? h('span.urg', null, 'Urgente') : ''), h('div', null, mat(o.matricula, true)),
      h('dl.datos', null, dato('Vehículo', o.vehiculo), dato('Color', o.color), dato('Código de color', o.codigo_color), dato('Bastidor', o.bastidor))),
    plano(o.piezas, 'grande'),
    h('div.cab', null, h('div', null, h('h3', null, 'Reparar y pintar'), h('p.obra', null, nombres(o.piezas) || 'Sin piezas marcadas')), h('div', null, h('h3', null, m ? 'Avance' : 'Tus apartados'), avance(o, m)),
      h('dl.datos', null, dato('Entrega', o.entrega && dia(o.entrega)), dato(m ? 'Tiempo total' : 'Tu tiempo', cuenta(o.tiempo, o.abiertos, hms))), acciones && h('div.fila', null, acciones)),
    // Fotos de la valoración: forman parte del encabezamiento; todos las ven y solo el maestro las añade.
    h('section.sec.valoracion', null, h('div.fila', null, h('h2', null, 'Fotos de la valoración'), m && o.estado !== 'entregada' && fotosValoracion(o)),
      o.valoracion.length ? galeria(o.valoracion, () => m && o.estado !== 'entregada') : h('p', null, m ? 'Añade las fotos de los daños: desde la galería si ya las tienes, o con la cámara si tienes el vehículo delante.' : 'Todavía no hay fotos de la valoración.'))),
  sec('Apartados', null, h('div.ops', null, o.operaciones.map(apartado))), h('div.det', null, h('div', null,
    sec('Otras fotos', botonFoto(`/ordenes/${o.id}/fotos`, 'Añadir foto', true), o.fotos.length ? galeria(o.fotos, mio) : h('p.sua', null, 'Aquí van las fotos generales del vehículo, por ejemplo al llegar.'))),
  h('div', null,
    sec('Piezas y materiales', h('button', { onclick: () => dialogo('Añadir material', [campo('Descripción', { name: 'descripcion', required: true, maxlength: 200 }), h('div.dos', null, campo('Cantidad', { name: 'cantidad', required: true, inputmode: 'decimal', value: '1' }), campo('Referencia (opcional)', { name: 'referencia', maxlength: 60 }))], 'Añadir', f => api('POST', `/ordenes/${o.id}/materiales`, Object.fromEntries(new FormData(f)))) }, 'Añadir'),
      lista(o.materiales, x => h('li', null, h('div', null, h('b', null, x.cantidad.toLocaleString('es-ES') + ' × '), x.descripcion, h('br'), h('small', null, [x.referencia && 'Ref. ' + x.referencia, x.autor].filter(Boolean).join(' · '))), quita('materiales', x, 'material')), 'Nada apuntado.')),
    sec('Notas', h('button', { onclick: () => dialogo('Añadir nota', campo('Nota', { name: 'texto', required: true, maxlength: 2000 }, 'textarea'), 'Guardar nota', f => api('POST', `/ordenes/${o.id}/notas`, { texto: f.texto.value })) }, 'Añadir'),
      lista(o.notas, x => h('li', null, h('div', null, x.texto, h('br'), h('small', null, `${x.autor}, ${cuando(x.creado)}`)), quita('notas', x, 'nota')), 'Sin notas.')),
    sec(m ? 'Tiempos' : 'Tus tiempos', null, lista(o.fichajes, x => h('li', null, h('div', null, h('b', null, [m && x.autor, x.proceso].filter(Boolean).join(', ') + ' · '), x.fin ? hms(x.fin - x.inicio) : 'En marcha', h('br'), h('small', null, cuando(x.inicio) + (x.fin ? ' a ' + cuando(x.fin) : ''))), m && h('button.txt', { onclick: () => editaFichaje(x) }, 'Corregir')), 'Todavía no hay tiempo apuntado.'))))];
}
function editaFichaje(x) {
  const d = dialogo('Corregir tiempo de ' + x.autor, [campo('Inicio', { name: 'i', type: 'datetime-local', step: 1, required: true, value: local(x.inicio) }), campo('Fin', { name: 'f', type: 'datetime-local', step: 1, required: true, value: local(x.fin || Date.now()) }),
    h('button.mal', { type: 'button', onclick: () => { d.close(); confirma('Borrar este tiempo', 'No se puede deshacer.', 'Borrar', () => api('DELETE', '/fichajes/' + x.id)); } }, 'Borrar este tiempo')], 'Guardar', f => api('PUT', '/fichajes/' + x.id, { inicio: +new Date(f.i.value), fin: +new Date(f.f.value) }));
}
async function reduce(f) {
  let i; try { i = await createImageBitmap(f, { imageOrientation: 'from-image' }); } catch { throw Error('Ese archivo no es una foto que se pueda leer.'); }
  const k = Math.min(1, 1600 / Math.max(i.width, i.height)), c = h('canvas', { width: Math.round(i.width * k), height: Math.round(i.height * k) });
  c.getContext('2d').drawImage(i, 0, 0, c.width, c.height); i.close(); return new Promise((ok, no) => c.toBlob(b => b ? ok(b) : no(Error('No se ha podido preparar la foto.')), 'image/jpeg', .82));
}
async function editaOrden(o) {
  let ops, procs; try { [ops, procs] = await Promise.all([api('GET', '/operarios'), api('GET', '/procesos')]); } catch (e) { return aviso(e.message); }
  const v = o || {}, filas = h('div.ops1'), nuevos = h('div.fila');
  const pon = (p, donde) => { const tiene = p.estado === 'terminada' || p.tiempo > 0 || p.trabajando || p.fotos?.length > 0, n = p.proceso;
    const f = h('fieldset.apartado', null, h('div.fila', null, h('h3.crece', null, n), tiene ? h('small', null, ESTOP[p.estado]) : h('button.txt.mal', { type: 'button', 'aria-label': 'Quitar ' + n, onclick: () => f.remove() }, 'Quitar')),
      campo('Detalle', { maxlength: 1000, rows: 2, value: p.detalle || '', placeholder: 'Qué hay que hacer' }, 'textarea'),
      campo('Operario', {}, () => h('select', null, h('option', { value: '' }, 'Sin asignar'), ops.filter(u => u.activo || u.id === p.usuario_id).map(u => h('option', { value: u.id, selected: u.id === p.usuario_id }, u.nombre + (u.activo ? '' : ' (desactivado)'))))));
    f._p = p; donde ? donde.before(f) : filas.append(f); return f; };
  // Una OR nueva enseña todos los apartados; los que se quedan vacíos no se guardan.
  (o ? o.operaciones : procs.map(n => ({ proceso: n }))).forEach(p => pon(p));
  const orden = n => { const i = procs.indexOf(n); return i < 0 ? 99 : i; };
  nuevos.append(...procs.map(n => h('button', { type: 'button', onclick: () => pon({ proceso: n }, [...filas.children].find(f => orden(f._p.proceso) > orden(n))).querySelector('textarea').focus() }, '+ ' + n)));
  const piezas = new Set(v.piezas), elegidas = h('p.sua', { 'aria-live': 'polite' }), di = () => elegidas.textContent = nombres([...piezas]) || 'Toca cada pieza que haya que reparar y pintar.'; di();
  dialogo(o ? 'Editar OR ' + o.numero : 'Nueva OR', [h('div.dos', null, campo('Número de OR (el de 4DC)', { name: 'numero', required: true, maxlength: 30, value: v.numero || '' }), campo('Matrícula', { name: 'matricula', required: true, maxlength: 15, autocapitalize: 'characters', value: v.matricula || '' })),
    campo('Marca y modelo', { name: 'vehiculo', maxlength: 80, value: v.vehiculo || '' }), h('div.dos', null, campo('Color', { name: 'color', maxlength: 60, value: v.color || '' }), campo('Código de color', { name: 'codigo_color', maxlength: 30, value: v.codigo_color || '' })), campo('Bastidor (opcional)', { name: 'bastidor', maxlength: 30, value: v.bastidor || '' }),
    h('fieldset', null, h('legend', null, 'Piezas a reparar y pintar'), plano([...piezas], 'marcar', (id, a) => { piezas[a ? 'add' : 'delete'](id); di(); }), elegidas),
    h('div.sec', null, h('h3', null, 'Apartados'), filas, h('small', null, (o ? 'Toca un botón para añadir otro apartado.' : 'Los que dejes sin detalle y sin operario no se añaden a la OR. Toca un botón para repetir un apartado con otro operario.') + ' No escribas datos del propietario.'), nuevos),
    !o && h('small', null, 'Al crear la OR se abrirá para que añadas las fotos de la valoración.'),
    h('div.dos', null, campo('Entrega prevista', { name: 'entrega', type: 'date', value: v.entrega || '' }), h('label.chk', null, h('input', { type: 'checkbox', name: 'urgente', checked: !!v.urgente }), 'Urgente'))],
  o ? 'Guardar cambios' : 'Crear OR', async f => { const d = new FormData(f), c = { ...Object.fromEntries(d), urgente: d.has('urgente'), piezas: [...piezas], operaciones: [...filas.children].map(f => ({ id: f._p.id, proceso: f._p.proceso, detalle: f.querySelector('textarea').value, usuario_id: Number(f.querySelector('select').value) || null })).filter(p => o || p.detalle.trim() || p.usuario_id) };
    if (!c.operaciones.length) throw Error('Rellena al menos un apartado: escribe el detalle o elige un operario.'); await (o ? api('PUT', '/ordenes/' + o.id, c) : api('POST', '/ordenes', c).then(x => { location.hash = '#or-' + x.id; })); aviso(o ? 'Cambios guardados' : 'OR creada'); });
}

// --- Operarios ---
const contra = (t, r) => campo(t, { name: 'clave', required: r, minlength: 8, maxlength: 200, autocapitalize: 'none', spellcheck: 'false', autocomplete: 'off' });
function equipo(l) {
  const nuevo = () => dialogo('Nuevo operario', [campo('Nombre', { name: 'nombre', required: true, maxlength: 60 }), campo('Usuario para entrar', { name: 'usuario', required: true, autocapitalize: 'none', autocomplete: 'off', placeholder: 'por ejemplo, ana' }), contra('Contraseña (mínimo 8 caracteres)', true)], 'Crear operario', async f => { await api('POST', '/operarios', Object.fromEntries(new FormData(f))); aviso('Operario creado'); });
  const edita = u => dialogo('Editar ' + u.nombre, [campo('Nombre', { name: 'nombre', required: true, maxlength: 60, value: u.nombre }), contra('Contraseña nueva (déjala vacía para no cambiarla)', false)], 'Guardar', async f => { await api('PUT', '/operarios/' + u.id, Object.fromEntries(new FormData(f))); aviso('Cambios guardados'); });
  return [h('div.fila', null, h('h1.crece', null, 'Operarios'), h('button.pri', { onclick: nuevo }, 'Nuevo operario')), l.length ? h('div.gente', null, l.map(u => h('article' + (u.en ? '.en' : '') + (u.activo ? '' : '.off'), null, h('div', null, h('h2', null, u.nombre), h('small', null, 'Usuario: ' + u.usuario)),
    u.en ? h('div.fila', null, mat(u.en.matricula), h('b', null, `OR ${u.en.numero}, ${u.en.proceso || ''}`), cuenta(u.ahora - u.en.inicio, 1), u.en.inicio < +inicioDia() && h('small.olvido', null, 'En marcha desde ' + cuando(u.en.inicio) + '. ¿Se olvidó parar?')) : h('span', null, u.activo ? 'Sin trabajo en marcha' : 'Desactivado: no puede entrar'),
    h('dl.datos', null, [['Hoy', cuenta(u.hoy, u.en ? 1 : 0)], ['Esta semana', cuenta(u.semana, u.en ? 1 : 0)], ['Apartados por hacer', String(u.abiertas)]].map(([k, v]) => h('div', null, h('dt', null, k), h('dd', null, v)))),
    h('div.fila', null, h('button', { onclick: () => edita(u) }, 'Nombre y contraseña'), h('button', { onclick: e => u.activo ? confirma('Desactivar a ' + u.nombre, 'No podrá entrar y se parará su tiempo. Sus trabajos y tiempos se conservan.', 'Desactivar', () => api('PUT', '/operarios/' + u.id, { activo: false })) : hace(e.target, () => api('PUT', '/operarios/' + u.id, { activo: true }), 'Operario activado') }, u.activo ? 'Desactivar' : 'Activar'))))) : h('p.vacio', null, 'Crea un operario para poder asignarle órdenes.')];
}
arranca().catch(e => $('#app').replaceChildren(h('p.vacio', null, e.message), h('p.vacio', null, h('button.pri', { onclick: () => location.reload() }, 'Reintentar'))));
