'use strict';
// "Vibroacústica": song list, loading the person's own files, and the player.
const test = require('node:test');
const assert = require('node:assert/strict');
const { chromium } = require('playwright');
const { start } = require('../helpers/server');

let server, browser;
test.before(async () => { server = await start(); browser = await chromium.launch(); });
test.after(async () => { await browser.close(); await server.close(); });

// A quiet tone, so no recording is needed in the repository
function wav(seconds, hz = 60) {
  const rate = 8000, n = Math.round(rate * seconds), b = Buffer.alloc(44 + n * 2);
  b.write('RIFF', 0); b.writeUInt32LE(36 + n * 2, 4); b.write('WAVEfmt ', 8); b.writeUInt32LE(16, 16); b.writeUInt16LE(1, 20); b.writeUInt16LE(1, 22);
  b.writeUInt32LE(rate, 24); b.writeUInt32LE(rate * 2, 28); b.writeUInt16LE(2, 32); b.writeUInt16LE(16, 34); b.write('data', 36); b.writeUInt32LE(n * 2, 40);
  for (let i = 0; i < n; i++) b.writeInt16LE(Math.round(3000 * Math.sin(2 * Math.PI * hz * i / rate)), 44 + i * 2);
  return b;
}
const song = (name, seconds = 30, hz) => ({ name, mimeType: '', buffer: wav(seconds, hz) });

async function open(opts = {}) {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, locale: opts.locale || 'es-MX', serviceWorkers: 'block' });
  const outside = [], posts = [], errors = [];
  await ctx.route('**/*', (r) => (r.request().url().startsWith(server.url) ? r.continue() : r.abort()));
  const page = await ctx.newPage();
  page.on('request', (r) => { if (r.method() !== 'GET') posts.push(r.url()); if (/spotify|soundoasis/.test(r.url())) outside.push(r.url()); });
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('dialog', (d) => d.accept());
  if (opts.init) await page.addInitScript(opts.init);
  await page.goto(server.url + '/#vibro', { waitUntil: 'load' });
  await page.waitForFunction(() => window.VibroApp.getState().ready);
  return { ctx, page, errors, outside, posts };
}
const state = (page) => page.evaluate(() => window.VibroApp.getState());
const until = (page, fn, arg) => page.waitForFunction(fn, arg, { timeout: 10000 });
async function load(page, files) {
  await page.setInputFiles('#vb-file', files);
  await until(page, () => !window.VibroApp.getState().busy && window.VibroApp.getState().note !== '');
}
const playing = (page, id) => until(page, (i) => { const s = window.VibroApp.getState(); return s.playing && s.id === i && s.time > 0; }, id);

test('the area lists the 17 songs, sleep first, with the symbol, notes and official links', async () => {
  const { ctx, page, errors, outside } = await open();
  assert.equal(await page.locator('.vb-song').count(), 17);
  assert.equal(await page.locator('.vb-song .vb-mark').count(), 7);
  const heads = (await page.locator('#vb-root .sl-card .sl-h2').allTextContents()).map((s) => s.trim());
  assert.deepEqual(heads, ['Tus canciones', 'Para dormir', 'Para relajarte', 'Solo vibración', 'Para meditar y de ambiente', 'Cuida la vibración']);
  assert.equal((await page.textContent('#bottom-nav [data-view="vibro"] span')).trim(), 'Vibroacústica');
  await page.click('#vb-more-weightless');
  assert.match(await page.textContent('.vb-song[data-id="weightless"] .vb-info'), /Para bajar el estrés en 8 minutos/);
  const links = await page.$$eval('#vb-root a', (as) => as.map((a) => [a.target, a.rel, new URL(a.href).protocol].join(' ')));
  assert.ok(links.every((l) => l === '_blank noopener https:'), links.join());
  assert.equal(await page.locator('#vb-bar').isHidden(), true);
  assert.deepEqual([errors, outside], [[], []]);
  await ctx.close();
});

