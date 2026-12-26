/*
 * SLEEP_LAB on Cloudflare. The app itself is static and served from ASSETS without running this
 * code; only /api/* gets here. It keeps the owner's songs behind a password: they live in a
 * private R2 bucket (MUSIC) with no public address, and leave it only through this file.
 *
 * Secrets, never in the repository:
 *   MUSIC_PASSWORD  chosen by the owner in the Cloudflare dashboard (8 characters or more;
 *                   the longer, the harder to guess)
 *   SESSION_KEY     random; signs the session cookie
 */
const COOKIE = 'sl_music';
const SESSION_DAYS = 180;
const MIN_PASSWORD = 8;
const PREFIX = 'songs/';
const ID = /^[a-z0-9-]{1,60}$/; // a file stored under any other name is not a song of the app

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (!url.pathname.startsWith('/api/')) return env.ASSETS.fetch(request);
    try {
      return await api(request, env, url);
    } catch (e) {
      console.error('api', url.pathname, e && e.message);
      return json({ error: 'server' }, 500);
    }
  }
};

async function api(request, env, url) {
  const method = request.method;
  const missing = whatIsMissing(env);
  if (missing) return json({ error: missing }, 503);

  if (url.pathname === '/api/music/session') {
    // Changes the cookie: only this site's own pages may ask for it
    if (request.headers.get('Origin') !== url.origin) return json({ error: 'origin' }, 403);
    if (method === 'POST') return login(request, env);
    if (method === 'DELETE') return json({ ok: true }, 200, { 'Set-Cookie': cookie('', 0) });
    return json({ error: 'method' }, 405, { Allow: 'POST, DELETE' });
  }

  const song = url.pathname.startsWith('/api/music/songs/') ? url.pathname.slice('/api/music/songs/'.length) : null;
  if (song === null ? url.pathname !== '/api/music/songs' : !ID.test(song)) return json({ error: 'not-found' }, 404);
  if (method !== 'GET' && method !== 'HEAD') return json({ error: 'method' }, 405, { Allow: 'GET, HEAD' });
  if (!(await hasSession(request, env))) return json({ error: 'locked' }, 401);
  return song ? sendSong(request, env, PREFIX + song) : listSongs(env);
}

// =====================================================================
// Password and session
// =====================================================================
function whatIsMissing(env) {
  if (!env.MUSIC_PASSWORD || !env.SESSION_KEY || env.SESSION_KEY.length < 32) return 'not-configured';
  return env.MUSIC_PASSWORD.length < MIN_PASSWORD ? 'password-too-short' : '';
}

async function login(request, env) {
  // Per visitor and for everyone together. Cloudflare counts these per location and only roughly, so
  // they slow guessing down; what makes it hopeless is a long password, which is up to the owner.
  const ip = request.headers.get('CF-Connecting-IP') || 'unknown';
  const allowed = (await env.LOGIN_VISITOR.limit({ key: ip })).success && (await env.LOGIN_TOTAL.limit({ key: 'all' })).success;
  if (!allowed) return json({ error: 'wait' }, 429, { 'Retry-After': '60' });

  let password = null;
  try { password = JSON.parse((await request.text()).slice(0, 2000)).password; } catch (e) { /* not ours */ }
  if (typeof password !== 'string' || !password) return json({ error: 'wrong' }, 401);
  // Signing one and verifying with the other compares them in constant time
  const key = await hmacKey(env.SESSION_KEY);
  const expected = await crypto.subtle.sign('HMAC', key, bytes(env.MUSIC_PASSWORD));
  if (!(await crypto.subtle.verify('HMAC', key, expected, bytes(password)))) return json({ error: 'wrong' }, 401);

  const expires = String(Date.now() + SESSION_DAYS * 86400000);
  const signature = await crypto.subtle.sign('HMAC', await sessionKey(env), bytes(expires));
  return json({ ok: true }, 200, { 'Set-Cookie': cookie(expires + '.' + hex(signature), SESSION_DAYS * 86400) });
}

