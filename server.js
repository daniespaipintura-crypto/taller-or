'use strict';
// App del taller: servidor sin dependencias externas (Node 22.13 o superior).
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { promisify } = require('node:util');
const { DatabaseSync } = require('node:sqlite');
const scrypt = promisify(crypto.scrypt);

const DATOS = path.resolve(process.env.DIR_DATOS || path.join(__dirname, 'datos'));
const FOTOS = path.join(DATOS, 'fotos');
fs.mkdirSync(FOTOS, { recursive: true });
const PUERTO = Number(process.env.PORT || 3000);
const PRODUCCION = process.env.NODE_ENV === 'production';
const DIA = 86400000;

// --- Vuelta atrás: si después de una actualización el servidor se cae 3 veces seguidas al arrancar,
//     se recuperan los archivos de datos/anterior y se vuelve a arrancar con la versión que funcionaba ---
const ARRANQUES = path.join(DATOS, 'arranques.json'), ULTIMA = path.join(DATOS, 'ultima-actualizacion.json');
if (process.env.RECARGA === '1') try {
  const a = fs.existsSync(ARRANQUES) ? JSON.parse(fs.readFileSync(ARRANQUES, 'utf8')) : { n: 0, t: 0 };
  const n = Date.now() - a.t < 120000 ? a.n + 1 : 1;
  fs.writeFileSync(ARRANQUES, JSON.stringify({ n, t: Date.now() }));
  if (n >= 3 && fs.existsSync(ULTIMA)) {
    const u = JSON.parse(fs.readFileSync(ULTIMA, 'utf8'));
    for (const p of u.archivos) { const o = path.join(DATOS, 'anterior', p); if (fs.existsSync(o)) fs.copyFileSync(o, path.join(__dirname, p)); }
    fs.rmSync(ULTIMA); fs.rmSync(ARRANQUES);
    console.error(new Date().toISOString(), `La versión ${String(u.sha).slice(0, 7)} no arranca: se ha vuelto a la anterior.`);
    process.exit(1);
  }
} catch (e) { console.error('Control de arranque:', e.message); }

const db = new DatabaseSync(path.join(DATOS, 'taller.db'));
db.exec(`
PRAGMA journal_mode=WAL; PRAGMA foreign_keys=ON; PRAGMA busy_timeout=5000;
CREATE TABLE IF NOT EXISTS usuarios(id INTEGER PRIMARY KEY, usuario TEXT NOT NULL UNIQUE, nombre TEXT NOT NULL,
  rol TEXT NOT NULL CHECK(rol IN('maestro','operario')), sal TEXT NOT NULL, hash TEXT NOT NULL, activo INTEGER NOT NULL DEFAULT 1, creado INTEGER NOT NULL);
CREATE UNIQUE INDEX IF NOT EXISTS un_maestro ON usuarios(rol) WHERE rol='maestro';
CREATE TABLE IF NOT EXISTS sesiones(token TEXT PRIMARY KEY, usuario_id INTEGER NOT NULL REFERENCES usuarios(id) ON DELETE CASCADE, expira INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS intentos(usuario TEXT PRIMARY KEY, fallos INTEGER NOT NULL, hasta INTEGER NOT NULL, ultimo INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS ordenes(id INTEGER PRIMARY KEY, numero TEXT NOT NULL UNIQUE, matricula TEXT NOT NULL, vehiculo TEXT NOT NULL DEFAULT '',
  color TEXT NOT NULL DEFAULT '', codigo_color TEXT NOT NULL DEFAULT '', bastidor TEXT NOT NULL DEFAULT '', piezas TEXT NOT NULL DEFAULT '[]', urgente INTEGER NOT NULL DEFAULT 0, entrega TEXT NOT NULL DEFAULT '',
  estado TEXT NOT NULL DEFAULT 'pendiente' CHECK(estado IN('pendiente','en_curso','parada','terminada','entregada')), creado INTEGER NOT NULL, cambiado INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS ajustes(clave TEXT PRIMARY KEY, valor TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS operaciones(id INTEGER PRIMARY KEY, orden_id INTEGER NOT NULL REFERENCES ordenes(id) ON DELETE CASCADE, posicion INTEGER NOT NULL, proceso TEXT NOT NULL,
  detalle TEXT NOT NULL DEFAULT '', usuario_id INTEGER REFERENCES usuarios(id), validada_en INTEGER, validada_por INTEGER REFERENCES usuarios(id));
CREATE INDEX IF NOT EXISTS op_orden ON operaciones(orden_id); CREATE INDEX IF NOT EXISTS op_usuario ON operaciones(usuario_id);
CREATE TABLE IF NOT EXISTS fichajes(id INTEGER PRIMARY KEY, orden_id INTEGER NOT NULL REFERENCES ordenes(id) ON DELETE CASCADE, operacion_id INTEGER REFERENCES operaciones(id), usuario_id INTEGER NOT NULL REFERENCES usuarios(id), inicio INTEGER NOT NULL, fin INTEGER);
CREATE UNIQUE INDEX IF NOT EXISTS un_fichaje_abierto ON fichajes(usuario_id) WHERE fin IS NULL;
CREATE TABLE IF NOT EXISTS notas(id INTEGER PRIMARY KEY, orden_id INTEGER NOT NULL REFERENCES ordenes(id) ON DELETE CASCADE, usuario_id INTEGER NOT NULL REFERENCES usuarios(id), texto TEXT NOT NULL, creado INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS fotos(id INTEGER PRIMARY KEY, orden_id INTEGER NOT NULL REFERENCES ordenes(id) ON DELETE CASCADE, operacion_id INTEGER REFERENCES operaciones(id), valoracion INTEGER NOT NULL DEFAULT 0, usuario_id INTEGER NOT NULL REFERENCES usuarios(id), archivo TEXT NOT NULL, creado INTEGER NOT NULL);
CREATE INDEX IF NOT EXISTS fi_orden ON fichajes(orden_id); CREATE INDEX IF NOT EXISTS fi_usuario ON fichajes(usuario_id, inicio);
CREATE TABLE IF NOT EXISTS materiales(id INTEGER PRIMARY KEY, orden_id INTEGER NOT NULL REFERENCES ordenes(id) ON DELETE CASCADE, usuario_id INTEGER NOT NULL REFERENCES usuarios(id), referencia TEXT NOT NULL DEFAULT '', descripcion TEXT NOT NULL, cantidad REAL NOT NULL, creado INTEGER NOT NULL);
`);