test('own files: recognised by name, repeated and non-audio ones reported, kept after a reload, never sent', async () => {
  const { ctx, page, errors, posts } = await open();
  await load(page, [song('VTS-Sleep-2.wav'), song('sound-oasis-vts-sleep2.wav'), song('Weightless Part 1 - Marconi Union.wav'), song('Mi <b>canción</b>.wav'), { name: 'foto.jpg', mimeType: 'image/jpeg', buffer: Buffer.from('x') }]);
  assert.equal((await state(page)).note, 'Listo: 3 cargadas. 1 ya estaba. 1 archivo no es de audio.');
  assert.match(await page.textContent('#vb-root'), /2 de 17 canciones cargadas y 1 más tuyas/);
  assert.match(await page.textContent('#vb-root .sl-card:nth-last-of-type(2)'), /Otras tuyas[\s\S]*Mi <b>canción<\/b>/, 'file names are shown as plain text');
  await page.reload({ waitUntil: 'load' });
  await until(page, () => window.VibroApp.getState().ready && window.VibroApp.getState().songs.length === 3);
  assert.equal((await state(page)).songs.some((s) => s.session), false);
  await page.click('#vb-play-vts-sleep-2');
  await playing(page, 'vts-sleep-2');
  assert.equal(await page.textContent('#vb-bar-name'), 'VTS Sleep 2');
  assert.equal(await page.evaluate(() => navigator.mediaSession.metadata.title), 'VTS Sleep 2');
  await page.click('#vb-bar-toggle');
  assert.equal((await state(page)).playing, false);
  assert.equal(await page.getAttribute('#vb-play-vts-sleep-2', 'aria-label'), 'Tocar VTS Sleep 2');
  await page.click('#vb-bar-close');
  assert.equal(await page.locator('#vb-bar').isHidden(), true);
  assert.equal(await page.evaluate(() => navigator.mediaSession.metadata), null);
  assert.deepEqual([errors, posts], [[], []]);
  await ctx.close();
});

test('a song\'s own + button loads that song even when the file name says nothing', async () => {
  const { ctx, page } = await open();
  const [chooser] = await Promise.all([page.waitForEvent('filechooser'), page.click('#vb-play-attract')]);
  assert.equal(chooser.isMultiple(), false);
  await chooser.setFiles(song('pista 01.wav'));
  await until(page, () => window.VibroApp.getState().songs.length === 1 && !window.VibroApp.getState().busy);
  assert.equal((await state(page)).songs[0].track, 'attract');
  const [many] = await Promise.all([page.waitForEvent('filechooser'), page.click('#vb-load')]);
  assert.equal(many.isMultiple(), true);
  await ctx.close();
});

test('one sound at a time: a song and the sound lab stop each other', async () => {
  const { ctx, page, errors } = await open();
  await load(page, [song('VTS-Sleep-1.wav')]);
  await page.click('#vb-play-vts-sleep-1');
  await playing(page, 'vts-sleep-1');
  await page.click('#bottom-nav [data-view="tools"]');
  assert.equal(await page.locator('#vb-bar').isVisible(), true, 'the song goes on in other views');
  await page.evaluate(() => document.getElementById('mainPlayBtn').click());
  await until(page, () => !window.VibroApp.getState().playing);
  assert.equal(await page.evaluate(() => synthRunning), true);
  assert.notEqual(await page.evaluate(() => navigator.mediaSession.metadata.title), 'VTS Sleep 1');
  await page.click('#vb-bar-toggle');
  await until(page, () => window.VibroApp.getState().playing);
  assert.equal(await page.evaluate(() => synthRunning), false);
  assert.equal(await page.evaluate(() => navigator.mediaSession.metadata.title), 'VTS Sleep 1');
  await page.evaluate(() => startBreathing());
  await until(page, () => !window.VibroApp.getState().playing);
  assert.deepEqual(errors, []);
  await ctx.close();
});

test('when a song ends: stop, continue inside the same section, or repeat', async () => {
  const { ctx, page } = await open();
  await load(page, [song('VTS-Sleep-2.wav', 1), song('VTS-Sleep-1.wav', 1), song('Weightless.wav', 1)]);
  await page.click('#vb-play-vts-sleep-2');
  await playing(page, 'vts-sleep-2');
  await until(page, () => !window.VibroApp.getState().playing);
  assert.equal((await state(page)).id, 'vts-sleep-2', 'stop is the default');
  await page.click('#vb-after-next');
  await page.click('#vb-play-vts-sleep-2');
  await playing(page, 'vts-sleep-1');
  assert.equal(await page.isDisabled('#vb-bar-next'), true, 'last loaded one of the sleep section');
  await until(page, () => !window.VibroApp.getState().playing);
  assert.equal((await state(page)).id, 'vts-sleep-1', 'it does not jump to another section');
  await page.click('#vb-after-repeat');
  await page.click('#vb-play-vts-sleep-1');
  await page.waitForTimeout(1600);
  const s = await state(page);
  assert.deepEqual([s.playing, s.loop, s.prefs.after], [true, true, 'repeat']);
  await page.reload({ waitUntil: 'load' });
  assert.equal((await state(page)).prefs.after, 'repeat', 'the choice is remembered');
  await ctx.close();
});

