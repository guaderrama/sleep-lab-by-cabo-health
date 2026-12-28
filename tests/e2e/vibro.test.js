'use strict';
// "Vibroacústica": song list, loading the person's own files, and the player.
const test = require('node:test');
const assert = require('node:assert/strict');
const { chromium } = require('playwright');
const { start } = require('../helpers/server');
const wav = require('../helpers/wav');

let server, browser;
test.before(async () => { server = await start(); browser = await chromium.launch(); });
test.after(async () => { await browser.close(); await server.close(); });

const NASTY = 'Mi "><img src=x onerror=window.pwn=1> canción.wav';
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

test('the area lists the 29 songs, grouped, sleep first, with the star, the symbol, notes and official links', async () => {
  const { ctx, page, errors, outside } = await open();
  assert.equal(await page.locator('.vb-song').count(), 29);
  assert.equal(await page.locator('.vb-song .vb-mark').count(), 12);
  assert.deepEqual(await page.locator('.vb-song:has(.vb-top)').evaluateAll((l) => l.map((x) => x.dataset.id)), ['drifting-delta', 'journey-dreamland', 'floating-free', 'weightless']);
  assert.match(await page.textContent('.vb-legend'), /La estrella marca las más recomendadas/);
  const heads = (await page.locator('#vb-root .sl-card .sl-h2').allTextContents()).map((s) => s.trim());
  assert.deepEqual(heads, ['Tus canciones', 'Para dormir', 'Para el estrés y relajarte', 'Vibración sin música', 'Para meditar y de ambiente', 'Ten cuidado con la vibración']);
  assert.equal((await page.textContent('#bottom-nav [data-view="vibro"] span')).trim(), 'Vibroacústica');
  assert.deepEqual(await page.locator('.vb-album').allTextContents().then((l) => l.map((x) => x.trim())), ['Disco: MusiCure 1 – The Journey'], 'the album is named once');
  assert.equal(await page.locator('.vb-album + .vb-song').getAttribute('data-id'), 'journey-dawn');
  assert.deepEqual(await page.locator('.vb-in-album').evaluateAll((l) => [l.length, l[6].dataset.id, l[6].nextElementSibling.dataset.id]), [7, 'journey-night', 'aligned-174'], 'the song after the album does not look like part of it');
  await page.click('#vb-more-weightless');
  assert.equal(await page.locator('.vb-song[data-id="weightless"] .vb-more a').count(), 3, 'one link for each study it names');
  assert.match(await page.textContent('.vb-song[data-id="weightless"] .vb-info'), /Para un descanso de 8 minutos/);
  const links = await page.$$eval('#vb-root a', (as) => as.map((a) => [a.target, a.rel, new URL(a.href).protocol].join(' ')));
  assert.ok(links.every((l) => l === '_blank noopener https:'), links.join());
  assert.equal(await page.locator('#vb-bar').isHidden(), true);
  assert.deepEqual([errors, outside], [[], []]);
  await ctx.close();
});