// Bases creadas con la primera versión: se añaden los datos nuevos y se eliminan los del propietario.
{ const hay = db.prepare('PRAGMA table_info(ordenes)').all().map(c => c.name);
  for (const c of ['color', 'codigo_color', 'bastidor', 'piezas']) if (!hay.includes(c)) db.exec(`ALTER TABLE ordenes ADD COLUMN ${c} TEXT NOT NULL DEFAULT '${c === 'piezas' ? '[]' : ''}'`);
  for (const c of ['cliente', 'telefono']) if (hay.includes(c)) db.exec(`ALTER TABLE ordenes DROP COLUMN ${c}`);
  if (hay.includes('cliente')) db.exec('VACUUM; PRAGMA wal_checkpoint(TRUNCATE)'); }
/** Piezas del dibujo. Los mismos nombres que en public/app.js. */
const PIEZAS = new Set(['paragolpes_del', 'capo', 'techo', 'maletero', 'paragolpes_tras', ...['faro', 'piloto', 'llanta_del', 'llanta_tras', 'aleta_del', 'puerta_del', 'puerta_tras', 'aleta_tras', 'talonera', 'retrovisor'].flatMap(p => [p + '_izq', p + '_der'])]);

const cache = new Map();
const q = s => { let p = cache.get(s); if (!p) cache.set(s, p = db.prepare(s)); return p; };
const uno = (s, ...a) => q(s).get(...a);
const todos = (s, ...a) => q(s).all(...a);
const haz = (s, ...a) => q(s).run(...a);
// Las funciones que se pasan a tx son síncronas: no se mezclan transacciones de dos peticiones.
const tx = f => { db.exec('BEGIN IMMEDIATE'); try { const r = f(); db.exec('COMMIT'); return r; } catch (e) { db.exec('ROLLBACK'); throw e; } };

// Bases de versiones anteriores: la descripción única pasa a ser un apartado «Trabajo» por operario asignado.
if (!db.prepare('PRAGMA table_info(fotos)').all().some(c => c.name === 'valoracion')) db.exec('ALTER TABLE fotos ADD COLUMN valoracion INTEGER NOT NULL DEFAULT 0');
for (const t of ['fichajes', 'fotos']) if (!db.prepare(`PRAGMA table_info(${t})`).all().some(c => c.name === 'operacion_id')) db.exec(`ALTER TABLE ${t} ADD COLUMN operacion_id INTEGER REFERENCES operaciones(id)`);
if (db.prepare('PRAGMA table_info(ordenes)').all().some(c => c.name === 'trabajo')) tx(() => {
  for (const o of db.prepare('SELECT * FROM ordenes').all()) {
    const as = db.prepare('SELECT usuario_id u FROM asignaciones WHERE orden_id=?').all(o.id).map(x => x.u), fin = ['terminada', 'entregada'].includes(o.estado);
    const ops = (as.length ? as : [null]).map((u, i) => [u, Number(db.prepare("INSERT INTO operaciones(orden_id,posicion,proceso,detalle,usuario_id,validada_en,validada_por) VALUES(?,?,'Trabajo',?,?,?,?)").run(o.id, i, o.trabajo, u, fin ? o.cambiado : null, fin ? u : null).lastInsertRowid)]);
    for (const f of db.prepare('SELECT id,usuario_id FROM fichajes WHERE orden_id=?').all(o.id)) db.prepare('UPDATE fichajes SET operacion_id=? WHERE id=?').run((ops.find(x => x[0] === f.usuario_id) || ops[0])[1], f.id);
  }
  db.exec('ALTER TABLE ordenes DROP COLUMN trabajo; DROP TABLE asignaciones');
});

class Fallo extends Error { constructor(codigo, msg) { super(msg); this.codigo = codigo; } }
const falla = (c, m) => { throw new Fallo(c, m); };
const texto = (v, max, campo) => {
  const t = String(v ?? '').trim();
  if (campo && !t) falla(400, `Falta: ${campo}.`);
  if (t.length > max) falla(400, `${campo || 'El texto'} es demasiado largo.`);
  return t;
};
const sha = t => crypto.createHash('sha256').update(t).digest('hex');
const cifra = async (clave, sal) => (await scrypt(clave, sal, 32)).toString('hex');
async function nuevaClave(clave) { const sal = crypto.randomBytes(16).toString('hex'); return { sal, hash: await cifra(clave, sal) }; }
const validaClave = (c, min = 10) => { c = String(c ?? ''); if (c.length < min || c.length > 200) falla(400, `La contraseña debe tener al menos ${min} caracteres.`);
  if (/^(.)\1+$/.test(c) || '01234567890123456789'.includes(c) || '98765432109876543210'.includes(c) || /^(contraseña|password|qwertyui)/i.test(c)) falla(400, 'Esa contraseña es demasiado fácil de adivinar. Elige otra.'); return c; };
/** La contraseña de un operario no puede ser su propio usuario. */
const claveOperario = (c, usuario) => { c = validaClave(c, 8); if (c.toLowerCase().includes(usuario) && usuario.length > 2) falla(400, 'La contraseña no puede contener el nombre de usuario.'); return c; };
const validaUsuario = u => { u = String(u ?? '').trim().toLowerCase(); if (!/^[a-z0-9ñç._-]{2,30}$/.test(u)) falla(400, 'El usuario solo puede llevar letras sin acento, números, punto o guion (2 a 30).'); return u; };

// --- Primer arranque ---
const hayMaestro = () => !!uno("SELECT 1 x FROM usuarios WHERE rol='maestro'");
const codigoInicial = process.env.CODIGO_INICIAL || crypto.randomBytes(5).toString('hex');