async function hasSession(request, env) {
  const found = (request.headers.get('Cookie') || '').split(';').map((c) => c.trim()).find((c) => c.startsWith(COOKIE + '='));
  const parts = /^(\d{13})\.([0-9a-f]{64})$/.exec(found ? found.slice(COOKIE.length + 1) : '');
  if (!parts || Number(parts[1]) < Date.now()) return false;
  const signature = Uint8Array.from(parts[2].match(/../g), (h) => parseInt(h, 16));
  return crypto.subtle.verify('HMAC', await sessionKey(env), signature, bytes(parts[1]));
}

// The password is part of the key: changing it closes every open session
function sessionKey(env) { return hmacKey('session\n' + env.SESSION_KEY + '\n' + env.MUSIC_PASSWORD); }
function hmacKey(text) { return crypto.subtle.importKey('raw', bytes(text), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign', 'verify']); }
function bytes(text) { return new TextEncoder().encode(text); }
function hex(buffer) { return [...new Uint8Array(buffer)].map((b) => b.toString(16).padStart(2, '0')).join(''); }
function cookie(value, seconds) { return COOKIE + '=' + value + '; Path=/api/music; Max-Age=' + seconds + '; HttpOnly; Secure; SameSite=Strict'; }

// =====================================================================
// Songs
// =====================================================================
async function listSongs(env) {
  const songs = [];
  let cursor;
  do {
    const page = await env.MUSIC.list({ prefix: PREFIX, cursor, include: ['httpMetadata', 'customMetadata'] });
    for (const o of page.objects) {
      const id = o.key.slice(PREFIX.length);
      if (!ID.test(id)) continue;
      songs.push({ id, name: fileName(o, id), size: o.size, type: (o.httpMetadata && o.httpMetadata.contentType) || 'audio/mpeg' });
    }
    cursor = page.truncated ? page.cursor : null;
  } while (cursor);
  return json({ songs });
}
function fileName(object, id) {
  try { return decodeURIComponent((object.customMetadata && object.customMetadata.name) || id); } catch (e) { return id; }
}

// Phones ask for audio in pieces (Range), and to jump to a point in the song
async function sendSong(request, env, key) {
  const info = await env.MUSIC.head(key);
  if (!info) return json({ error: 'not-found' }, 404);
  const headers = {
    'Content-Type': (info.httpMetadata && info.httpMetadata.contentType) || 'audio/mpeg',
    'Accept-Ranges': 'bytes', 'ETag': info.httpEtag,
    // Only this person's browser may keep a copy, never a shared cache
    'Cache-Control': 'private, max-age=86400', 'Vary': 'Cookie',
    'X-Content-Type-Options': 'nosniff', 'Cross-Origin-Resource-Policy': 'same-origin'
  };
  // If-Range: "this piece, if the file is still the same one; if not, all of it"
  const ifRange = request.headers.get('If-Range');
  const range = ifRange && ifRange !== info.httpEtag ? null : readRange(request.headers.get('Range'), info.size);
  if (range === 'invalid') return new Response(null, { status: 416, headers: { ...headers, 'Content-Range': 'bytes */' + info.size } });
  if (range) headers['Content-Range'] = 'bytes ' + range.offset + '-' + (range.offset + range.length - 1) + '/' + info.size;
  headers['Content-Length'] = String(range ? range.length : info.size);
  const status = range ? 206 : 200;
  if (request.method === 'HEAD') return new Response(null, { status, headers });
  const object = await env.MUSIC.get(key, range ? { range } : undefined);
  if (!object) return json({ error: 'not-found' }, 404);
  return new Response(object.body, { status, headers });
}

// null: send everything. Several ranges at once are not worth supporting: also everything.
export function readRange(header, size) {
  const m = /^bytes=(\d*)-(\d*)$/.exec((header || '').trim());
  if (!m || (!m[1] && !m[2])) return null;
  if (!m[1]) { // the last N bytes
    const length = Math.min(Number(m[2]), size);
    return length ? { offset: size - length, length } : 'invalid';
  }
  const offset = Number(m[1]), end = m[2] ? Math.min(Number(m[2]), size - 1) : size - 1;
  if (m[2] && Number(m[2]) < offset) return null;
  return offset < size ? { offset, length: end - offset + 1 } : 'invalid';
}

function json(body, status = 200, headers = {}) {
  return new Response(JSON.stringify(body), {
    status, headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff', ...headers }
  });
}
