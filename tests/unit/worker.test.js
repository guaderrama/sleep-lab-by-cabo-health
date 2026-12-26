'use strict';
// The server code that keeps the private songs behind a password (worker/index.mjs).
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { execFileSync } = require('node:child_process');
const { fakeEnv, ROOT } = require('../helpers/server');

const SITE = 'https://app.example';
const BODY = Buffer.from(Array.from({ length: 1000 }, (_, i) => i % 251));
const songs = { integration: { name: 'Integration – Ñandú.flac', type: 'audio/flac', body: BODY } };
let worker, readRange;
test.before(async () => { ({ default: worker, readRange } = await import('../../worker/index.mjs')); });

const call = (env, url, init = {}) => worker.fetch(new Request(SITE + url, init), env);
const signIn = (env, password, headers = {}) => call(env, '/api/music/session', { method: 'POST', headers: { Origin: SITE, ...headers }, body: JSON.stringify({ password }) });
async function session(env) {
  const res = await signIn(env, 'una clave larga');
  assert.equal(res.status, 200);
  return { Cookie: res.headers.get('set-cookie').split(';')[0] };
}

test('without the password nothing comes out: not the list, not a song, not whether it exists', async () => {
  const env = fakeEnv(songs);
  for (const url of ['/api/music/songs', '/api/music/songs/integration', '/api/music/songs/no-existe']) {
    for (const method of ['GET', 'HEAD']) assert.equal((await call(env, url, { method })).status, 401, method + ' ' + url);
  }
  const res = await call(env, '/api/music/songs');
  assert.deepEqual(await res.json(), { error: 'locked' });
  assert.equal(res.headers.get('cache-control'), 'no-store');
});

test('the password opens a session kept in a cookie that pages cannot read', async () => {
  const env = fakeEnv(songs);
  const res = await signIn(env, 'una clave larga');
  assert.match(res.headers.get('set-cookie'), /^sl_music=\d{13}\.[0-9a-f]{64}; Path=\/api\/music; Max-Age=15552000; HttpOnly; Secure; SameSite=Strict$/);
  const list = await call(env, '/api/music/songs', { headers: await session(env) });
  assert.deepEqual(await list.json(), { songs: [{ id: 'integration', name: 'Integration – Ñandú.flac', size: 1000, type: 'audio/flac' }] });
  const out = await call(env, '/api/music/session', { method: 'DELETE', headers: { Origin: SITE } });
  assert.match(out.headers.get('set-cookie'), /^sl_music=; .*Max-Age=0/);
});

test('a file stored under a name that is not a song id is not offered', async () => {
  const env = fakeEnv({ ...songs, 'Mi Cancion Nueva.mp3': songs.integration, '': songs.integration });
  const list = await (await call(env, '/api/music/songs', { headers: await session(env) })).json();
  assert.deepEqual(list.songs.map((s) => s.id), ['integration']);
});

test('wrong passwords are refused and, after a few in a row, made to wait', async () => {
  const env = fakeEnv(songs);
  const tries = ['', 'una clave larg', 'una clave larga ', 'UNA CLAVE LARGA', { a: 1 }];
  for (const p of tries) { const res = await signIn(env, p); assert.deepEqual([res.status, res.headers.get('set-cookie')], [401, null]); }
  assert.equal((await call(env, '/api/music/session', { method: 'POST', headers: { Origin: SITE }, body: 'no es json' })).status, 401);
  const res = await signIn(env, 'una clave larga');
  assert.deepEqual([res.status, res.headers.get('retry-after')], [429, '60'], 'even the right one waits');
  assert.equal((await signIn(env, 'una clave larga', { 'CF-Connecting-IP': '203.0.113.9' })).status, 200, 'another visitor is not affected');
  let last;
  for (let i = 0; i < 45; i++) last = await signIn(env, 'x', { 'CF-Connecting-IP': '198.51.100.' + i });
  assert.equal(last.status, 429, 'changing address does not give endless tries');
});

test('forged, altered or expired sessions are refused, and a new password closes the old ones', async () => {
  const env = fakeEnv(songs), good = (await session(env)).Cookie, [time, sign] = good.slice('sl_music='.length).split('.');
  const status = async (cookie, e = env) => (await call(e, '/api/music/songs', { headers: { Cookie: cookie } })).status;
  assert.equal(await status('otra=1; ' + good + '; mas=2'), 200);
  const bad = ['sl_music=', 'sl_music=' + time, 'sl_music=' + (Number(time) + 1) + '.' + sign, 'sl_music=' + time + '.' + 'a'.repeat(64), 'x' + good, 'sl_music=' + time + '.' + sign.toUpperCase()];
  for (const c of bad) assert.equal(await status(c), 401, c);
  assert.equal(await status(good, fakeEnv(songs, { MUSIC_PASSWORD: 'otra clave larga' })), 401);
  assert.equal(await status(good, fakeEnv(songs, { SESSION_KEY: 'z'.repeat(48) })), 401);
  const now = Date.now;
  try { Date.now = () => now() + 181 * 86400000; assert.equal(await status(good), 401, 'it ends after 180 days'); } finally { Date.now = now; }
});