// --- Sesiones ---
function abreSesion(res, u) {
  const token = crypto.randomBytes(32).toString('base64url');
  const dura = (u.rol === 'maestro' ? 7 : 30) * DIA;
  haz('DELETE FROM sesiones WHERE expira<?', Date.now());
  haz('INSERT INTO sesiones VALUES(?,?,?)', sha(token), u.id, Date.now() + dura);
  ponCookie(res, token, dura / 1000);
}
const ponCookie = (res, v, s) => res.setHeader('Set-Cookie', `sesion=${v}; Path=/; HttpOnly; SameSite=Strict; Max-Age=${s}${PRODUCCION ? '; Secure' : ''}`);
const tokenDe = req => /(?:^|;\s*)sesion=([\w-]+)/.exec(req.headers.cookie || '')?.[1];
function quien(req) {
  const t = tokenDe(req);
  return t && uno('SELECT u.id,u.usuario,u.nombre,u.rol FROM sesiones s JOIN usuarios u ON u.id=s.usuario_id WHERE s.token=? AND s.expira>? AND u.activo=1', sha(t), Date.now());
}
const SAL_FALSA = crypto.randomBytes(16).toString('hex');
async function compruebaAcceso(usuario, clave) {
  const ahora = Date.now();
  if (uno('SELECT hasta FROM intentos WHERE usuario=?', usuario)?.hasta > ahora) falla(429, 'Demasiados intentos. Espera unos minutos o pide al maestro una contraseña nueva.');
  // El fallo se apunta ANTES de comprobar, para que muchas peticiones a la vez no se salten el límite.
  haz('DELETE FROM intentos WHERE ultimo<?', ahora - DIA);
  const u = uno('SELECT * FROM usuarios WHERE usuario=? AND activo=1', usuario);
  const n = (uno('SELECT fallos FROM intentos WHERE usuario=?', usuario)?.fallos || 0) + 1;
  const bloqueo = n % 5 === 0 ? ahora + (u?.rol === 'maestro' ? 60000 : 15 * 60000 * Math.min(n / 5, 16)) : 0;
  haz('INSERT INTO intentos VALUES(?,?,?,?) ON CONFLICT(usuario) DO UPDATE SET fallos=excluded.fallos,hasta=excluded.hasta,ultimo=excluded.ultimo', usuario, n, bloqueo, ahora);
  const h = await cifra(clave, u?.sal || SAL_FALSA);
  if (!u || !crypto.timingSafeEqual(Buffer.from(h), Buffer.from(u.hash))) falla(401, 'Usuario o contraseña incorrectos.');
  haz('DELETE FROM intentos WHERE usuario=?', usuario);
  return u;
}

// --- Cuerpo de la petición ---
async function leeCuerpo(req, max) {
  const partes = []; let n = 0;
  for await (const c of req) { n += c.length; if (n > max) falla(413, 'El archivo es demasiado grande.'); partes.push(c); }
  return Buffer.concat(partes);
}
async function leeJson(req) {
  const b = await leeCuerpo(req, 100000);
  try { const j = JSON.parse(b.toString() || '{}'); if (j && typeof j === 'object' && !Array.isArray(j)) return j; } catch {}
  falla(400, 'Petición no válida.');
}

