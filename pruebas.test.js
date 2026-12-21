// npm test — comprueba que cada operario solo llega a sus OR.
const { test, before, after } = require('node:test'); const a = require('node:assert'); const { spawn } = require('node:child_process'); const fs = require('node:fs'), os = require('node:os'), path = require('node:path');
const P = 3977, B = `http://localhost:${P}/api`, dir = fs.mkdtempSync(path.join(os.tmpdir(), 'taller-')); let srv;
const cli = () => { let ck = ''; return async (m, r, b, h = {}) => { const raw = Buffer.isBuffer(b); const x = await fetch(B + r, { method: m, headers: { 'x-taller': '1', cookie: ck, ...h }, body: b === undefined ? undefined : raw ? b : JSON.stringify(b) }); const s = x.headers.get('set-cookie'); if (s) ck = s.split(';')[0]; const t = await x.text(); let d; try { d = JSON.parse(t); } catch { d = t; } return { c: x.status, d }; }; };
const M = cli(), J = cli(), L = cli(), X = cli(); let o1, o2, o3, ana, luis; const jpg = Buffer.concat([Buffer.from([255, 216, 255, 224]), Buffer.alloc(300)]);
before(async () => { srv = spawn(process.execPath, [path.join(__dirname, 'server.js')], { env: { ...process.env, PORT: P, DIR_DATOS: dir, CODIGO_INICIAL: 'abc', NODE_ENV: 'test' } }); srv.stderr.on('data', d => /Experimental|trace-warn/.test(d) || console.error(String(d))); for (let i = 0; i < 50; i++) { try { await fetch(B + '/yo'); return; } catch { await new Promise(r => setTimeout(r, 100)); } } });
after(() => { srv.kill(); fs.rmSync(dir, { recursive: true, force: true }); });
test('instalación', async () => {
  const d = { usuario: 'jefe', nombre: 'Jefe', clave: 'una-clave-larga' };
  a.equal((await X('POST', '/instalar', { ...d, codigo: 'mal' })).c, 401); a.equal((await M('POST', '/instalar', { ...d, codigo: 'abc' })).c, 200); a.equal((await X('POST', '/instalar', { ...d, codigo: 'abc' })).c, 409);
  a.equal((await M('POST', '/operarios', { usuario: 'ana', nombre: 'Ana', clave: '12345678' })).c, 400);
  for (const [u, p] of [['ana', 'llave-482'], ['luis', 'llave-739']]) a.equal((await M('POST', '/operarios', { usuario: u, nombre: u, clave: p })).c, 200);
  [ana, luis] = (await M('GET', '/operarios')).d.map(x => x.id);
  const o = (n, us) => M('POST', '/ordenes', { numero: n, matricula: '1234 kkk', cliente: 'Cliente X', telefono: '600', piezas: ['capo', 'inventada', 'puerta_del_izq'], operaciones: us.map((u, i) => ({ proceso: i ? 'Pintura' : 'Reparar', detalle: 'Detalle de ' + u, usuario_id: u })) }).then(r => r.d.id);
  o1 = await o('1', [ana]); o2 = await o('2', [luis]); o3 = await o('3', [ana, luis]);
  for (const [n, ops, c] of [['1', [{ proceso: 'Reparar' }], 409], ['8', [], 400], ['8', [{ proceso: 'Reparar', usuario_id: 999 }], 400]]) a.equal((await M('POST', '/ordenes', { numero: n, matricula: 'x', operaciones: ops })).c, c);
  a.deepEqual((await M('GET', '/procesos')).d, ['Desmontaje', 'Reparar', 'Preparación', 'Pintura', 'Montaje', 'Limpieza']);
  a.equal((await J('POST', '/entrar', { usuario: 'Ana', clave: 'llave-482' })).c, 200); a.equal((await L('POST', '/entrar', { usuario: 'luis', clave: 'llave-739' })).c, 200);
});
test('cada operario solo ve lo suyo y sin datos del propietario', async () => {
  const l = (await J('GET', '/ordenes')).d; a.deepEqual(l.map(x => x.id).sort(), [o1, o3]); a.equal(l.find(x => x.id === o3).operaciones.length, 2); a.ok(!JSON.stringify(l).includes('Detalle de ' + luis)); a.deepEqual(l[0].piezas, ['capo', 'puerta_del_izq']); const t = JSON.stringify((await M('GET', '/ordenes')).d); a.ok(!/cliente|telefono/i.test(t));
  a.deepEqual((await J('GET', '/ordenes?entregadas=1')).d.length, 2);
  await L('POST', `/ordenes/${o2}/notas`, { texto: 'n' }); await L('POST', `/ordenes/${o2}/fotos`, jpg); await L('POST', `/ordenes/${o2}/materiales`, { descripcion: 'm', cantidad: '1,5' });
  const d = (await L('GET', `/ordenes/${o2}`)).d, opLuis3 = (await L('GET', `/ordenes/${o3}`)).d.operaciones.find(p => p.mia).id; a.equal(d.materiales[0].cantidad, 1.5);
  for (const [m, r, b] of [['GET', `/ordenes/${o2}`], ...['empezar', 'parar', 'validar'].flatMap(x => [['POST', `/apartados/${d.operaciones[0].id}/${x}`, {}], ['POST', `/apartados/${opLuis3}/${x}`, {}]]), ['POST', `/ordenes/${o2}/notas`, { texto: 'x' }], ['POST', `/ordenes/${o2}/fotos`, jpg], ['POST', `/ordenes/${o2}/materiales`, { descripcion: 'x', cantidad: 1 }], ['GET', `/fotos/${d.fotos[0].id}`], ['DELETE', `/fotos/${d.fotos[0].id}`], ['DELETE', `/notas/${d.notas[0].id}`], ['DELETE', `/materiales/${d.materiales[0].id}`]]) a.equal((await J(m, r, b)).c, 404, m + r);
  a.equal((await L('GET', `/fotos/${d.fotos[0].id}`)).c, 200);
});
test('rutas del maestro cerradas a operarios y a quien no ha entrado', async () => {
  for (const [m, r] of [['GET', '/operarios'], ['POST', '/operarios'], ['PUT', `/operarios/${ana}`], ['POST', '/ordenes'], ['PUT', `/ordenes/${o1}`], ['DELETE', `/ordenes/${o1}`], ['PUT', '/fichajes/1'], ['DELETE', '/fichajes/1'], ['GET', '/copia'], ['GET', '/procesos'], ['PUT', '/procesos'], ['POST', `/ordenes/${o1}/entregar`], ['POST', `/ordenes/${o1}/reabrir`], ['POST', '/apartados/1/reabrir'], ['PUT', '/yo/clave']]) { const b = m === 'GET' ? undefined : {}; a.equal((await J(m, r, b)).c, 403, m + r); a.equal((await X(m, r, b)).c, 401, m + r); }
  a.equal((await X('GET', '/ordenes')).c, 401); a.equal((await M('POST', '/ordenes', {}, { 'x-taller': '0' })).c, 403); a.equal((await M('GET', '/copia')).c, 200);
});
test('apartados: tiempo, validación y control', async () => {
  const est = async id => (await M('GET', `/ordenes/${id}`)).d, A1 = (await est(o1)).operaciones[0].id, [A3, L3] = (await est(o3)).operaciones.map(p => p.id);
  const va = (c, id, x) => c('POST', `/apartados/${id}/${x}`, {});
  await va(J, A1, 'empezar'); a.equal((await est(o1)).estado, 'en_curso');
  await va(J, A3, 'empezar'); a.equal((await est(o1)).estado, 'parada'); await va(L, L3, 'empezar'); a.equal((await est(o3)).abiertos, 2);
  a.equal((await J('GET', `/ordenes/${o3}`)).d.fichajes.length, 1);
  a.equal((await va(J, A3, 'validar')).c, 409); await J('POST', `/ordenes/${o3}/fotos`, jpg); a.equal((await va(J, A3, 'validar')).c, 409); a.equal((await L('POST', `/apartados/${A3}/fotos`, jpg)).c, 404); a.equal((await J('POST', `/apartados/${A3}/fotos`, jpg)).c, 200); a.equal((await va(J, A3, 'validar')).c, 200);
  const fa = (await est(o3)).operaciones[0].fotos[0].id; a.equal((await J('GET', `/fotos/${fa}`)).c, 200); a.equal((await L('GET', `/fotos/${fa}`)).c, 404); a.equal((await L('DELETE', `/fotos/${fa}`)).c, 404); for (const c of [J, M]) a.equal((await c('DELETE', `/fotos/${fa}`)).c, 409);
  let o = await est(o3); a.equal(o.estado, 'en_curso'); a.equal(o.operaciones[0].validador, 'ana'); a.equal((await J('GET', `/ordenes/${o3}`)).d.estado, 'terminada'); a.equal((await L('GET', `/ordenes/${o3}`)).d.estado, 'en_curso');
  a.equal((await va(J, A3, 'empezar')).c, 409); a.equal((await va(J, A3, 'validar')).c, 409); a.equal((await va(J, A3, 'reabrir')).c, 403); a.equal((await M('POST', `/ordenes/${o3}/entregar`)).c, 409);
  a.equal((await M('PUT', `/ordenes/${o3}`, { ...o, operaciones: o.operaciones.slice(1) })).c, 409); a.equal((await est(o3)).operaciones.length, 2);
  a.equal((await M('PUT', `/ordenes/${o1}`, { ...(await est(o1)), operaciones: [{ id: A3, proceso: 'x' }] })).c, 409);
  a.equal((await va(M, L3, 'validar')).c, 409); await L('POST', `/apartados/${L3}/fotos`, jpg); a.equal((await va(L, L3, 'validar')).c, 200); a.equal((await est(o3)).estado, 'terminada'); await va(M, L3, 'reabrir'); a.equal((await est(o3)).estado, 'parada'); await va(M, L3, 'validar'); a.equal((await est(o3)).operaciones[1].validador, 'Jefe');
  const f = (await est(o1)).fichajes[0], t = Date.now(); a.equal((await M('PUT', `/fichajes/${f.id}`, { inicio: t - 3600000, fin: t })).c, 200); a.equal((await est(o1)).operaciones[0].tiempo, 3600000); a.equal((await M('PUT', `/fichajes/${f.id}`, { inicio: t, fin: t - 1 })).c, 400);
  a.equal((await M('POST', `/ordenes/${o3}/entregar`)).c, 200); a.equal((await J('GET', `/ordenes/${o3}`)).c, 404); a.equal((await va(M, A3, 'reabrir')).c, 409); await M('POST', `/ordenes/${o3}/reabrir`); a.equal((await est(o3)).estado, 'terminada');
});
test('fotos de la valoración: solo el maestro las añade, los operarios de la OR las ven', async () => {
  const o = (await M('GET', '/ordenes')).d[0].id, as = (await M('GET', `/ordenes/${o}`)).d.operaciones.map(p => p.usuario_id);
  a.equal((await J('POST', `/ordenes/${o}/valoracion`, jpg)).c, 403); a.equal((await X('POST', `/ordenes/${o}/valoracion`, jpg)).c, 401);
  a.equal((await M('POST', `/ordenes/${o}/valoracion`, jpg)).c, 200);
  const d = (await M('GET', `/ordenes/${o}`)).d; a.equal(d.valoracion.length, 1); a.ok(!d.fotos.some(f => f.id === d.valoracion[0].id));
  const c = as.includes(ana) ? J : L; a.equal((await c('GET', `/fotos/${d.valoracion[0].id}`)).c, 200); a.equal((await c('DELETE', `/fotos/${d.valoracion[0].id}`)).c, 403); a.equal((await M('DELETE', `/fotos/${d.valoracion[0].id}`)).c, 200);
});
test('caché: estáticos con ETag, fotos inmutables y versión en cabecera', async () => {
  const r = await fetch(`http://localhost:${P}/app.js`); await r.text(); const e = r.headers.get('etag'); a.ok(e); a.ok(r.headers.get('x-version'));
  a.equal((await fetch(`http://localhost:${P}/app.js`, { headers: { 'if-none-match': e } })).status, 304);
  a.ok((await M('GET', '/yo')).d.version);
});
test('quitar una OR, desactivar y bloquear', async () => {
  const o = (await M('GET', `/ordenes/${o1}`)).d; await J('POST', `/apartados/${o.operaciones[0].id}/empezar`, {});
  await M('PUT', `/ordenes/${o1}`, { ...o, operaciones: [{ ...o.operaciones[0], usuario_id: luis }] }); a.equal((await J('GET', `/ordenes/${o1}`)).c, 404); a.equal((await M('GET', `/ordenes/${o1}`)).d.estado, 'parada');
  await M('PUT', `/operarios/${ana}`, { activo: false }); a.equal((await J('GET', '/ordenes')).c, 401); a.equal((await J('POST', '/entrar', { usuario: 'ana', clave: 'llave-482' })).c, 401);
  await Promise.all(Array.from({ length: 20 }, () => X('POST', '/entrar', { usuario: 'luis', clave: 'mala-clave' }))); a.equal((await X('POST', '/entrar', { usuario: 'luis', clave: 'llave-739' })).c, 429);
  a.equal((await L('GET', '/ordenes')).c, 200); await M('PUT', `/operarios/${luis}`, { clave: 'llave-551' }); a.equal((await L('GET', '/ordenes')).c, 401); a.equal((await X('POST', '/entrar', { usuario: 'luis', clave: 'llave-551' })).c, 200);
  a.equal((await M('DELETE', `/ordenes/${o2}`)).c, 200); await M('DELETE', `/ordenes/${o3}`); a.equal(fs.readdirSync(path.join(dir, 'fotos')).length, 0);
});
