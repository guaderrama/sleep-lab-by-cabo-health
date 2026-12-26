'use strict';
// "Vibroacústica" with the private collection: password, playing from the server, copies for offline.
const test = require('node:test');
const assert = require('node:assert/strict');
const { chromium } = require('playwright');
const { start, fakeEnv } = require('../helpers/server');
const wav = require('../helpers/wav');

const PASS = 'una clave larga';
const SONGS = () => ({
  'vts-sleep-2': { name: 'VTS-Sleep-2.mp3', type: 'audio/wav', body: wav(40) },
  'vts-sleep-3': { name: 'VTS-Sleep-3.mp3', type: 'audio/wav', body: wav(40, 50) },
  weightless: { name: 'Weightless Part 1.flac', type: 'audio/wav', body: wav(30, 80) }
});
let browser;
test.before(async () => { browser = await chromium.launch(); });
test.after(async () => { await browser.close(); });

async function open(t, opts = {}) {
  const cloud = { env: fakeEnv(SONGS(), opts.env), log: [], down: false, cut: false };
  const server = await start(cloud);
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, locale: opts.locale || 'es-MX', serviceWorkers: opts.sw ? 'allow' : 'block' });
  t.after(async () => { await ctx.close(); await server.close(); });
  const page = await ctx.newPage(), errors = [];
  await page.addInitScript(() => { const make = document.createElement; document.createElement = function (tag, ...r) { const el = make.call(this, tag, ...r); if (tag === 'audio') window.testAudio = el; return el; }; });
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('dialog', (d) => d.accept());
  await page.goto(server.url + '/#vibro', { waitUntil: 'load' });
  await ready(page);
  return { cloud, ctx, page, errors, server };
}
const state = (page) => page.evaluate(() => window.VibroApp.getState());
const until = (page, fn, arg, timeout = 15000) => page.waitForFunction(fn, arg, { timeout });
const ready = (page) => until(page, () => { const s = window.VibroApp.getState(); return s.ready && s.cloud.state !== 'unknown' && !s.cloud.checking; });
const cloudIs = (page, s) => until(page, (x) => window.VibroApp.getState().cloud.state === x, s);
const playing = (page, id) => until(page, (i) => { const s = window.VibroApp.getState(); return s.playing && s.id === i && s.time > 0; }, id);
const toastSays = (page, re) => until(page, (r) => new RegExp(r).test((document.getElementById('sl-toast') || {}).textContent), re.source);
async function enter(page, password = PASS) {
  await page.fill('#vb-pass', password);
  await page.click('#vb-enter');
}

test('the songs stay closed until the password is typed, and then they play over the internet', async (t) => {
  const { page, errors, cloud } = await open(t);
  assert.equal((await state(page)).cloud.state, 'locked');
  assert.equal(await page.locator('.vb-play:not(.vb-add)').count(), 0);
  assert.equal(await page.getAttribute('#vb-pass', 'type'), 'password');
  await enter(page, 'otra cosa');
  await until(page, () => /Esa no es la contraseña/.test(document.getElementById('vb-login-error').textContent));
  assert.equal(await page.evaluate(() => document.activeElement.id), 'vb-pass');
  assert.equal(await page.inputValue('#vb-pass'), 'otra cosa', 'what was typed stays, to correct it');
  await page.click('#vb-pass-show');
  assert.deepEqual([await page.getAttribute('#vb-pass', 'type'), (await page.textContent('#vb-pass-show')).trim()], ['text', 'Ocultar']);
  await page.fill('#vb-pass', PASS);
  await page.press('#vb-pass', 'Enter');
  await cloudIs(page, 'open');
  assert.equal(await page.locator('#vb-pass').count(), 0);
  assert.match(await page.textContent('#vb-root'), /3 canciones listas para tocar/);
  assert.equal(await page.locator('.vb-play:not(.vb-add)').count(), 3);
  await page.click('#vb-play-vts-sleep-2');
  await playing(page, 'vts-sleep-2');
  const s = await state(page);
  assert.deepEqual([s.online, Math.round(s.duration)], [true, 40]);
  assert.ok(cloud.log.some((l) => l === 'GET /api/music/songs/vts-sleep-2 206'), 'asked in pieces: ' + cloud.log.join(' | '));
  const kept = await page.evaluate(() => JSON.stringify(Object.assign({}, localStorage)) + document.cookie + location.href);
  assert.ok(!kept.includes(PASS) && !kept.includes('sl_music'), 'neither the password nor the session is within reach of a page');
  await page.reload({ waitUntil: 'load' });
  await ready(page);
  assert.equal((await state(page)).cloud.state, 'open', 'it is not asked again');
  assert.deepEqual(errors, []);
});