// --- Órdenes ---
const cierra = (donde, ...a) => haz(`UPDATE fichajes SET fin=MAX(inicio,?) WHERE fin IS NULL AND ${donde}`, Date.now(), ...a);
/** Única puerta de entrada a una OR. Para el operario solo existe si tiene algún apartado suyo. */
function ordenPara(yo, id) {
  const o = yo.rol === 'maestro' ? uno('SELECT * FROM ordenes WHERE id=?', id)
    : uno("SELECT * FROM ordenes o WHERE id=? AND estado<>'entregada' AND EXISTS(SELECT 1 FROM operaciones WHERE orden_id=o.id AND usuario_id=?)", id, yo.id);
  return o || falla(404, 'Esta OR no existe o no la tienes asignada.');
}
/** Un apartado que se va a tocar: el operario solo llega a los suyos; nadie cambia una OR entregada. */
function apartadoPara(yo, id) {
  const p = uno('SELECT * FROM operaciones WHERE id=?', id);
  if (!p || (yo.rol !== 'maestro' && p.usuario_id !== yo.id)) falla(404, 'Este apartado no existe o no lo tienes asignado.');
  if (ordenPara(yo, p.orden_id).estado === 'entregada') falla(409, 'La OR ya está entregada. Reábrela para hacer cambios.');
  return p;
}
const resume = (n, hechas, abierto, empezado) => n && hechas === n ? 'terminada' : abierto ? 'en_curso' : hechas || empezado ? 'parada' : 'pendiente';
/** El estado de la OR sale siempre de sus apartados; «entregada» es lo único que se pone a mano. */
function recalcula(id) {
  const c = uno('SELECT COUNT(*) n, COUNT(validada_en) h FROM operaciones WHERE orden_id=?', id), f = uno('SELECT COUNT(*) n, COUNT(*)-COUNT(fin) a FROM fichajes WHERE orden_id=?', id), e = resume(c.n, c.h, f.a, f.n);
  haz("UPDATE ordenes SET estado=?,cambiado=? WHERE id=? AND estado<>'entregada' AND estado<>?", e, Date.now(), id, e);
}
function vista(yo, o, detalle) {
  const m = yo.rol === 'maestro', ahora = Date.now(), r = { ...o, piezas: JSON.parse(o.piezas), ahora };
  const fs = todos('SELECT f.*,u.nombre autor FROM fichajes f JOIN usuarios u ON u.id=f.usuario_id WHERE f.orden_id=? ORDER BY f.inicio DESC', o.id), suma = l => l.reduce((t, f) => t + (f.fin ?? ahora) - f.inicio, 0);
  const fotos = todos('SELECT t.id,t.operacion_id,t.valoracion,t.usuario_id,u.nombre autor,t.creado FROM fotos t JOIN usuarios u ON u.id=t.usuario_id WHERE t.orden_id=? ORDER BY t.id DESC', o.id);
  r.operaciones = todos('SELECT p.*,u.nombre operario,v.nombre validador FROM operaciones p LEFT JOIN usuarios u ON u.id=p.usuario_id LEFT JOIN usuarios v ON v.id=p.validada_por WHERE p.orden_id=? ORDER BY p.posicion,p.id', o.id).map(p => {
    const suyos = fs.filter(f => f.operacion_id === p.id), abierto = suyos.some(f => !f.fin), mia = p.usuario_id === yo.id;
    const x = { id: p.id, proceso: p.proceso, usuario_id: p.usuario_id, operario: p.operario, mia, estado: p.validada_en ? 'terminada' : resume(0, 0, abierto, suyos.length), trabajando: abierto };
    // De los apartados de sus compañeros, el operario solo ve cómo van.
    if (m || mia) Object.assign(x, { detalle: p.detalle, validada_en: p.validada_en, validador: p.validador, fotos: fotos.filter(f => f.operacion_id === p.id), tiempo: suma(m ? suyos : suyos.filter(f => f.usuario_id === yo.id)) });
    return x;
  });
  if (!m) { const l = r.operaciones.filter(p => p.mia), n = e => l.filter(p => p.estado === e).length; r.estado = resume(l.length, n('terminada'), n('en_curso'), n('parada')); }
  const mios = m ? fs : fs.filter(f => f.usuario_id === yo.id);
  r.tiempo = suma(mios); r.abiertos = mios.filter(f => !f.fin).length; const ab = mios.filter(f => !f.fin).map(f => f.inicio); r.desde = ab.length ? Math.min(...ab) : null;
  if (detalle) {
    const con = (t, cols) => todos(`SELECT t.id,t.usuario_id,u.nombre autor,${cols} FROM ${t} t JOIN usuarios u ON u.id=t.usuario_id WHERE t.orden_id=? ORDER BY t.id DESC`, o.id);
    r.notas = con('notas', 't.texto,t.creado'); r.fotos = fotos.filter(f => !f.operacion_id && !f.valoracion); r.valoracion = fotos.filter(f => f.valoracion);
    r.materiales = con('materiales', 't.referencia,t.descripcion,t.cantidad,t.creado');
    const nom = new Map(r.operaciones.map(p => [p.id, p.proceso]));
    r.fichajes = mios.map(f => ({ id: f.id, autor: f.autor, proceso: nom.get(f.operacion_id), inicio: f.inicio, fin: f.fin }));
  }
  return r;
}
function datosOrden(c) {
  const entrega = texto(c.entrega, 10);
  if (entrega && !/^\d{4}-\d\d-\d\d$/.test(entrega)) falla(400, 'La fecha de entrega no es válida.');
  const piezas = Array.isArray(c.piezas) ? [...PIEZAS].filter(p => c.piezas.includes(p)) : [];
  return [texto(c.numero, 30, 'número de OR'), texto(c.matricula, 15, 'matrícula').toUpperCase().replace(/[\s-]/g, ''), texto(c.vehiculo, 80), texto(c.color, 60), texto(c.codigo_color, 30).toUpperCase(), texto(c.bastidor, 30).toUpperCase().replace(/\s/g, ''), JSON.stringify(piezas), c.urgente ? 1 : 0, entrega];
}
/** Guarda los apartados en el orden recibido, sin tocar validaciones ni tiempos. */
function guardaApartados(id, lista) {
  if (!Array.isArray(lista) || !lista.length) falla(400, 'Añade al menos un apartado.');
  if (lista.length > 40) falla(400, 'Son demasiados apartados.');
  const antes = new Map(todos('SELECT * FROM operaciones WHERE orden_id=?', id).map(p => [p.id, p])), quedan = new Set();
  lista.forEach((c, i) => {
    const proceso = texto(c?.proceso, 40, 'nombre del apartado'), detalle = texto(c.detalle, 1000), u = c.usuario_id ? Number(c.usuario_id) : null;
    let p = null; if (c.id) { p = antes.get(c.id); if (!p || quedan.has(c.id)) falla(409, 'La OR ha cambiado mientras la editabas. Ciérrala y vuelve a abrirla.'); quedan.add(c.id); }
    if (u !== null && u !== p?.usuario_id && !(Number.isSafeInteger(u) && uno("SELECT 1 x FROM usuarios WHERE id=? AND rol='operario' AND activo=1", u))) falla(400, 'Ese operario no existe o está desactivado.');
    if (!p) { haz('INSERT INTO operaciones(orden_id,posicion,proceso,detalle,usuario_id) VALUES(?,?,?,?,?)', id, i, proceso, detalle, u); return; }
    if (u !== p.usuario_id) cierra('operacion_id=?', p.id);
    haz('UPDATE operaciones SET posicion=?,proceso=?,detalle=?,usuario_id=? WHERE id=?', i, proceso, detalle, u, p.id);
  });
  for (const p of antes.values()) if (!quedan.has(p.id)) {
    if (p.validada_en || uno('SELECT 1 x FROM fichajes WHERE operacion_id=?', p.id) || uno('SELECT 1 x FROM fotos WHERE operacion_id=?', p.id)) falla(409, `No se puede quitar «${p.proceso}»: ya tiene trabajo registrado.`);
    haz('DELETE FROM operaciones WHERE id=?', p.id);
  }
  recalcula(id);
}
const PROCESOS = ['Desmontaje', 'Reparar', 'Preparación', 'Pintura', 'Montaje', 'Limpieza'];
const procesos = () => JSON.parse(uno("SELECT valor FROM ajustes WHERE clave='procesos'")?.valor || 'null') || PROCESOS;
const borraArchivos = l => { for (const f of l) try { fs.rmSync(path.join(FOTOS, f.archivo), { force: true }); } catch (e) { console.error(e); } };

// --- Rutas ---  acceso: 'libre' | 'sesion' | 'maestro'
const rutas = [];
const ruta = (metodo, patron, acceso, f) => rutas.push({ metodo, er: new RegExp('^/api' + patron.replace(/:id/g, '(\\d{1,12})') + '$'), acceso, f });

ruta('GET', '/yo', 'libre', ({ req }) => ({ yo: quien(req) || null, instalar: !hayMaestro(), version: VERSION }));
ruta('POST', '/instalar', 'libre', async ({ req, res }) => {
  const c = await leeJson(req);
  if (hayMaestro()) falla(409, 'La app ya está configurada.');
  await new Promise(r => setTimeout(r, 500));
  if (!crypto.timingSafeEqual(Buffer.from(sha(String(c.codigo ?? '').trim())), Buffer.from(sha(codigoInicial)))) falla(401, 'El código inicial no es correcto.');
  const u = validaUsuario(c.usuario), n = texto(c.nombre, 60, 'nombre'), k = await nuevaClave(validaClave(c.clave));
  if (hayMaestro()) falla(409, 'La app ya está configurada.');
  const id = Number(haz("INSERT INTO usuarios(usuario,nombre,rol,sal,hash,creado) VALUES(?,?,'maestro',?,?,?)", u, n, k.sal, k.hash, Date.now()).lastInsertRowid);
  abreSesion(res, { id, rol: 'maestro' });
  return {};
});
ruta('POST', '/entrar', 'libre', async ({ req, res }) => {
  const c = await leeJson(req);
  const u = await compruebaAcceso(String(c.usuario ?? '').trim().toLowerCase().slice(0, 40), String(c.clave ?? '').slice(0, 200));
  abreSesion(res, u); return {};
});
ruta('POST', '/salir', 'sesion', ({ req, res }) => { haz('DELETE FROM sesiones WHERE token=?', sha(tokenDe(req))); ponCookie(res, '', 0); return {}; });
ruta('PUT', '/yo/clave', 'maestro', async ({ req, res, yo }) => {
  const c = await leeJson(req);
  await compruebaAcceso(yo.usuario, String(c.actual ?? '').slice(0, 200));
  const k = await nuevaClave(validaClave(c.nueva));
  haz('UPDATE usuarios SET sal=?,hash=? WHERE id=?', k.sal, k.hash, yo.id);
  haz('DELETE FROM sesiones WHERE usuario_id=?', yo.id); abreSesion(res, yo); return {};
});

