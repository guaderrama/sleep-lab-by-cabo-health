'use strict';
// Minimal static server for the end-to-end tests (serves the repository root). With `cloud` it also
// answers /api/ with the real Worker code over a pretend private bucket; without it, any address
// gets the app shell, like a host that has no server code.
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.resolve(__dirname, '..', '..');
const TYPES = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.json': 'application/json', '.png': 'image/png', '.svg': 'image/svg+xml', '.woff2': 'font/woff2', '.md': 'text/plain'
};

// The part of an R2 bucket that the Worker uses. songs: { id: { name, type, body: Buffer } }
function fakeBucket(songs) {
  const info = (key, s) => ({ key, size: s.body.length, httpEtag: '"' + key + s.body.length + '"', httpMetadata: { contentType: s.type }, customMetadata: { name: encodeURIComponent(s.name) } });
  const find = (key) => songs[key.replace('songs/', '')];
  return {
    list: async ({ prefix }) => ({ objects: Object.keys(songs).map((id) => info(prefix + id, songs[id])), truncated: false }),
    head: async (key) => (find(key) ? info(key, find(key)) : null),
    get: async (key, o) => { const s = find(key), r = o && o.range; return s ? { ...info(key, s), body: r ? s.body.subarray(r.offset, r.offset + r.length) : s.body } : null; }
  };
}
function fakeEnv(songs, extra) {
  const limiter = (max) => { const n = {}; return { limit: async ({ key }) => ({ success: (n[key] = (n[key] || 0) + 1) <= max }) }; };
  return { MUSIC: fakeBucket(songs), MUSIC_PASSWORD: 'una clave larga', SESSION_KEY: 'k'.repeat(48), LOGIN_VISITOR: limiter(6), LOGIN_TOTAL: limiter(40), ...extra };
}
async function answer(cloud, req, res) {
  if (cloud.down || (cloud.cut && /songs\/./.test(req.url)) || (cloud.noList && /songs$/.test(req.url))) { req.socket.destroy(); return; } // no connection
  if (cloud.hang && /songs\/./.test(req.url)) return; // connected, but nothing arrives
  if (cloud.broken) { res.writeHead(503, { 'Content-Type': 'text/html' }); res.end('<h1>Error 1105</h1>'); return; } // an error page of the host itself
  const chunks = [];
  for await (const c of req) chunks.push(c);
  const { default: worker } = await import('../../worker/index.mjs');
  const request = new Request('http://' + req.headers.host + req.url, { method: req.method, headers: req.headers, body: chunks.length ? Buffer.concat(chunks) : undefined });
  const response = await worker.fetch(request, cloud.env);
  cloud.log.push(req.method + ' ' + req.url + ' ' + response.status);
  res.writeHead(response.status, Object.fromEntries(response.headers));
  res.end(Buffer.from(await response.arrayBuffer()));
}

function start(cloud) {
  const server = http.createServer((req, res) => {
    if (cloud && req.url.startsWith('/api/')) { answer(cloud, req, res).catch((e) => { console.error(e); res.destroy(); }); return; }
    const urlPath = decodeURIComponent(new URL(req.url, 'http://localhost').pathname);
    let file = path.join(ROOT, urlPath === '/' ? 'index.html' : urlPath);
    if (!file.startsWith(ROOT)) { res.writeHead(403); res.end(); return; }
    // Like the Vercel rewrite: unknown paths get the app shell
    if (!fs.existsSync(file) || fs.statSync(file).isDirectory()) file = path.join(ROOT, 'index.html');
    res.writeHead(200, { 'Content-Type': TYPES[path.extname(file)] || 'application/octet-stream', 'Cache-Control': 'no-store' });
    fs.createReadStream(file).pipe(res);
  });
  return new Promise((resolve) => server.listen(0, '127.0.0.1', () => {
    resolve({ url: 'http://127.0.0.1:' + server.address().port, close: () => new Promise((r) => server.close(r)) });
  }));
}

module.exports = { start, fakeEnv, ROOT };