test('without a password set, or with a short one, it stays closed', async () => {
  for (const [extra, error] of [[{ MUSIC_PASSWORD: undefined }, 'not-configured'], [{ MUSIC_PASSWORD: 'trece-letras-' }, 'password-too-short'], [{ SESSION_KEY: undefined }, 'not-configured'], [{ SESSION_KEY: 'corta' }, 'not-configured']]) {
    const env = fakeEnv(songs, extra);
    for (const res of [await call(env, '/api/music/songs'), await signIn(env, 'trece-letras-'), await signIn(env, 'undefined')]) assert.deepEqual([res.status, await res.json()], [503, { error }]);
  }
});

test('other sites cannot open or close a session, and other methods and addresses are refused', async () => {
  const env = fakeEnv(songs), headers = await session(env);
  for (const Origin of ['https://evil.example', 'null']) assert.equal((await signIn(env, 'una clave larga', { Origin })).status, 403);
  assert.equal((await call(env, '/api/music/session', { method: 'DELETE' })).status, 403, 'no origin at all');
  assert.equal((await call(env, '/api/music/session', { headers: { Origin: SITE } })).status, 405);
  assert.equal((await call(env, '/api/music/songs/integration', { method: 'PUT', headers, body: 'x' })).status, 405);
  for (const url of ['/api/', '/api/music/songs/', '/api/music/songs/../secreto', '/api/music/songs/a%2Fb', '/api/music/songs/_tmp', '/api/music/songs/no-existe']) assert.equal((await call(env, url, { headers })).status, 404, url);
});

test('a song is sent whole or in the piece the phone asks for', async () => {
  const env = fakeEnv(songs), auth = await session(env);
  const get = async (range, more) => {
    const res = await call(env, '/api/music/songs/integration', { headers: { ...auth, ...(range && { Range: range }), ...more } });
    return [res.status, res.headers.get('content-range'), res.headers.get('content-length'), Buffer.from(await res.arrayBuffer()), res];
  };
  const [status, range, length, body, res] = await get();
  assert.deepEqual([status, range, length], [200, null, '1000']);
  assert.ok(body.equals(BODY));
  assert.deepEqual(['content-type', 'accept-ranges', 'cache-control', 'cross-origin-resource-policy'].map((h) => res.headers.get(h)), ['audio/flac', 'bytes', 'private, max-age=86400', 'same-origin']);
  for (const [ask, from, to] of [['bytes=0-1', 0, 1], ['bytes=0-', 0, 999], ['bytes=990-', 990, 999], ['bytes=-5', 995, 999], ['bytes=990-5000', 990, 999], ['bytes=-5000', 0, 999]]) {
    const r = await get(ask);
    assert.deepEqual(r.slice(0, 3), [206, `bytes ${from}-${to}/1000`, String(to - from + 1)], ask);
    assert.ok(r[3].equals(BODY.subarray(from, to + 1)), ask);
  }
  assert.deepEqual((await get('bytes=1000-')).slice(0, 2), [416, 'bytes */1000']);
  for (const odd of ['bytes=5-1', 'bytes=-', 'bytes=0-1,5-6', 'items=0-1']) assert.equal((await get(odd))[0], 200, odd);
  const etag = res.headers.get('etag');
  assert.equal((await get('bytes=0-1', { 'If-Range': etag }))[0], 206);
  assert.equal((await get('bytes=0-1', { 'If-Range': '"otra"' }))[0], 200, 'the file changed: all of it again');
  const head = await call(env, '/api/music/songs/integration', { method: 'HEAD', headers: auth });
  assert.deepEqual([head.status, head.headers.get('content-length'), (await head.arrayBuffer()).byteLength], [200, '1000', 0]);
  assert.deepEqual(readRange('bytes=-0', 10), 'invalid');
});

test('the published copy has every file the app stores for offline use, and nothing private', () => {
  execFileSync(process.execPath, [path.join(ROOT, 'scripts', 'build-site.js')]);
  const dist = path.join(ROOT, 'dist'), sw = fs.readFileSync(path.join(ROOT, 'sw.js'), 'utf8');
  const wanted = [...sw.slice(sw.indexOf('PRECACHE_ASSETS'), sw.indexOf('];')).matchAll(/'(\/[^']+)'/g)].map((m) => m[1]);
  assert.ok(wanted.length > 10);
  for (const f of wanted) assert.ok(fs.existsSync(path.join(dist, f)), f);
  for (const m of fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8').matchAll(/(?:src|href)="\/([^"/][^"]*)"/g)) assert.ok(fs.existsSync(path.join(dist, m[1].split(/[?#]/)[0])), m[1]);
  assert.deepEqual(['worker', 'tests', 'wrangler.jsonc', '.dev.vars', 'package.json', 'node_modules'].filter((f) => fs.existsSync(path.join(dist, f))), []);
});