ruta('GET', '/ordenes', 'sesion', ({ yo, url }) => {
  const orden = " ORDER BY o.urgente DESC, o.entrega='', o.entrega, o.id";
  const l = yo.rol !== 'maestro' ? todos("SELECT o.* FROM ordenes o WHERE o.estado<>'entregada' AND EXISTS(SELECT 1 FROM operaciones WHERE orden_id=o.id AND usuario_id=?)" + orden, yo.id)
    : url.searchParams.get('entregadas') ? todos("SELECT o.* FROM ordenes o WHERE o.estado='entregada' ORDER BY o.cambiado DESC LIMIT 300")
    : todos("SELECT o.* FROM ordenes o WHERE o.estado<>'entregada'" + orden);
  return l.map(o => vista(yo, o));
});
const unica = f => { try { return tx(f); } catch (e) { if (/UNIQUE.*ordenes\.numero/.test(e.message)) falla(409, 'Ya existe una OR con ese número.'); throw e; } };
ruta('POST', '/ordenes', 'maestro', async ({ req }) => {
  const c = await leeJson(req), d = datosOrden(c), t = Date.now();
  return unica(() => { const id = Number(haz('INSERT INTO ordenes(numero,matricula,vehiculo,color,codigo_color,bastidor,piezas,urgente,entrega,creado,cambiado) VALUES(?,?,?,?,?,?,?,?,?,?,?)', ...d, t, t).lastInsertRowid); guardaApartados(id, c.operaciones); return { id }; });
});
ruta('GET', '/ordenes/:id', 'sesion', ({ yo, id }) => vista(yo, ordenPara(yo, id), true));
ruta('PUT', '/ordenes/:id', 'maestro', async ({ req, yo, id }) => {
  const c = await leeJson(req), d = datosOrden(c); if (ordenPara(yo, id).estado === 'entregada') falla(409, 'La OR ya está entregada. Reábrela para hacer cambios.');
  unica(() => { haz('UPDATE ordenes SET numero=?,matricula=?,vehiculo=?,color=?,codigo_color=?,bastidor=?,piezas=?,urgente=?,entrega=?,cambiado=? WHERE id=?', ...d, Date.now(), id); guardaApartados(id, c.operaciones); }); return {};
});
ruta('DELETE', '/ordenes/:id', 'maestro', ({ yo, id }) => { ordenPara(yo, id); const f = todos('SELECT archivo FROM fotos WHERE orden_id=?', id); haz('DELETE FROM ordenes WHERE id=?', id); borraArchivos(f); return {}; });
ruta('POST', '/ordenes/:id/entregar', 'maestro', ({ yo, id }) => {
  const o = ordenPara(yo, id); if (o.estado !== 'terminada') falla(409, 'Quedan apartados sin validar.');
  haz("UPDATE ordenes SET estado='entregada',cambiado=? WHERE id=?", Date.now(), id); return {};
});
ruta('POST', '/ordenes/:id/reabrir', 'maestro', ({ yo, id }) => { ordenPara(yo, id); tx(() => { haz("UPDATE ordenes SET estado='parada',cambiado=? WHERE id=? AND estado='entregada'", Date.now(), id); recalcula(id); }); return {}; });

// --- Apartados ---
const yaValidado = p => { if (p.validada_en) falla(409, 'Este apartado ya está validado. Solo el maestro puede reabrirlo.'); };
ruta('POST', '/apartados/:id/empezar', 'sesion', ({ yo, id }) => {
  if (yo.rol === 'maestro') falla(403, 'Solo fichan los operarios.');
  const p = apartadoPara(yo, id); yaValidado(p);
  tx(() => {
    const abierto = uno('SELECT orden_id,operacion_id FROM fichajes WHERE usuario_id=? AND fin IS NULL', yo.id);
    if (abierto?.operacion_id === id) return;
    if (abierto) { cierra('usuario_id=?', yo.id); recalcula(abierto.orden_id); }
    haz('INSERT INTO fichajes(orden_id,operacion_id,usuario_id,inicio) VALUES(?,?,?,?)', p.orden_id, id, yo.id, Date.now()); recalcula(p.orden_id);
  }); return {};
});
ruta('POST', '/apartados/:id/parar', 'sesion', ({ yo, id }) => { const p = apartadoPara(yo, id); tx(() => { cierra('operacion_id=?', id); recalcula(p.orden_id); }); return {}; });
ruta('POST', '/apartados/:id/validar', 'sesion', ({ yo, id }) => {
  const p = apartadoPara(yo, id); yaValidado(p);
  if (!uno('SELECT 1 x FROM fotos WHERE operacion_id=?', id)) falla(409, 'Haz al menos una foto del trabajo para poder validar este apartado.');
  tx(() => { cierra('operacion_id=?', id); haz('UPDATE operaciones SET validada_en=?,validada_por=? WHERE id=?', Date.now(), yo.id, id); recalcula(p.orden_id); }); return {};
});
ruta('POST', '/apartados/:id/reabrir', 'maestro', ({ yo, id }) => { const p = apartadoPara(yo, id); tx(() => { haz('UPDATE operaciones SET validada_en=NULL,validada_por=NULL WHERE id=?', id); recalcula(p.orden_id); }); return {}; });
ruta('GET', '/procesos', 'maestro', () => procesos());
ruta('PUT', '/procesos', 'maestro', async ({ req }) => {
  const c = await leeJson(req), l = [...new Set((Array.isArray(c.lista) ? c.lista : []).map(x => texto(x, 40)).filter(Boolean))];
  if (!l.length || l.length > 30) falla(400, 'Escribe entre 1 y 30 apartados, uno por línea.');
  haz("INSERT INTO ajustes VALUES('procesos',?) ON CONFLICT(clave) DO UPDATE SET valor=excluded.valor", JSON.stringify(l)); return {};
});