test('too many tries, and no connection, are explained', async (t) => {
  const { page, cloud } = await open(t);
  for (let i = 0; i < 7; i++) {
    await enter(page, 'mala ' + i);
    await until(page, () => !document.getElementById('vb-enter').disabled && document.getElementById('vb-login-error').textContent);
  }
  assert.match(await page.textContent('#vb-login-error'), /Espera un minuto/);
  cloud.down = true;
  await enter(page);
  await until(page, () => /No pudimos conectar/.test(document.getElementById('vb-login-error').textContent));
});

test('a song kept on the phone plays without connection, and removing it leaves the online one', async (t) => {
  const { page, cloud, errors } = await open(t);
  await enter(page); await cloudIs(page, 'open');
  await page.click('#vb-more-vts-sleep-2');
  assert.match(await page.textContent('#vb-keep-vts-sleep-2'), /Guardar en este teléfono \(\d/);
  await page.click('#vb-keep-vts-sleep-2');
  await toastSays(page, /ya suena sin internet/);
  assert.equal(await page.locator('#vb-keep-vts-sleep-2').count(), 0);
  assert.match(await page.textContent('#vb-kept'), /1 guardada en este teléfono/);
  cloud.down = true;
  await page.reload({ waitUntil: 'load' });
  await ready(page);
  const s = await state(page);
  assert.deepEqual([s.cloud.state, s.cloud.songs.length, s.songs.map((x) => x.id)], ['offline', 3, ['vts-sleep-2']]);
  assert.match(await page.textContent('#vb-root'), /No pudimos conectar con tu música/);
  await page.click('#vb-play-vts-sleep-2');
  await playing(page, 'vts-sleep-2');
  assert.equal((await state(page)).online, false);
  cloud.down = false;
  await page.click('#vb-again');
  await cloudIs(page, 'open');
  await page.click('#vb-more-vts-sleep-2');
  await page.click('[data-vb="remove"][data-arg="vts-sleep-2"]');
  await until(page, () => window.VibroApp.getState().songs.length === 0);
  assert.equal(await page.locator('#vb-play-vts-sleep-2:not(.vb-add)').count(), 1);
  assert.deepEqual(errors, []);
});

test('when the internet is cut off the song goes on from the same point', async (t) => {
  const { page } = await open(t);
  await enter(page); await cloudIs(page, 'open');
  await page.click('#vb-play-weightless'); await playing(page, 'weightless');
  await page.evaluate(() => { const a = window.testAudio; a.currentTime = 20; a.dispatchEvent(new Event('error')); }); // what a phone reports when the data stops
  await page.evaluate(() => new Promise((r) => window.testAudio.addEventListener('emptied', r, { once: true })));
  await until(page, () => window.VibroApp.getState().time > 20.2);
  const s = await state(page);
  assert.deepEqual([s.id, s.playing], ['weightless', true]);
  assert.ok(s.time < 26, 'not from the beginning, nor far ahead: ' + s.time);
});

test('without connection it keeps trying, says so, and plays when it comes back', async (t) => {
  const { page, cloud } = await open(t);
  await enter(page); await cloudIs(page, 'open');
  cloud.cut = true;
  await page.click('#vb-play-weightless');
  await toastSays(page, /Se cortó el internet/);
  cloud.cut = false;
  await playing(page, 'weightless');
  assert.equal(await page.locator('#sl-toast.on').count(), 0, 'the notice goes away');
});

test('a pause while the connection is lost is respected', async (t) => {
  const { page, cloud } = await open(t);
  await enter(page); await cloudIs(page, 'open');
  await page.click('#vb-play-weightless'); await playing(page, 'weightless');
  cloud.cut = true;
  await page.evaluate(() => window.testAudio.dispatchEvent(new Event('error')));
  await page.click('#vb-bar-toggle');
  cloud.cut = false;
  await page.waitForTimeout(2500);
  assert.equal((await state(page)).playing, false);
  await page.click('#vb-bar-toggle');
  await playing(page, 'weightless');
});

test('a session that ended asks for the password again', async (t) => {
  const { page, cloud } = await open(t);
  await enter(page); await cloudIs(page, 'open');
  cloud.env = fakeEnv(SONGS(), { MUSIC_PASSWORD: 'la clave nueva' });
  await page.click('#vb-play-vts-sleep-3');
  await cloudIs(page, 'locked');
  await toastSays(page, /Escribe otra vez la contraseña/);
  assert.equal(await page.locator('#vb-bar').isHidden(), true);
  await enter(page, 'la clave nueva'); await cloudIs(page, 'open');
  await page.click('#vb-play-vts-sleep-3'); await playing(page, 'vts-sleep-3');
});

test('closing the music on a phone: it asks for the password, and keeps what was kept', async (t) => {
  const { page, server, errors } = await open(t);
  await enter(page); await cloudIs(page, 'open');
  await page.click('#vb-more-weightless'); await page.click('#vb-keep-weightless');
  await toastSays(page, /ya suena sin internet/);
  await page.click('#vb-play-vts-sleep-2'); await playing(page, 'vts-sleep-2');
  await page.click('#vb-exit');
  await cloudIs(page, 'locked');
  assert.equal((await state(page)).id, null, 'the online song stops');
  assert.deepEqual((await state(page)).songs.map((x) => x.id), ['weightless']);
  assert.equal(await page.evaluate((u) => fetch(u + '/api/music/songs').then((r) => r.status), server.url), 401);
  assert.equal(await page.evaluate(() => localStorage.getItem('sleepLabVibroNube')), null);
  await page.click('#vb-play-weightless'); await playing(page, 'weightless');
  assert.deepEqual(errors, []);
});

test('a copy that is cut off halfway, or that does not fit, is not listed as kept', async (t) => {
  const { page, cloud } = await open(t);
  await enter(page); await cloudIs(page, 'open');
  await page.click('#vb-more-weightless');
  cloud.cut = true;
  await page.click('#vb-keep-weightless');
  await toastSays(page, /se cortó el internet/);
  cloud.cut = false;
  await page.evaluate(() => { IDBDatabase.prototype.transaction = function () { throw new DOMException('full', 'QuotaExceededError'); }; });
  await page.click('#vb-keep-weightless');
  await toastSays(page, /falta espacio/);
  assert.deepEqual((await state(page)).songs, []);
  assert.equal(await page.locator('#vb-keep-weightless').isEnabled(), true);
});

test('without a password set on the server, or on another host, the area works with own files', async (t) => {
  const { page } = await open(t, { env: { MUSIC_PASSWORD: '' } });
  assert.equal((await state(page)).cloud.state, 'none');
  assert.equal(await page.locator('#vb-pass').count(), 0);
  assert.equal(await page.locator('#vb-load').count(), 1);
});

test('the service worker keeps no private song nor list', async (t) => {
  const { page } = await open(t, { sw: true });
  await page.evaluate(() => navigator.serviceWorker.ready);
  await page.reload({ waitUntil: 'load' }); await ready(page);
  await until(page, () => !!navigator.serviceWorker.controller);
  await enter(page); await cloudIs(page, 'open');
  await page.click('#vb-play-vts-sleep-2'); await playing(page, 'vts-sleep-2');
  const stored = await page.evaluate(async () => { const out = []; for (const k of await caches.keys()) for (const r of await (await caches.open(k)).keys()) out.push(new URL(r.url).pathname); return out; });
  assert.ok(stored.includes('/js/vibro-app.js'));
  assert.deepEqual(stored.filter((u) => u.startsWith('/api/')), []);
});

test('in English, and at 320 px, the password form fits', async (t) => {
  const { page } = await open(t, { locale: 'en-US' });
  await page.setViewportSize({ width: 320, height: 640 });
  assert.match(await page.textContent('#vb-login'), /Music password[\s\S]*Enter/);
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= 320), true);
  await enter(page, 'nope');
  await until(page, () => /That is not the password/.test(document.getElementById('vb-login-error').textContent));
});