test('timer: counts while it plays, turns the music off and starts over next time', async () => {
  const { ctx, page } = await open();
  await load(page, [song('VTS-Sleep-2.wav', 30)]);
  await page.click('#vb-timer-15');
  await page.click('#vb-play-vts-sleep-2');
  await playing(page, 'vts-sleep-2');
  assert.match(await page.textContent('#vb-bar-left'), /Se apaga en (15:00|14:5\d)/);
  await page.click('#vb-bar-toggle');
  const paused = (await state(page)).left;
  await page.evaluate(() => { const now = Date.now; Date.now = () => now() + (window.skew || 0); window.skew = 10 * 60000; });
  await page.click('#vb-bar-toggle');
  await page.waitForTimeout(400);
  assert.ok((await state(page)).left > paused - 5, 'time in pause does not count');
  await page.evaluate(() => { window.skew += 14.9 * 60000; });
  await until(page, () => !window.VibroApp.getState().playing);
  assert.equal((await state(page)).left, null);
  await page.click('#vb-bar-toggle');
  await until(page, () => window.VibroApp.getState().left > 14 * 60);
  await ctx.close();
});

test('no room or private mode: the song still plays now, and the person is told it will not be kept', async () => {
  const { ctx, page } = await open({ init: () => { IDBObjectStore.prototype.put = function () { throw new DOMException('full', 'QuotaExceededError'); }; } });
  await load(page, [song('VTS-Sleep-3.wav')]);
  const s = await state(page);
  assert.equal(s.songs[0].session, true);
  assert.match(s.note, /1 no se pudo guardar/);
  await page.click('#vb-play-vts-sleep-3');
  await playing(page, 'vts-sleep-3');
  await ctx.close();
});

test('a file the phone cannot play is explained, and songs can be removed', async () => {
  const { ctx, page, errors } = await open();
  await load(page, [{ name: 'VTS-Sleep-1.flac', mimeType: 'audio/flac', buffer: Buffer.from('this is not audio at all') }, song('VTS-Sleep-2.wav'), song('VTS-Sleep-3.wav')]);
  await page.click('#vb-play-vts-sleep-1');
  await until(page, () => /no pudo tocar/.test((document.getElementById('sl-toast') || {}).textContent));
  assert.equal(await page.locator('#vb-bar').isHidden(), true);
  await page.click('#vb-play-vts-sleep-2');
  await playing(page, 'vts-sleep-2');
  await page.click('#vb-more-vts-sleep-2');
  await page.click('#vb-remove-vts-sleep-2');
  await until(page, () => window.VibroApp.getState().songs.length === 2);
  assert.equal((await state(page)).id, null, 'removing the song that plays stops it');
  await page.click('#vb-remove-all');
  await until(page, () => window.VibroApp.getState().songs.length === 0);
  await page.reload({ waitUntil: 'load' });
  await until(page, () => window.VibroApp.getState().ready);
  assert.equal((await state(page)).songs.length, 0);
  assert.deepEqual(errors, []);
  await ctx.close();
});

test('changing the language keeps the music and the open note', async () => {
  const { ctx, page, errors } = await open();
  await load(page, [song('VTS-Sleep-2.wav')]);
  await page.click('#vb-play-vts-sleep-2');
  await playing(page, 'vts-sleep-2');
  await page.click('#vb-more-vts-sleep-2');
  await page.click('#langToggleBtn');
  assert.match(await page.textContent('#vb-root'), /1 of 17 songs loaded/);
  assert.match(await page.textContent('#home-vibro-cta'), /Open Vibroacoustic/);
  assert.equal(await page.getAttribute('#vb-bar-toggle', 'aria-label'), 'Pause VTS Sleep 2');
  assert.equal(await page.isVisible('.vb-song[data-id="vts-sleep-2"] .vb-info'), true);
  assert.equal((await state(page)).playing, true);
  assert.deepEqual(errors, []);
  await ctx.close();
});