test('own files: recognised by name, repeated and non-audio ones reported, kept after a reload, never sent', async () => {
  const { ctx, page, errors, posts } = await open();
  await load(page, [song('VTS-Sleep-2.wav'), song('sound-oasis-vts-sleep2.wav'), song('Weightless Part 1 - Marconi Union.wav'), song(NASTY), { name: 'foto.jpg', mimeType: 'image/jpeg', buffer: Buffer.from('x') }]);
  assert.equal((await state(page)).note, 'Listo: 3 cargadas. 1 ya estaba. 1 archivo no es de audio.');
  assert.match(await page.textContent('#vb-root'), /2 de 29 canciones cargadas y 1 más tuya(?!s)/);
  const mine = page.locator('.vb-song[data-id^="other:"]');
  assert.equal((await mine.locator('.vb-title').textContent()).trim(), NASTY.replace('.wav', ''), 'file names are shown as plain text');
  assert.ok((await mine.locator('.vb-file-name').textContent()).includes(NASTY));
  assert.deepEqual([await page.locator('#vb-root img').count(), await page.evaluate(() => window.pwn)], [0, undefined]);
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

// Every key on disk, so a copy left behind would show
const stored = (page) => page.evaluate(() => new Promise((done, fail) => {
  const req = indexedDB.open('sleepLabVibro', 1);
  req.onerror = () => fail(req.error);
  req.onsuccess = () => {
    const tx = req.result.transaction(['songs', 'audio']), a = tx.objectStore('songs').getAllKeys(), b = tx.objectStore('audio').getAllKeys();
    tx.oncomplete = () => { req.result.close(); done([a.result, b.result]); };
  };
}));

test('songs loaded before they were on the list take their place, without a second copy', async () => {
  const { ctx, page, errors } = await open();
  const file = song('01 - Dawn - Niels Eje.wav'), KEY = 'other:01 dawn niels eje:' + file.buffer.length;
  await load(page, [file]);
  // The same file as an earlier version of the list kept it
  await page.evaluate((key) => new Promise((done, fail) => {
    const req = indexedDB.open('sleepLabVibro', 1);
    req.onsuccess = () => {
      const tx = req.result.transaction(['songs', 'audio'], 'readwrite'), s = tx.objectStore('songs'), a = tx.objectStore('audio');
      s.get('journey-dawn').onsuccess = (e) => { s.put(Object.assign(e.target.result, { id: key, track: null })); s.delete('journey-dawn'); };
      a.get('journey-dawn').onsuccess = (e) => { a.put(e.target.result, key); a.delete('journey-dawn'); };
      tx.oncomplete = () => { req.result.close(); done(); }; tx.onabort = () => fail(tx.error);
    };
  }), KEY);
  const back = async () => { await page.reload({ waitUntil: 'load' }); await until(page, () => window.VibroApp.getState().ready); };
  await back();
  assert.deepEqual((await state(page)).songs.map((s) => [s.id, s.track]), [['journey-dawn', 'journey-dawn']]);
  await page.click('#vb-play-journey-dawn');
  await playing(page, 'journey-dawn');
  await load(page, [file]);
  assert.equal((await state(page)).note, 'No se cargó ninguna nueva. 1 ya estaba.');
  // With the phone full, the new file plays for now and the old one stays, still marked as the one to replace
  await page.evaluate(() => { window.realPut = IDBObjectStore.prototype.put; IDBObjectStore.prototype.put = () => { throw new DOMException('full', 'QuotaExceededError'); }; });
  await load(page, [song('01 - Dawn - Niels Eje.wav', 20)]);
  assert.deepEqual([(await state(page)).songs[0].session, (await stored(page))[1]], [true, [KEY]]);
  await page.evaluate(() => { IDBObjectStore.prototype.put = window.realPut; });
  await load(page, [song('01 - Dawn - Niels Eje.wav', 20)]);
  assert.deepEqual(await stored(page), [['journey-dawn'], ['journey-dawn']], 'a new file replaces the old one on disk too');
  await back();
  assert.equal((await state(page)).songs.length, 1);
  await ctx.close();
  assert.deepEqual(errors, []);
});

test('a song moved from "Otras tuyas" with its + button is not kept twice', async () => {
  const { ctx, page, errors } = await open();
  const file = song('01 Night.wav');
  await load(page, [file]);
  assert.equal((await state(page)).songs[0].track, null);
  const [chooser] = await Promise.all([page.waitForEvent('filechooser'), page.click('#vb-play-journey-night')]);
  await chooser.setFiles(file);
  await until(page, () => window.VibroApp.getState().songs.some((s) => s.id === 'journey-night'));
  assert.deepEqual((await state(page)).songs.map((s) => s.id), ['journey-night']);
  assert.deepEqual(await stored(page), [['journey-night'], ['journey-night']]);
  await load(page, [file]);
  assert.equal((await state(page)).note, 'No se cargó ninguna nueva. 1 ya estaba.', 'loading the folder again does not bring the copy back');
  await ctx.close();
  assert.deepEqual(errors, []);
});

test('two stored files of the same song both stay after loading the folder again', async () => {
  const { ctx, page, errors } = await open();
  const files = [song('Niels Eje - Dawn.wav', 10), song('MusiCure - Dawn (Remastered).wav', 12)];
  await page.evaluate((list) => new Promise((done, fail) => {
    const req = indexedDB.open('sleepLabVibro', 1);
    req.onsuccess = () => {
      const tx = req.result.transaction(['songs', 'audio'], 'readwrite');
      for (const f of list) {
        const blob = new Blob([Uint8Array.from(atob(f.data), (c) => c.charCodeAt(0))], { type: 'audio/wav' }), id = window.VibroCore.otherId(f.name, blob.size);
        tx.objectStore('songs').put({ id, track: null, name: f.name, size: blob.size, type: 'audio/wav' });
        tx.objectStore('audio').put(blob, id);
      }
      tx.oncomplete = () => { req.result.close(); done(); }; tx.onabort = () => fail(tx.error);
    };
  }), files.map((f) => ({ name: f.name, data: f.buffer.toString('base64') })));
  await page.reload({ waitUntil: 'load' });
  await until(page, () => window.VibroApp.getState().ready);
  assert.deepEqual((await state(page)).songs.map((s) => !!s.track).sort(), [false, true]);
  await load(page, files);
  assert.equal((await state(page)).songs.length, 2);
  assert.equal((await stored(page))[1].length, 2);
  await ctx.close();
  assert.deepEqual(errors, []);
});

test('private mode: + moves a song from "Otras tuyas" without listing it twice', async () => {
  const { ctx, page, errors } = await open({ init: () => { Object.defineProperty(window, 'indexedDB', { value: undefined }); } });
  const file = song('01 Night.wav');
  await load(page, [file]);
  const [chooser] = await Promise.all([page.waitForEvent('filechooser'), page.click('#vb-play-journey-night')]);
  await chooser.setFiles(file);
  await until(page, () => window.VibroApp.getState().songs.some((s) => s.id === 'journey-night'));
  assert.deepEqual((await state(page)).songs.map((s) => [s.id, s.session]), [['journey-night', true]]);
  await ctx.close();
  assert.deepEqual(errors, []);
});

test('the old copy is erased only when the new one can be read back', async () => {
  const { ctx, page, errors } = await open();
  await load(page, [song('01 Night.wav')]);
  const before = (await stored(page))[1];
  // From here on, what is read back from the disk comes empty
  await page.evaluate(() => {
    const get = IDBObjectStore.prototype.get;
    IDBObjectStore.prototype.get = function (k) { return get.call(this, k === 'journey-night' ? 'nothing' : k); };
  });
  const [chooser] = await Promise.all([page.waitForEvent('filechooser'), page.click('#vb-play-journey-night')]);
  await chooser.setFiles(song('01 Night.wav'));
  await until(page, () => window.VibroApp.getState().songs.some((s) => s.id === 'journey-night'));
  assert.ok((await stored(page))[1].includes(before[0]), 'the good copy is still on disk');
  await ctx.close();
  assert.deepEqual(errors, []);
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
  await load(page, [song('VTS-Sleep-1.wav', 1), song('VTS-Sleep-2.wav', 1), song('Weightless.wav', 1)]);
  await page.click('#vb-play-vts-sleep-1');
  await playing(page, 'vts-sleep-1');
  await until(page, () => !window.VibroApp.getState().playing);
  assert.equal((await state(page)).id, 'vts-sleep-1', 'stop is the default');
  await page.click('#vb-after-next');
  await page.click('#vb-play-vts-sleep-1');
  await playing(page, 'vts-sleep-2');
  assert.equal(await page.isDisabled('#vb-bar-next'), true, 'last loaded one of the sleep section');
  await until(page, () => !window.VibroApp.getState().playing);
  assert.equal((await state(page)).id, 'vts-sleep-2', 'it does not jump to another section');
  await page.click('#vb-after-repeat');
  await page.click('#vb-play-vts-sleep-2');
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
  await page.evaluate(() => { const now = Date.now; Date.now = () => now() + (window.skew || 0); window.skew = 5 * 60000; });
  await page.click('#vb-bar-toggle');
  await page.waitForTimeout(400);
  assert.ok((await state(page)).left > paused - 5, 'time in pause does not count');
  // In two steps: ten minutes with the clock running and the song still means that the device slept
  await page.evaluate(() => { window.skew += 7 * 60000; });
  await until(page, () => window.VibroApp.getState().left < 8 * 60);
  await page.evaluate(() => { window.skew += 7 * 60000; });
  await until(page, () => window.VibroApp.getState().left < 60);
  await page.click('#vb-bar-toggle');
  await page.waitForTimeout(200);
  await page.evaluate(() => { window.skew += 20 * 3600000; });
  await page.click('#vb-bar-toggle');
  await until(page, () => window.VibroApp.getState().left > 14 * 60);
  await page.waitForTimeout(400);
  await page.evaluate(() => { window.skew += 15.1 * 60000; });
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

test('lock-screen buttons play, pause, go on and stop, and follow the songs that are loaded', async () => {
  const { ctx, page, errors } = await open({ init: () => {
    window.lock = {};
    const set = navigator.mediaSession.setActionHandler.bind(navigator.mediaSession);
    navigator.mediaSession.setActionHandler = (a, f) => { window.lock[a] = f; set(a, f); };
  } });
  await load(page, [song('VTS-Sleep-1.wav')]);
  await page.click('#vb-play-vts-sleep-1');
  await playing(page, 'vts-sleep-1');
  assert.equal(await page.evaluate(() => window.lock.nexttrack), null, 'nothing to go on to');
  await load(page, [song('VTS-Sleep-2.wav')]);
  await page.evaluate(() => window.lock.nexttrack());
  await playing(page, 'vts-sleep-2');
  await page.evaluate(() => window.lock.pause());
  assert.equal((await state(page)).playing, false);
  await page.evaluate(() => window.lock.play());
  await playing(page, 'vts-sleep-2');
  await page.evaluate(() => window.lock.previoustrack());
  await playing(page, 'vts-sleep-1');
  await page.evaluate(() => window.lock.stop());
  assert.equal((await state(page)).id, null);
  assert.equal(await page.evaluate(() => window.lock.play), null);
  assert.deepEqual(errors, []);
  await ctx.close();
});

test('a bad file can be replaced, and does not stop the queue', async () => {
  const { ctx, page, errors } = await open();
  const bad = (name) => ({ name, mimeType: 'audio/flac', buffer: Buffer.from('this is not audio at all') });
  await load(page, [song('VTS-Sleep-1.wav', 1), bad('VTS-Sleep-3.flac'), song('VTS-Sleep-2.wav', 30)]);
  await page.click('#vb-after-next');
  await page.click('#vb-play-vts-sleep-1');
  await playing(page, 'vts-sleep-2');
  assert.match(await page.textContent('#sl-toast'), /VTS Sleep 3/);
  await load(page, [bad('VTS-Sleep-3.flac'), song('VTS-Sleep-2.wav', 30)]);
  assert.equal((await state(page)).note, 'Listo: 1 cargada. 1 ya estaba.', 'one that failed may be loaded again');
  await load(page, [song('VTS-Sleep-3.wav')]);
  assert.equal((await state(page)).note, 'Listo: 1 cargada.');
  await page.click('#vb-play-vts-sleep-3');
  await playing(page, 'vts-sleep-3');
  assert.deepEqual(errors, []);
  await ctx.close();
});

test('phones that lose their hold on a stored file or on the storage recover by themselves', async () => {
  const { ctx, page, errors } = await open();
  await load(page, [song('VTS-Sleep-2.wav')]);
  await page.evaluate(() => {
    const url = URL.createObjectURL; let n = 0;
    URL.createObjectURL = (b) => (n++ === 0 ? 'blob:' + location.origin + '/gone' : url.call(URL, b));
  });
  await page.click('#vb-play-vts-sleep-2');
  await playing(page, 'vts-sleep-2');
  await page.click('#vb-bar-close');
  await page.evaluate(() => {
    const tx = IDBDatabase.prototype.transaction; let n = 0;
    IDBDatabase.prototype.transaction = function (...a) { if (n++ === 0) throw new DOMException('closing', 'InvalidStateError'); return tx.apply(this, a); };
  });
  await page.click('#vb-more-vts-sleep-2');
  await page.click('#vb-remove-vts-sleep-2');
  await until(page, () => window.VibroApp.getState().songs.length === 0);
  await page.reload({ waitUntil: 'load' });
  await until(page, () => window.VibroApp.getState().ready);
  assert.equal((await state(page)).songs.length, 0, 'it was really removed');
  assert.deepEqual(errors, []);
  await ctx.close();
});

test('when the storage cannot be read or changed, the person is told and nothing is lost', async () => {
  const { ctx, page } = await open();
  await load(page, [song('VTS-Sleep-2.wav')]);
  await page.evaluate(() => { window.tx = IDBDatabase.prototype.transaction; IDBDatabase.prototype.transaction = () => { throw new DOMException('lost', 'UnknownError'); }; });
  await page.click('#vb-more-vts-sleep-2');
  await page.click('#vb-remove-vts-sleep-2');
  await until(page, () => /No se pudo quitar/.test(document.getElementById('sl-toast').textContent));
  assert.equal((await state(page)).songs.length, 1);
  await page.addInitScript(() => { window.tx = IDBDatabase.prototype.transaction; IDBDatabase.prototype.transaction = () => { throw new DOMException('lost', 'UnknownError'); }; });
  await page.reload({ waitUntil: 'load' });
  await until(page, () => /No pudimos leer tus canciones/.test(document.getElementById('vb-status').textContent));
  await page.evaluate(() => { IDBDatabase.prototype.transaction = window.tx; window.showView('home'); window.showView('vibro'); });
  await until(page, () => window.VibroApp.getState().songs.length === 1);
  await ctx.close();
});

test('a cloud file that cannot be read is not counted as loaded', async () => {
  const { ctx, page } = await open();
  await page.evaluate(() => { const real = Blob.prototype.arrayBuffer; Blob.prototype.arrayBuffer = function () { return window.offline ? Promise.reject(new DOMException('gone', 'NotReadableError')) : real.call(this); }; window.offline = true; });
  await load(page, [song('VTS-Sleep-2.wav')]);
  const s = await state(page);
  assert.equal(s.songs.length, 0);
  assert.equal(s.note, 'No se cargó ninguna nueva. 1 no se pudo leer: ábrela primero en Dropbox para que se descargue y vuelve a intentar.');
  assert.equal(await page.textContent('#sl-toast'), s.note, 'the reason is shown next to the person, not only up the page');
  await ctx.close();
});

test('loading with + keeps the place in the list and leaves the focus on that song', async () => {
  const { ctx, page } = await open();
  const button = page.locator('#vb-play-attract');
  await button.scrollIntoViewIfNeeded();
  const before = (await button.boundingBox()).y;
  const [chooser] = await Promise.all([page.waitForEvent('filechooser'), button.click()]);
  await chooser.setFiles(song('Attract - OPUS.wav'));
  await until(page, () => window.VibroApp.getState().songs.length === 1 && !window.VibroApp.getState().busy);
  assert.ok(Math.abs((await button.boundingBox()).y - before) < 3, 'the list does not jump');
  assert.equal(await page.evaluate(() => document.activeElement.id), 'vb-play-attract');
  await ctx.close();
});

test('the position keeps moving after a drag that ends where it began', async () => {
  const { ctx, page } = await open();
  await load(page, [song('VTS-Sleep-2.wav')]);
  await page.click('#vb-play-vts-sleep-2');
  await playing(page, 'vts-sleep-2');
  await page.evaluate(() => { const s = document.getElementById('vb-seek'); s.dispatchEvent(new Event('input')); s.dispatchEvent(new Event('pointerup')); });
  await until(page, () => /0:0[2-9]/.test(document.getElementById('vb-now').textContent));
  const box = await page.locator('#vb-seek').boundingBox();
  await page.mouse.move(box.x + 8, box.y + box.height / 2);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2, { steps: 5 });
  await page.mouse.up();
  await until(page, () => { const t = document.getElementById('vb-now').textContent; return t >= '0:13' && t <= '0:18'; });
  await page.waitForTimeout(400);
  assert.match(await page.textContent('#vb-now'), /0:1[3-9]/, 'a real drag still moves the song');
  await ctx.close();
});

test('the install banner does not cover the player', async () => {
  const { ctx, page } = await open();
  await load(page, [song('VTS-Sleep-2.wav')]);
  await page.click('#vb-play-vts-sleep-2');
  await playing(page, 'vts-sleep-2');
  await page.evaluate(() => showInstallBanner());
  await page.click('#vb-bar-toggle', { timeout: 3000 });
  assert.equal((await state(page)).playing, false);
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
  assert.match(await page.textContent('#vb-root'), /1 of 29 songs loaded/);
  assert.match(await page.textContent('#home-vibro-cta'), /Open Vibroacoustic/);
  assert.equal(await page.getAttribute('#vb-bar-toggle', 'aria-label'), 'Pause VTS Sleep 2');
  assert.equal(await page.isVisible('.vb-song[data-id="vts-sleep-2"] .vb-info'), true);
  assert.equal((await state(page)).playing, true);
  assert.deepEqual(errors, []);
  await ctx.close();
});
