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
  const cloud = { env: fakeEnv(SONGS(), opts.env), log: [], down: false, cut: false, hang: false, noList: false, broken: false };
  const server = await start(cloud);
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, locale: opts.locale || 'es-MX', serviceWorkers: opts.sw ? 'allow' : 'block' });
  t.after(async () => { await ctx.close(); await server.close(); });
  const page = await ctx.newPage(), errors = [];
  await page.addInitScript(() => { const make = document.createElement; document.createElement = function (tag, ...r) { const el = make.call(this, tag, ...r); if (tag === 'audio') window.testAudio = el; return el; }; });
  // Waits between tries ten times shorter, a clock that can jump ahead, and the lock-screen buttons
  if (opts.fast) await page.addInitScript(() => { const wait = window.setTimeout; window.setTimeout = (f, ms, ...r) => wait(f, [1000, 4000, 10000, 20000].includes(ms) ? ms / 10 : ms, ...r); });
  await page.addInitScript(() => {
    const now = Date.now; window.testSkip = 0; Date.now = () => now() + window.testSkip;
    window.testButtons = {}; const set = MediaSession.prototype.setActionHandler;
    MediaSession.prototype.setActionHandler = function (a, f) { window.testButtons[a] = f; return set.call(this, a, f); };
  });
  const asked = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('dialog', (d) => { asked.push(d.message()); d.accept(); });
  await page.goto(server.url + '/#vibro', { waitUntil: 'load' });
  await ready(page);
  return { cloud, ctx, page, errors, server, asked };
}
const state = (page) => page.evaluate(() => window.VibroApp.getState());
const until = (page, fn, arg, timeout = 15000) => page.waitForFunction(fn, arg, { timeout });
const ready = (page) => until(page, () => { const s = window.VibroApp.getState(); return s.ready && s.cloud.state !== 'unknown' && !s.cloud.checking; });
const cloudIs = (page, s) => until(page, (x) => window.VibroApp.getState().cloud.state === x, s);
const playing = (page, id) => until(page, (i) => { const s = window.VibroApp.getState(); return s.playing && s.id === i && s.time > 0; }, id);
const toastSays = (page, re) => until(page, (r) => new RegExp(r).test((document.getElementById('sl-toast') || {}).textContent), re.source);
async function keep(page, id) {
  await page.click('#vb-more-' + id);
  await page.click('#vb-keep-' + id);
  await until(page, (i) => window.VibroApp.getState().songs.some((s) => s.id === i), id);
}
// A real cut: refused in the browser, because the server never hears about what the browser had stored
const SONG = '**/api/music/songs/*', LIST = '**/api/music/songs';
const noSongs = (page) => page.route(SONG, (r) => r.abort());
const noList = (page) => page.route(LIST, (r) => r.abort());
async function cutAt(page, second) {
  await noSongs(page);
  await page.evaluate((at) => { const a = window.testAudio; a.currentTime = at; a.dispatchEvent(new Event('error')); }, second);
  await until(page, () => window.testAudio.error); // what was stored is gone too: now it is silent
}
const notice = (page) => page.evaluate(() => { const el = document.getElementById('sl-toast'); return el && el.classList.contains('on') ? el.textContent : ''; });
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