ruta('PUT', '/fichajes/:id', 'maestro', async ({ req, id }) => {
  const c = await leeJson(req), f = uno('SELECT * FROM fichajes WHERE id=?', id) || falla(404, 'El fichaje no existe.');
  if (!Number.isSafeInteger(c.inicio) || !Number.isSafeInteger(c.fin) || c.inicio <= 0 || c.fin < c.inicio || c.fin > Date.now() + 60000) falla(400, 'Revisa las horas: el final debe ser posterior al inicio y no puede estar en el futuro.');
  tx(() => { haz('UPDATE fichajes SET inicio=?,fin=? WHERE id=?', c.inicio, c.fin, id); recalcula(f.orden_id); }); return {};
});
ruta('DELETE', '/fichajes/:id', 'maestro', ({ id }) => { const f = uno('SELECT * FROM fichajes WHERE id=?', id); if (f) tx(() => { haz('DELETE FROM fichajes WHERE id=?', id); recalcula(f.orden_id); }); return {}; });

ruta('POST', '/ordenes/:id/notas', 'sesion', async ({ req, yo, id }) => { const c = await leeJson(req); ordenPara(yo, id); haz('INSERT INTO notas(orden_id,usuario_id,texto,creado) VALUES(?,?,?,?)', id, yo.id, texto(c.texto, 2000, 'nota'), Date.now()); return {}; });
ruta('POST', '/ordenes/:id/materiales', 'sesion', async ({ req, yo, id }) => {
  const c = await leeJson(req); ordenPara(yo, id);
  const n = Number(String(c.cantidad ?? '').replace(',', '.')); if (!(n > 0 && n < 100000)) falla(400, 'La cantidad no es válida.');
  haz('INSERT INTO materiales(orden_id,usuario_id,referencia,descripcion,cantidad,creado) VALUES(?,?,?,?,?,?)', id, yo.id, texto(c.referencia, 60), texto(c.descripcion, 200, 'descripción'), n, Date.now()); return {};
});
async function guardaFoto(req, yo, permiso) {
  permiso();
  const b = await leeCuerpo(req, 8e6);
  if (b.length < 100 || b[0] !== 0xff || b[1] !== 0xd8 || b[2] !== 0xff) falla(400, 'La foto no es válida.');
  const [orden, apartado, valoracion = 0] = permiso(); // puede haber cambiado mientras se subía
  const archivo = crypto.randomUUID() + '.jpg';
  fs.writeFileSync(path.join(FOTOS, archivo), b);
  haz('INSERT INTO fotos(orden_id,operacion_id,valoracion,usuario_id,archivo,creado) VALUES(?,?,?,?,?,?)', orden, apartado, valoracion, yo.id, archivo, Date.now()); return {};
}
ruta('POST', '/ordenes/:id/fotos', 'sesion', ({ req, yo, id }) => guardaFoto(req, yo, () => [ordenPara(yo, id).id, null]));
/** Fotos de la valoración: solo las añade el maestro; los operarios de la OR las ven. */
ruta('POST', '/ordenes/:id/valoracion', 'maestro', ({ req, yo, id }) => guardaFoto(req, yo, () => [ordenPara(yo, id).id, null, 1]));
ruta('POST', '/apartados/:id/fotos', 'sesion', ({ req, yo, id }) => guardaFoto(req, yo, () => { const p = apartadoPara(yo, id); yaValidado(p); return [p.orden_id, id]; }));
/** Las fotos de un apartado solo las ve quien lo tiene asignado y el maestro. */
function fotoPara(yo, f) {
  ordenPara(yo, f.orden_id); const p = f.operacion_id && uno('SELECT * FROM operaciones WHERE id=?', f.operacion_id);
  if (p && yo.rol !== 'maestro' && p.usuario_id !== yo.id) falla(404, 'La foto no existe.'); return p;
}
ruta('GET', '/fotos/:id', 'sesion', ({ res, yo, id }) => {
  const f = uno('SELECT * FROM fotos WHERE id=?', id) || falla(404, 'La foto no existe.'); fotoPara(yo, f);
  const p = path.join(FOTOS, f.archivo); if (!fs.existsSync(p)) falla(404, 'La foto no existe.');
  res.writeHead(200, { 'Content-Type': 'image/jpeg', 'Cache-Control': 'private, max-age=31536000, immutable' }); /* una foto nunca cambia */ fs.createReadStream(p).on('error', () => res.destroy()).pipe(res); return undefined;
});
for (const t of ['notas', 'fotos', 'materiales']) ruta('DELETE', `/${t}/:id`, 'sesion', ({ yo, id }) => {
  const x = uno(`SELECT * FROM ${t} WHERE id=?`, id) || falla(404, 'Ya no existe.'); ordenPara(yo, x.orden_id);
  if (t === 'fotos' && fotoPara(yo, x)?.validada_en) falla(409, 'El apartado ya está validado con esta foto. El maestro tiene que reabrirlo para poder borrarla.');
  if (yo.rol !== 'maestro' && x.usuario_id !== yo.id) falla(403, 'Solo puedes borrar lo que has añadido tú.');
  haz(`DELETE FROM ${t} WHERE id=?`, id); if (t === 'fotos') borraArchivos([x]); return {};
});

ruta('GET', '/operarios', 'maestro', ({ url }) => {
  const n = k => Number(url.searchParams.get(k)) || 0, ahora = Date.now();
  const suma = (u, d) => uno('SELECT COALESCE(SUM(MAX(0,COALESCE(fin,?)-MAX(inicio,?))),0) t FROM fichajes WHERE usuario_id=?', ahora, d, u).t;
  return todos("SELECT id,usuario,nombre,activo FROM usuarios WHERE rol='operario' ORDER BY activo DESC,nombre").map(u => ({ ...u, hoy: suma(u.id, n('hoy')), semana: suma(u.id, n('semana')), ahora,
    en: uno('SELECT o.id,o.numero,o.matricula,p.proceso,f.inicio FROM fichajes f JOIN ordenes o ON o.id=f.orden_id LEFT JOIN operaciones p ON p.id=f.operacion_id WHERE f.usuario_id=? AND f.fin IS NULL', u.id) || null,
    abiertas: uno('SELECT COUNT(*) n FROM operaciones WHERE usuario_id=? AND validada_en IS NULL', u.id).n }));
});
ruta('POST', '/operarios', 'maestro', async ({ req }) => {
  const c = await leeJson(req), u = validaUsuario(c.usuario), n = texto(c.nombre, 60, 'nombre'), k = await nuevaClave(claveOperario(c.clave, u));
  if (uno('SELECT 1 x FROM usuarios WHERE usuario=?', u)) falla(409, 'Ya hay alguien con ese usuario.');
  haz("INSERT INTO usuarios(usuario,nombre,rol,sal,hash,creado) VALUES(?,?,'operario',?,?,?)", u, n, k.sal, k.hash, Date.now()); haz('DELETE FROM intentos WHERE usuario=?', u); return {};
});
ruta('PUT', '/operarios/:id', 'maestro', async ({ req, id }) => {
  const c = await leeJson(req), u = uno("SELECT * FROM usuarios WHERE id=? AND rol='operario'", id) || falla(404, 'El operario no existe.');
  const nombre = c.nombre === undefined ? u.nombre : texto(c.nombre, 60, 'nombre'), k = c.clave ? await nuevaClave(claveOperario(c.clave, u.usuario)) : null;
  tx(() => {
    haz('UPDATE usuarios SET nombre=? WHERE id=?', nombre, id);
    if (k) { haz('UPDATE usuarios SET sal=?,hash=? WHERE id=?', k.sal, k.hash, id); haz('DELETE FROM intentos WHERE usuario=?', u.usuario); }
    if (c.activo !== undefined) haz('UPDATE usuarios SET activo=? WHERE id=?', c.activo ? 1 : 0, id);
    if (k || c.activo === false) haz('DELETE FROM sesiones WHERE usuario_id=?', id);
    if (c.activo === false) { const f = uno('SELECT orden_id FROM fichajes WHERE usuario_id=? AND fin IS NULL', id); cierra('usuario_id=?', id); if (f) recalcula(f.orden_id); }
  }); return {};
});
ruta('GET', '/copia', 'maestro', ({ res }) => {
  const p = path.join(DATOS, `copia-${crypto.randomUUID()}.db`);
  db.exec(`VACUUM INTO '${p.replace(/'/g, "''")}'`);
  const b = fs.readFileSync(p); fs.rmSync(p);
  res.writeHead(200, { 'Content-Type': 'application/octet-stream', 'Content-Disposition': `attachment; filename="taller-${new Date().toISOString().slice(0, 10)}.db"`, 'Cache-Control': 'no-store' }); res.end(b); return undefined;
});