test('with the collection closed, only the password is asked for: loading files waits inside its fold', async (t) => {
  const { page } = await open(t);
  assert.match(await page.textContent('#vb-login'), /Contraseña de la música/);
  assert.equal(await page.locator('#vb-load').isVisible(), false);
  assert.equal(await page.locator('[data-vb="load-one"]').count(), 0, 'no song asks for its file');
  await page.click('#vb-play-weightless');
  assert.equal(await page.evaluate(() => document.activeElement.id), 'vb-pass', 'touching a song leads to the password');
  // Whoever has no password can still use their own files
  await page.click('#vb-how');
  const [chooser] = await Promise.all([page.waitForEvent('filechooser'), page.click('#vb-load')]);
  await chooser.setFiles({ name: 'Weightless.wav', mimeType: 'audio/wav', buffer: wav(3) });
  await until(page, () => !!document.querySelector('#vb-play-weightless:not(.vb-add)'));
  assert.ok(await page.locator('[data-vb="load-one"]').count() > 0);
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
  const { page, cloud, errors, asked } = await open(t);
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
  const card = await page.textContent('#vb-root');
  assert.match(card, /No pudimos conectar con tu música/);
  assert.match(card, /1 canción suena sin internet/, 'it does not promise the other two');
  assert.match(await page.textContent('[data-id="vts-sleep-2"] .vb-meta'), /en este teléfono/);
  assert.doesNotMatch(await page.textContent('[data-id="weightless"] .vb-meta'), /en este teléfono/);
  await page.click('#vb-again');
  await toastSays(page, /No pudimos conectar/);
  await page.click('#vb-play-vts-sleep-2');
  await playing(page, 'vts-sleep-2');
  assert.equal((await state(page)).online, false);
  cloud.down = false;
  await page.click('#vb-again');
  await cloudIs(page, 'open');
  await page.click('#vb-more-vts-sleep-2');
  await page.click('[data-vb="remove"][data-arg="vts-sleep-2"]');
  await until(page, () => window.VibroApp.getState().songs.length === 0);
  assert.match(asked.pop(), /seguir oyéndola por internet/);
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

test('music turned off while the connection is lost does not start again by itself', async (t) => {
  for (const off of ['timer', 'phone asleep', 'lock screen', 'another sound']) {
    const { page } = await open(t, { fast: true });
    await enter(page); await cloudIs(page, 'open');
    await keep(page, 'vts-sleep-3');
    await page.click('#vb-after-next'); if (off !== 'phone asleep') await page.click('#vb-timer-15');
    await page.click('#vb-play-vts-sleep-2'); await playing(page, 'vts-sleep-2');
    await noList(page); await cutAt(page, 5);
    if (off === 'timer') { await page.evaluate(() => { window.testSkip = 16 * 60000; }); await toastSays(page, /Se cumplió el tiempo/); }
    if (off === 'phone asleep') await page.evaluate(() => { window.testSkip = 5 * 3600000; });
    if (off === 'lock screen') await page.evaluate(() => window.testButtons.pause());
    if (off === 'another sound') await page.evaluate(() => document.dispatchEvent(new Event('sleeplab:audiostart')));
    await page.waitForTimeout(4500); // all the waits together take 3.5 s here
    const s = await state(page);
    assert.deepEqual([s.playing, s.id], [false, 'vts-sleep-2'], off);
    assert.doesNotMatch(await notice(page), /Intentando seguir/, off);
  }
});

test('after a short cut the night goes on, although nothing is kept on the phone', async (t) => {
  const { page } = await open(t, { fast: true });
  await enter(page); await cloudIs(page, 'open');
  await page.click('#vb-after-next');
  await page.click('#vb-play-vts-sleep-2'); await playing(page, 'vts-sleep-2');
  await noList(page); // the list fails, the song arrives
  await page.evaluate(() => { const a = window.testAudio; a.currentTime = 20; a.dispatchEvent(new Event('error')); });
  await until(page, () => window.VibroApp.getState().cloud.state === 'offline' && window.VibroApp.getState().time > 20.1);
  assert.equal(await page.locator('#vb-bar-next').isEnabled(), true);
  await page.evaluate(() => { window.testAudio.currentTime = 39.5; });
  await playing(page, 'vts-sleep-3');
  await page.unroute(LIST);
  await page.click('#vb-bar-prev'); await playing(page, 'vts-sleep-2');
  await cloudIs(page, 'open'); // a song that plays proves the connection
});

test('a long cut is waited for, up to ten minutes', async (t) => {
  const { page } = await open(t, { fast: true });
  await enter(page); await cloudIs(page, 'open');
  await page.click('#vb-play-weightless'); await playing(page, 'weightless');
  await noList(page); await cutAt(page, 20);
  await page.waitForTimeout(7000); // the four tries take 3.5 s here
  assert.deepEqual([(await state(page)).id, /Intentando seguir/.test(await notice(page))], ['weightless', true]);
  await page.unroute(SONG); await page.unroute(LIST);
  await until(page, () => { const s = window.VibroApp.getState(); return s.playing && s.time > 20.1 && s.time < 26; });
});

test('a cut longer than that is not: the music stays ready, one tap away', async (t) => {
  const { page } = await open(t, { fast: true });
  await enter(page); await cloudIs(page, 'open');
  await page.click('#vb-play-weightless'); await playing(page, 'weightless');
  await noList(page); await cutAt(page, 20);
  await page.evaluate(() => { window.testSkip = 11 * 60000; });
  await toastSays(page, /no hay buena conexión/);
  await page.unroute(SONG); await page.unroute(LIST);
  await page.waitForTimeout(3000);
  assert.deepEqual([(await state(page)).id, (await state(page)).playing], ['weightless', false], 'stopped, ready to go on with one tap');
  await page.click('#vb-bar-toggle');
  await until(page, () => { const s = window.VibroApp.getState(); return s.playing && s.time > 20.1 && s.time < 26; });
});

test('when the connection comes back badly it keeps trying, whatever follows the song', async (t) => {
  await Promise.all(['stop', 'next', 'repeat'].map(async (after) => {
    const { page } = await open(t, { fast: true });
    await enter(page); await cloudIs(page, 'open');
    await page.click('#vb-after-' + after);
    await page.click('#vb-play-vts-sleep-2'); await playing(page, 'vts-sleep-2');
    await noList(page); await cutAt(page, 20);
    await page.waitForTimeout(5000); // the four tries take 3.5 s here
    await page.unroute(LIST); await cloudIs(page, 'open'); // the list answers, the song does not yet
    await page.waitForTimeout(300);
    await page.unroute(SONG);
    await until(page, () => { const s = window.VibroApp.getState(); return s.playing && s.id === 'vts-sleep-2' && s.time > 20.1 && s.time < 30; });
  }));
});

test('a song on repeat gets all its tries again after playing well', async (t) => {
  const { page } = await open(t, { fast: true });
  await enter(page); await cloudIs(page, 'open');
  await page.click('#vb-after-next');
  await page.click('#vb-play-vts-sleep-3'); await playing(page, 'vts-sleep-3');
  await cutAt(page, 25); await page.waitForTimeout(1800); // three tries used
  await page.unroute(SONG);
  await until(page, () => window.VibroApp.getState().playing && window.VibroApp.getState().time > 25.1);
  await page.waitForTimeout(6000);
  await page.click('#vb-after-repeat');
  await page.evaluate(() => { window.testAudio.currentTime = 39.5; });
  await until(page, () => { const s = window.VibroApp.getState(); return s.time > 1 && s.time < 10; }); // it went back to the start
  await page.click('#vb-after-next');
  await cutAt(page, 3); await page.waitForTimeout(700); // two more, which used to be too many
  await page.unroute(SONG);
  await until(page, () => { const s = window.VibroApp.getState(); return s.playing && s.id === 'vts-sleep-3' && s.time > 3.1 && s.time < 20; });
});

test('a cut right at the start of a song that was playing is waited for too', async (t) => {
  const { page } = await open(t, { fast: true });
  await enter(page); await cloudIs(page, 'open');
  await page.click('#vb-after-repeat');
  await page.click('#vb-play-weightless'); await playing(page, 'weightless');
  await until(page, () => window.VibroApp.getState().time > 1);
  await noList(page); await cutAt(page, 0);
  await page.waitForTimeout(7000);
  assert.equal((await state(page)).id, 'weightless');
  await page.unroute(SONG); await page.unroute(LIST);
  await playing(page, 'weightless');
});

test('a device that slept does not go on with the music by itself, and one tap plays it', async (t) => {
  const { page } = await open(t, { fast: true });
  await enter(page); await cloudIs(page, 'open');
  const hours = (n) => page.evaluate((h) => { window.testSkip += h * 3600000; }, n);
  const quiet = async (why) => { await until(page, () => !window.VibroApp.getState().playing); await page.waitForTimeout(1500); assert.deepEqual([(await state(page)).id, (await state(page)).playing], ['weightless', false], why); };
  await page.click('#vb-play-weightless'); await playing(page, 'weightless');
  await until(page, () => window.VibroApp.getState().time > 1.5);
  await hours(8); await quiet('asleep while it played');
  await page.click('#vb-bar-toggle'); await playing(page, 'weightless');
  // Asleep while a cut song was being loaded again, very near its start
  await page.evaluate(() => window.testAudio.addEventListener('loadedmetadata', () => { window.testSkip += 8 * 3600000; }, { once: true }));
  await cutAt(page, 1.5); await page.unroute(SONG);
  await quiet('asleep while it loaded');
  // The phone's own play button, long after another sound took over
  await page.click('#vb-bar-toggle'); await playing(page, 'weightless');
  for (const end of ['another sound', 'the end of the song']) {
    await page.evaluate((e) => new Promise((done) => {
      const a = window.testAudio; a.addEventListener('pause', () => setTimeout(done, 100), { once: true });
      if (e === 'another sound') document.dispatchEvent(new Event('sleeplab:audiostart')); else a.currentTime = a.duration - 0.2;
    }), end);
    await hours(1);
    // The app may look at the player before the browser tells it that it was turned on
    await page.evaluate(() => { window.testAudio.play(); window.testAudio.dispatchEvent(new Event('timeupdate')); });
    await page.waitForTimeout(1500);
    assert.equal((await state(page)).playing, true, end + ' ' + JSON.stringify(await state(page)));
  }
});

test('if the session ends while a song plays, the night goes on with the songs kept on the phone', async (t) => {
  const { page, cloud } = await open(t);
  await enter(page); await cloudIs(page, 'open');
  await keep(page, 'vts-sleep-3');
  await page.click('#vb-after-next');
  await page.click('#vb-play-vts-sleep-2'); await playing(page, 'vts-sleep-2');
  cloud.env = fakeEnv(SONGS(), { MUSIC_PASSWORD: 'otra clave muy larga' });
  await page.click('#vb-more-weightless'); await page.click('#vb-keep-weightless'); await cloudIs(page, 'locked');
  assert.equal(await page.locator('#vb-bar-next').isEnabled(), true);
  await page.evaluate(() => { window.testAudio.currentTime = 39.5; });
  await playing(page, 'vts-sleep-3');
});

test('a phone that slept with a request pending does not start the music on waking', async (t) => {
  const { page } = await open(t, { fast: true });
  await enter(page); await cloudIs(page, 'open');
  await page.click('#vb-play-weightless'); await playing(page, 'weightless');
  let held; await page.route(SONG, (r) => { if (held) r.continue(); else held = r; }); // it hangs, without an error
  await page.evaluate(() => { const a = window.testAudio; a.currentTime = 20; a.dispatchEvent(new Event('error')); });
  while (!held) await page.waitForTimeout(50);
  await page.evaluate(() => { window.testSkip = 5 * 3600000; });
  await held.abort();
  await page.waitForTimeout(3000);
  const s = await state(page);
  assert.deepEqual([s.id, s.playing], ['weightless', false]);
});

test('a kept song whose file is read again respects a pause, and its place', async (t) => {
  const { page } = await open(t);
  await enter(page); await cloudIs(page, 'open');
  await keep(page, 'weightless');
  await page.click('#vb-play-weightless'); await playing(page, 'weightless');
  await page.evaluate(() => { // storage that takes a second and a half, like a phone waking up
    const real = IDBDatabase.prototype.transaction;
    IDBDatabase.prototype.transaction = function (...a) { const tx = real.apply(this, a); let done; Object.defineProperty(tx, 'oncomplete', { set(f) { done = f; } }); tx.addEventListener('complete', () => setTimeout(() => done && done(), 1500)); return tx; };
    const a = window.testAudio; a.currentTime = 15; a.dispatchEvent(new Event('error'));
  });
  await page.evaluate(() => window.testButtons.pause());
  await page.waitForTimeout(2200);
  assert.equal((await state(page)).playing, false);
  await page.click('#vb-bar-toggle'); await playing(page, 'weightless');
  await page.evaluate(() => window.testAudio.dispatchEvent(new Event('error')));
  await page.evaluate(() => new Promise((r) => window.testAudio.addEventListener('emptied', r, { once: true })));
  await until(page, () => window.VibroApp.getState().playing && window.VibroApp.getState().time > 15);
});

test('after a cut it does what "when the song ends" says now', async (t) => {
  const { page } = await open(t, { fast: true });
  await enter(page); await cloudIs(page, 'open');
  await keep(page, 'vts-sleep-3');
  await page.click('#vb-after-next');
  await page.click('#vb-play-vts-sleep-3'); await playing(page, 'vts-sleep-3');
  await page.click('#vb-bar-prev'); await playing(page, 'vts-sleep-2');
  await noList(page); await cutAt(page, 10);
  await playing(page, 'vts-sleep-3'); // the kept one, although the last button was "previous"
  await page.unroute(SONG); await page.unroute(LIST);
  await page.click('#vb-play-vts-sleep-2'); await playing(page, 'vts-sleep-2'); await cloudIs(page, 'open');
  await page.click('#vb-after-stop');
  await noList(page); await cutAt(page, 10);
  await page.waitForTimeout(3000);
  assert.equal((await state(page)).id, 'vts-sleep-2');
});

test('a password that is too short is explained, and deleting copies tells the truth', async (t) => {
  const { page, cloud, asked } = await open(t, { env: { MUSIC_PASSWORD: 'clave corta' } });
  assert.match(await page.textContent('#vb-root'), /contraseña de la música es muy corta/);
  cloud.env = fakeEnv(SONGS());
  await page.reload({ waitUntil: 'load' }); await ready(page);
  await enter(page); await cloudIs(page, 'open');
  await keep(page, 'weightless'); await keep(page, 'vts-sleep-2');
  await page.click('#vb-exit'); await cloudIs(page, 'locked');
  await page.click('[data-vb="remove"][data-arg="weightless"]');
  await until(page, () => window.VibroApp.getState().songs.length === 1);
  assert.match(asked.pop(), /se pide la contraseña/);
  await page.click('#vb-remove-all');
  await until(page, () => window.VibroApp.getState().songs.length === 0);
  assert.match(asked.pop(), /la canción guardada\? Para volver a oírla se pide la contraseña/);
});

test('an old retry does not touch a song that plays well again', async (t) => {
  const { page } = await open(t);
  await enter(page); await cloudIs(page, 'open');
  await page.click('#vb-play-weightless'); await playing(page, 'weightless');
  await cutAt(page, 20);
  await toastSays(page, /Se cortó el internet/);
  await page.unroute(SONG);
  await page.click('#vb-bar-close');
  assert.equal(await notice(page), '', 'the notice goes with the player');
  await page.click('#vb-play-weightless'); await playing(page, 'weightless');
  await page.waitForTimeout(5000);
  const s = await state(page);
  assert.ok(s.playing && s.time > 3 && s.time < 12, 'from the beginning, without jumps: ' + s.time);
});

test('pause and play after the connection came back: it plays at once, at the same point', async (t) => {
  const { page } = await open(t);
  await enter(page); await cloudIs(page, 'open');
  await page.click('#vb-play-weightless'); await playing(page, 'weightless');
  await cutAt(page, 20);
  await page.click('#vb-bar-toggle');
  await page.unroute(SONG);
  await page.waitForTimeout(500);
  await page.click('#vb-bar-toggle');
  await until(page, () => { const s = window.VibroApp.getState(); return s.playing && s.time > 20; }, null, 3000);
  assert.equal(await notice(page), '');
});

test('without connection the queue goes to the next song kept on the phone', async (t) => {
  const { page, cloud } = await open(t);
  await enter(page); await cloudIs(page, 'open');
  await page.click('#vb-play-vts-sleep-2'); await playing(page, 'vts-sleep-2');
  const order = await page.evaluate(() => [...document.querySelectorAll('.vb-play:not(.vb-add)')].map((b) => b.dataset.arg));
  await page.click('#vb-bar-close');
  assert.deepEqual(order, ['vts-sleep-2', 'vts-sleep-3', 'weightless']);
  // Put an online song between two kept ones, all in the group for sleep
  cloud.env = fakeEnv({ ...SONGS(), 'vts-sleep-1': { name: 'VTS-Sleep-1.mp3', type: 'audio/wav', body: wav(40, 60) } });
  await page.reload({ waitUntil: 'load' }); await ready(page);
  const sleep = (await page.evaluate(() => [...document.querySelectorAll('.vb-play:not(.vb-add)')].map((b) => b.dataset.arg))).slice(0, 3);
  await keep(page, sleep[0]); await keep(page, sleep[2]);
  await page.click('#vb-after-next');
  cloud.down = true;
  await page.reload({ waitUntil: 'load' }); await ready(page);
  await page.click('#vb-play-' + sleep[0]); await playing(page, sleep[0]);
  await page.evaluate(() => { window.testAudio.currentTime = 39.5; });
  await until(page, (i) => { const s = window.VibroApp.getState(); return s.playing && s.id === i && s.time > 0; }, sleep[2], 3000);
});

test('no connection never hides the password box, and the area recovers by itself', async (t) => {
  const { page, cloud } = await open(t);
  await page.fill('#vb-pass', 'media clave');
  cloud.down = true;
  await page.evaluate(() => { window.showView('home'); window.showView('vibro'); });
  await until(page, () => !window.VibroApp.getState().cloud.checking);
  assert.equal(await page.inputValue('#vb-pass'), 'media clave');
  cloud.down = false; cloud.noList = true; // the password gets there; the list does not come back
  await enter(page);
  await until(page, () => /No pudimos conectar/.test(document.getElementById('vb-login-error').textContent));
  cloud.noList = false; cloud.down = true;
  await page.reload({ waitUntil: 'load' }); await ready(page);
  assert.match(await page.textContent('#vb-root'), /No pudimos conectar con tu música/);
  cloud.down = false;
  await page.evaluate(() => window.dispatchEvent(new Event('online')));
  await cloudIs(page, 'open'); // the session was already good
  cloud.broken = true;
  await page.reload({ waitUntil: 'load' }); await ready(page);
  const s = await state(page);
  assert.deepEqual([s.cloud.state, s.cloud.songs.length], ['offline', 3], 'an error page of the host does not erase the list');
});

test('a song that takes long to arrive says so', async (t) => {
  const { page, cloud } = await open(t);
  await enter(page); await cloudIs(page, 'open');
  cloud.hang = true;
  await page.click('#vb-play-weightless');
  await until(page, () => document.getElementById('vb-bar-left').textContent === 'Cargando…');
  cloud.hang = false;
  await page.click('#vb-play-vts-sleep-2'); await playing(page, 'vts-sleep-2');
  await until(page, () => document.getElementById('vb-bar-left').textContent === 'Sound Oasis');
});

test('removing all says what happens to each kind of copy', async (t) => {
  const { page, asked } = await open(t);
  await enter(page); await cloudIs(page, 'open');
  await keep(page, 'weightless');
  await page.click('#vb-remove-all');
  await until(page, () => window.VibroApp.getState().songs.length === 0);
  assert.match(asked[0], /la canción guardada\?.*por internet/);
  assert.doesNotMatch(asked[0], /archivos originales/);
});

test('a session that ended asks for the password again', async (t) => {
  const { page, cloud } = await open(t);
  await enter(page); await cloudIs(page, 'open');
  cloud.env = fakeEnv(SONGS(), { MUSIC_PASSWORD: 'la clave nueva' });
  await page.click('#vb-play-vts-sleep-3');
  await cloudIs(page, 'locked');
  await toastSays(page, /Escribe otra vez la contraseña/);
  assert.equal(await page.locator('#vb-bar').isHidden(), true);
  assert.match(await page.textContent('#vb-login-error'), /Tu sesión terminó/, 'the reason stays after the notice goes');
  await until(page, () => { const el = document.activeElement, r = el.getBoundingClientRect(); return el.id === 'vb-pass' && r.top >= 0 && r.bottom <= innerHeight; });
  await enter(page, 'la clave nueva'); await cloudIs(page, 'open');
  await page.click('#vb-play-vts-sleep-3'); await playing(page, 'vts-sleep-3');
});

test('closing the music on a phone: it asks for the password, and keeps what was kept', async (t) => {
  const { page, server, errors, asked } = await open(t);
  await enter(page); await cloudIs(page, 'open');
  await page.click('#vb-more-weightless'); await page.click('#vb-keep-weightless');
  await toastSays(page, /ya suena sin internet/);
  await page.click('#vb-play-vts-sleep-2'); await playing(page, 'vts-sleep-2');
  await page.click('#vb-exit');
  await cloudIs(page, 'locked');
  assert.equal((await state(page)).id, null, 'the online song stops');
  assert.deepEqual((await state(page)).songs.map((x) => x.id), ['weightless']);
  assert.equal(await page.evaluate((u) => fetch(u + '/api/music/songs').then((r) => r.status), server.url), 401);
  assert.match(asked.pop(), /seguirán sonando sin contraseña/, 'it does not promise more than it does');
  assert.equal(await page.evaluate(() => localStorage.getItem('sleepLabVibroNube')), '[]');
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