// --- Servidor ---
const PUBLICO = path.join(__dirname, 'public');
const TIPOS = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.svg': 'image/svg+xml', '.png': 'image/png', '.webmanifest': 'application/manifest+json' };
const estaticos = new Map(fs.readdirSync(PUBLICO).filter(f => TIPOS[path.extname(f)]).map(f => { const b = fs.readFileSync(path.join(PUBLICO, f)); return ['/' + f, [TIPOS[path.extname(f)], b, '"' + sha(b).slice(0, 16) + '"']]; }));
/** Versión instalada: el commit de GitHub si se actualizó solo; si no, una huella de los archivos. */
const VERSION = (() => { try { return fs.readFileSync(path.join(DATOS, 'version.txt'), 'utf8').trim().slice(0, 7); } catch { return sha(fs.readFileSync(__filename) + [...estaticos.values()].map(e => e[2]).join()).slice(0, 7); } })();
// index.html pide app.js y app.css con la versión en la dirección: tras cada actualización, el móvil
// descarga los archivos nuevos aunque tenga guardados los anteriores. index.html nunca se guarda.
{ const i = estaticos.get('/index.html'); const huella = p => (estaticos.get(p)?.[2] || '').replace(/"/g, '');
  const b = Buffer.from(i[1].toString().replace('/app.js"', `/app.js?v=${huella('/app.js')}"`).replace('/app.css"', `/app.css?v=${huella('/app.css')}"`));
  estaticos.set('/index.html', [i[0], b, '"' + sha(b).slice(0, 16) + '"', 'no-store']); estaticos.set('/', estaticos.get('/index.html')); }

const servidor = http.createServer(async (req, res) => {
  res.setHeader('Content-Security-Policy', "default-src 'self'; img-src 'self' blob: data:; object-src 'none'; base-uri 'none'; form-action 'self'; frame-ancestors 'none'");
  res.setHeader('X-Version', VERSION); res.setHeader('X-Content-Type-Options', 'nosniff'); res.setHeader('Referrer-Policy', 'no-referrer');
  // Solo por el túnel (https): en http://localhost obligaría al navegador a usar https.
  if (PRODUCCION && req.headers['x-forwarded-proto'] === 'https') res.setHeader('Strict-Transport-Security', 'max-age=31536000');
  try {
    const url = new URL(req.url, 'http://x');
    if (url.pathname === '/salud') { res.end('ok'); return; }
    if (!url.pathname.startsWith('/api/')) {
      const e = estaticos.get(url.pathname);
      if (!e || !['GET', 'HEAD'].includes(req.method)) { res.writeHead(404); res.end(); return; }
      const cc = e[3] || (url.search ? 'public, max-age=31536000, immutable' : 'no-cache');
      if (!e[3] && req.headers['if-none-match'] === e[2]) { res.writeHead(304, { ETag: e[2], 'Cache-Control': cc }); res.end(); return; }
      res.writeHead(200, { 'Content-Type': e[0], 'Cache-Control': cc, ETag: e[2] }); res.end(req.method === 'HEAD' ? undefined : e[1]); return;
    }
    // Una web ajena no puede añadir esta cabecera: evita peticiones falsificadas.
    if (req.method !== 'GET' && req.headers['x-taller'] !== '1') falla(403, 'Petición no permitida.');
    let r, m; for (const x of rutas) if (x.metodo === req.method && (m = x.er.exec(url.pathname))) { r = x; break; }
    if (!r) falla(404, 'No existe.');
    let yo;
    if (r.acceso !== 'libre') { yo = quien(req) || falla(401, 'Vuelve a entrar.'); if (r.acceso === 'maestro' && yo.rol !== 'maestro') falla(403, 'Solo el maestro puede hacer esto.'); }
    const sal = await r.f({ req, res, url, yo, id: m[1] ? Number(m[1]) : undefined });
    if (sal !== undefined) { res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' }); res.end(JSON.stringify(sal)); }
  } catch (e) {
    if (!(e instanceof Fallo)) console.error(e);
    if (res.headersSent) return res.destroy();
    const cod = e instanceof Fallo ? e.codigo : 500;
    if (cod === 413) res.setHeader('Connection', 'close');
    res.writeHead(cod, { 'Content-Type': 'application/json; charset=utf-8' }); res.end(JSON.stringify({ error: e instanceof Fallo ? e.message : 'Error del servidor. Inténtalo de nuevo.' }));
  }
});

// --- Copias de seguridad automáticas: base de datos cada día (se guardan 30) y fotos nuevas ---
const COPIAS = path.resolve(process.env.DIR_COPIAS || path.join(DATOS, 'copias'));
function copia() {
  try {
    const dir = path.join(COPIAS, 'fotos'); fs.mkdirSync(dir, { recursive: true });
    const hoy = new Date().toLocaleDateString('sv-SE'), f = path.join(COPIAS, `taller-${hoy}.db`);
    if (!fs.existsSync(f)) { db.exec('PRAGMA optimize'); db.exec(`VACUUM INTO '${f.replace(/'/g, "''")}'`); console.log(new Date().toISOString(), 'Copia guardada:', f); }
    fs.readdirSync(COPIAS).filter(n => /^taller-.*\.db$/.test(n)).sort().slice(0, -30).forEach(n => fs.rmSync(path.join(COPIAS, n)));
    for (const n of fs.readdirSync(FOTOS)) if (!fs.existsSync(path.join(dir, n))) fs.copyFileSync(path.join(FOTOS, n), path.join(dir, n));
  } catch (e) { console.error(new Date().toISOString(), 'No se ha podido hacer la copia:', e.message); }
}
// --- Actualización automática desde GitHub (activa con RECARGA=1, es decir, en el PC del taller) ---
// Cada 10 minutos mira si hay una versión nueva del repositorio público. Si la hay, guarda una copia de los
// archivos actuales en datos/anterior, escribe los nuevos y el servidor se reinicia solo (ver RECARGA).
const REPO = process.env.REPO || 'daniespaipintura-crypto/taller-or';
const ACTUALIZABLES = p => p === 'server.js' || p === 'package.json' || p === 'LEEME.md' || /^public\/[\w.-]+$/.test(p) || (/^windows\/[\w.-]+\.bat$/.test(p) && p !== 'windows/arrancar.bat'); // arrancar.bat está en marcha: no se toca
async function actualiza() {
  const marca = path.join(DATOS, 'version.txt');
  try {
    const pide = async (u, tipo) => { const r = await fetch(u, { headers: { 'User-Agent': 'taller-or' }, signal: AbortSignal.timeout(30000) }); if (!r.ok) throw new Error(`${r.status} ${u}`); return tipo === 'json' ? r.json() : Buffer.from(await r.arrayBuffer()); };
    const { sha } = await pide(`https://api.github.com/repos/${REPO}/commits/main`, 'json');
    const actual = fs.existsSync(marca) ? fs.readFileSync(marca, 'utf8').trim() : '';
    if (!sha || sha === actual) return;
    const { tree } = await pide(`https://api.github.com/repos/${REPO}/git/trees/${sha}?recursive=1`, 'json');
    const nuevos = [];
    for (const f of tree.filter(x => x.type === 'blob' && ACTUALIZABLES(x.path))) {
      const contenido = await pide(`https://raw.githubusercontent.com/${REPO}/${sha}/${f.path}`);
      const destino = path.join(__dirname, f.path);
      if (fs.existsSync(destino) && fs.readFileSync(destino).equals(contenido)) continue;
      nuevos.push([f.path, destino, contenido]);
    }
    const sv = nuevos.find(n => n[0] === 'server.js');
    if (sv) new (require('node:vm').Script)(sv[2].toString(), { filename: 'server.js' }); // si no compila, no se instala nada
    const copia = path.join(DATOS, 'anterior');
    nuevos.sort((a, b) => (a[0] === 'server.js') - (b[0] === 'server.js')); // server.js el último: provoca el reinicio
    for (const [p, destino, contenido] of nuevos) {
      if (fs.existsSync(destino)) { fs.mkdirSync(path.dirname(path.join(copia, p)), { recursive: true }); fs.copyFileSync(destino, path.join(copia, p)); }
      fs.mkdirSync(path.dirname(destino), { recursive: true }); fs.writeFileSync(destino + '.nuevo', contenido); fs.renameSync(destino + '.nuevo', destino);
    }
    fs.writeFileSync(marca, sha);
    if (nuevos.length) fs.writeFileSync(ULTIMA, JSON.stringify({ sha, archivos: nuevos.map(n => n[0]) }));
    console.log(new Date().toISOString(), `Actualizado a ${sha.slice(0, 7)}: ${nuevos.map(n => n[0]).join(', ') || 'sin cambios en archivos'}`);
  } catch (e) { console.error(new Date().toISOString(), 'No se ha podido buscar actualizaciones:', e.message); }
}

// --- Con RECARGA=1, el servidor se cierra al cambiar su código; el script que lo arranca lo vuelve a abrir ---
if (process.env.RECARGA === '1') { let t; const sal = () => { clearTimeout(t); t = setTimeout(() => process.kill(process.pid, 'SIGTERM'), 2000); };
  for (const p of [__filename, PUBLICO]) fs.watch(p, sal); }

if (process.argv.includes('--nueva-clave')) (async () => {
  const clave = crypto.randomBytes(9).toString('base64url'), k = await nuevaClave(clave), m = uno("SELECT * FROM usuarios WHERE rol='maestro'");
  if (!m) return console.log('Todavía no hay perfil maestro.');
  haz('UPDATE usuarios SET sal=?,hash=? WHERE id=?', k.sal, k.hash, m.id); haz('DELETE FROM sesiones WHERE usuario_id=?', m.id); haz('DELETE FROM intentos WHERE usuario=?', m.usuario);
  console.log(`Usuario: ${m.usuario}\nContraseña nueva: ${clave}\nCámbiala al entrar.`);
})();
else servidor.listen(PUERTO, () => {
  copia(); setInterval(copia, 3600000).unref();
  setTimeout(() => { for (const f of [ARRANQUES, ULTIMA]) fs.rmSync(f, { force: true }); }, 90000).unref(); // 90 s sin caerse: versión buena
  if (process.env.RECARGA === '1' && process.env.ACTUALIZAR !== '0') { setTimeout(actualiza, 20000).unref(); setInterval(actualiza, 600000).unref(); }
  console.log(`App del taller en el puerto ${PUERTO}`);
  if (!hayMaestro()) console.log(process.env.CODIGO_INICIAL ? 'Crea el perfil maestro con tu CODIGO_INICIAL.' : `Código inicial para crear el perfil maestro: ${codigoInicial}`);
});
for (const s of ['SIGTERM', 'SIGINT']) process.on(s, () => { servidor.close(() => { db.close(); process.exit(0); }); servidor.closeIdleConnections(); setTimeout(() => process.exit(0), 5000).unref(); });
