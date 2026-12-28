'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const V = require('../../js/vibro-core.js');

const file = (name, size = 1000, type = '') => ({ name, size, type });

// File names as stores and streaming exports write them
const NAMES = {
  'My Body Is Aligned 174Hz - inHarmony Media, Hohm.flac': 'aligned-174',
  'I Am Rejuvenated 285Hz - inHarmony Media, Hohm.flac': 'rejuvenated-285',
  'My Body Is Cleansed 741Hz - inHarmony Media, Hohm.flac': 'cleansed-741',
  'Deep Rest - Delta Waves - OPUS, Sam Bottner.flac': 'deep-rest',
  'Attract - Equanimous, Ruby Chase, Bliss Looper, OPUS.flac': 'attract',
  'Integration - Equanimous, Ruby Chase, Bliss Looper, OPUS.flac': 'integration',
  'VTS-Sleep-1.mp3': 'vts-sleep-1',
  'VTS-Sleep-2.mp3': 'vts-sleep-2',
  'sound-oasis-vts-sleep2.mp3': 'vts-sleep-2',
  'VTS-Sleep-3.mp3': 'vts-sleep-3',
  'VTS-Research-Study-2.mp3': 'vts-study-2',
  'VTS-Research-Study-3.mp3': 'vts-study-3',
  'Drifting into Delta - SonicAid.flac': 'drifting-delta',
  'Floating Free - SonicAid.flac': 'floating-free',
  'Journey to Dreamland - SonicAid.flac': 'journey-dreamland',
  'Delta Sleep One - Dr. Jeffrey Thompson.flac': 'delta-sleep-one',
  'Deep Alpha 2.0, Pt. 13 - Steven Halpern, Jorge Alfano.flac': 'deep-alpha-13',
  'Weightless Part 1 - Marconi Union.flac': 'weightless',
  'VTS Relax 1 - Sound Oasis.mp3': 'vts-relax-1',
  'VTS-Relax-1.mp3': 'vts-relax-1',
  'Deep Relaxation One - Dr. Jeffrey Thompson.flac': 'deep-relaxation-one',
  'Cosmic Consciousness - Barry Goldstein, Hemi-Sync.flac': 'cosmic-consciousness',
  '01 - Dawn - Niels Eje.flac': 'journey-dawn',
  '02 - Journey - Niels Eje.flac': 'journey-journey',
  '03 - Song of the Heart - Niels Eje.flac': 'journey-heart',
  '04 - Enchantment - Niels Eje.flac': 'journey-enchantment',
  '05 - Poem - Niels Eje.flac': 'journey-poem',
  '06 - Twilight - Niels Eje.flac': 'journey-twilight',
  '07 - Night - Niels Eje.flac': 'journey-night',
  'La-Marea-CAMA.mp3': 'la-marea',
  'La-Luz-Que-Vuelve.mp3': 'la-luz-que-vuelve'
};

// Pieces made for this app
const OWN = ['la-marea', 'la-luz-que-vuelve'];

test('catalogue: 29 songs, unique ids, complete notes in both languages', () => {
  assert.equal(V.TRACKS.length, 29);
  assert.equal(new Set(V.TRACKS.map((t) => t.id)).size, 29);
  for (const t of V.TRACKS) {
    assert.ok(V.GROUPS.includes(t.group), t.id);
    if (OWN.includes(t.id)) assert.equal(t.link, null, t.id + ' is ours: it has no outside link');
    else assert.match(t.link.url, /^https:\/\/(open\.spotify\.com\/track\/[A-Za-z0-9]{22}|www\.soundoasis\.com\/products\/[a-z0-9-]+|music\.apple\.com\/us\/album\/[a-z0-9-]+\/\d+\?i=\d+)$/);
    assert.equal(typeof t.vibro, 'boolean', t.id);
    for (const lang of ['es', 'en']) for (const k of ['what', 'use', 'feel', 'proof']) assert.ok(t[lang][k].length > 8, t.id + ' ' + lang + ' ' + k);
  }
  assert.equal(new Set(V.TRACKS.filter((t) => t.link).map((t) => t.link.url)).size, 27, 'every song by others has its own link');
});

test('catalogue: sleep comes first, stress second, and every section has its agreed order', () => {
  assert.deepEqual(V.GROUPS, ['sleep', 'relax', 'pure', 'meditate']);
  assert.deepEqual(V.GROUPS.map((g) => V.inGroup(g).map((t) => t.id)), [
    ['drifting-delta', 'journey-dreamland', 'floating-free', 'delta-sleep-one', 'deep-rest', 'vts-sleep-1', 'vts-sleep-3', 'vts-sleep-2', 'rejuvenated-285'],
    ['weightless', 'deep-alpha-13', 'cosmic-consciousness', 'deep-relaxation-one', 'vts-relax-1', 'la-marea', 'la-luz-que-vuelve',
      'journey-dawn', 'journey-journey', 'journey-heart', 'journey-enchantment', 'journey-poem', 'journey-twilight', 'journey-night', 'aligned-174'],
    ['vts-study-2', 'vts-study-3'],
    ['integration', 'attract', 'cleansed-741']
  ]);
});

test('the star: only songs with a study to show, and always first in their section', () => {
  assert.deepEqual(V.TRACKS.filter((t) => t.top).map((t) => t.id), ['drifting-delta', 'journey-dreamland', 'floating-free', 'weightless']);
  for (const t of V.TRACKS.filter((x) => x.top)) assert.ok(V.sourcesFor(t.id).length, t.id);
  for (const g of V.GROUPS) {
    const flags = V.inGroup(g).map((t) => !!t.top);
    assert.deepEqual(flags, [...flags].sort((a, b) => b - a), g);
  }
});

test('the symbol is never given to a song whose declared note is too high for a bed', () => {
  for (const t of V.TRACKS.filter((x) => x.vibro && x.hz)) {
    const top = Math.max(...t.hz.match(/[\d.]+/g).map(Number));
    assert.ok(top <= 200, t.id + ' ' + t.hz);
  }
  assert.deepEqual(V.TRACKS.filter((t) => t.vibro).map((t) => t.id).sort(),
    ['aligned-174', 'deep-relaxation-one', 'deep-rest', 'delta-sleep-one', 'la-luz-que-vuelve', 'la-marea', 'vts-relax-1', 'vts-sleep-1', 'vts-sleep-2', 'vts-sleep-3', 'vts-study-2', 'vts-study-3']);
});

test('every study named in the notes has a link, and it belongs to a known song', () => {
  const linked = V.SOURCES.flatMap((s) => s.ids);
  for (const id of linked) assert.ok(V.byId(id), id);
  for (const t of V.TRACKS) {
    const cites = /\d+ (personas|mujeres|estudiantes)/.test(t.es.proof) || /Mismo álbum/.test(t.es.proof);
    assert.equal(cites, linked.includes(t.id), t.id);
  }
});

test('file names: each one finds its song', () => {
  for (const [name, id] of Object.entries(NAMES)) assert.equal(V.matchTrack(name), id, name);
  assert.equal(new Set(Object.values(NAMES)).size, 29);
  assert.equal(V.matchTrack('02_opus_deep_rest.mp3'), 'deep-rest');
  assert.equal(V.matchTrack('WEIGHTLESS.MP3'), 'weightless');
  assert.equal(V.matchTrack('La Marea.mp3'), 'la-marea');
  assert.equal(V.matchTrack('La Marea - Otro Grupo.mp3'), null, 'a common title by other people');
  assert.equal(V.matchTrack('MusiCure 1 - The Journey - 07 - Night.flac'), 'journey-night', 'the album name is not taken for the song "Journey"');
  assert.equal(V.matchTrack('MusiCure 1 - The Journey - 02 - Journey.flac'), 'journey-journey');
  assert.equal(V.matchTrack('Niels Eje - Dawn (Official Audio) 320kbps.mp3'), 'journey-dawn');
  assert.equal(V.matchTrack('Deep Relaxation 1 - Jeffrey Thompson.mp3'), 'deep-relaxation-one');
  assert.equal(V.matchTrack('Cosmic Consciousness.mp3'), 'cosmic-consciousness');
});

test('file names: similar songs are not confused', () => {
  for (const name of ['VTS-Sleep-4.mp3', 'VTS-Sleep-20.mp3', 'VTS-Research-Study-1.mp3', 'Weightless Part 2 - Marconi Union.flac', 'Deep Alpha 2.0, Pt. 1.mp3',
    'Deep Rest - Someone Else.mp3', 'VTS-Relax-2.mp3', 'Deep Relaxation 1 Hour.mp3', 'Deep Relaxation One Hour.mp3', 'Delta Sleep 1 Hour.mp3', 'Cosmic Consciousness - 01.mp3', 'Cosmic Consciousness - Someone Else.mp3', 'Night.mp3', 'Journey - Someone Else.mp3', 'Night Birds - Niels Eje.flac', 'VTS Deep Relaxation & Reduced Anxiety - preview 30s.mp3', 'Integration.mp3', 'Mi canción.mp3', '']) assert.equal(V.matchTrack(name), null, name);
});

test('import plan: 31 files give 29 songs, with the repeated ones reported', () => {
  const plan = V.planImport(Object.keys(NAMES).map((n) => file(n)), {});
  assert.equal(plan.save.length, 29);
  assert.deepEqual(plan.repeated.map((f) => f.name), ['sound-oasis-vts-sleep2.mp3', 'VTS-Relax-1.mp3']);
  assert.equal(plan.save.find((s) => s.id === 'aligned-174').type, 'audio/flac', 'the type comes from the extension when the phone gives none');
  assert.equal(V.planImport([file('VTS-Sleep-1.mp3')], { 'vts-sleep-1': 1000 }).repeated.length, 1);
});

test('import plan: a file that is already here is not saved again, wherever it was put', () => {
  const night = file('01 Night.wav', 50), have = { 'journey-night': 50, [V.otherId(night.name, 50)]: 50 };
  assert.deepEqual([V.planImport([night], have).save.length, V.planImport([night], have).repeated.length], [0, 1]);
  const spare = file('MusiCure - Dawn (Remastered).wav', 70);
  assert.equal(V.planImport([spare], { 'journey-dawn': 60, [V.otherId(spare.name, 70)]: 70 }).repeated.length, 1, 'two files of one song both stay');
  assert.equal(V.planImport([night], { [V.otherId(night.name, 50)]: 50 }, 'journey-night').save[0].id, 'journey-night', '+ moves it');
});

test('import plan: a different file of a song that is already here takes its place', () => {
  const plan = V.planImport([file('VTS-Sleep-1.mp3', 500)], { 'vts-sleep-1': 1000 });
  assert.deepEqual([plan.save.map((s) => s.id), plan.repeated.length], [['vts-sleep-1'], 0]);
});

test('import plan: unknown songs, other files and files not downloaded yet', () => {
  const plan = V.planImport([file('Mi canción.mp3'), file('Mi canción.mp3'), file('foto.jpg', 10, 'image/jpeg'), file('Top 5.m3u8', 10, 'audio/x-mpegurl'), file('VTS-Sleep-3.mp3', 0), file('grabacion', 10, 'audio/x-m4a')], {});
  assert.deepEqual(plan.save.map((s) => [s.track, s.type]), [[null, 'audio/mpeg'], [null, 'audio/x-m4a']]);
  assert.equal(plan.save[0].id, 'other:mi cancion:1000');
  assert.deepEqual([plan.repeated.length, plan.ignored.length, plan.empty.length], [1, 2, 1]);
});

test('import plan: a song\'s own button names a file that says nothing, but never overrides a clear name', () => {
  assert.equal(V.planImport([file('track01.mp3')], {}, 'attract').save[0].id, 'attract');
  assert.equal(V.planImport([file('VTS-Sleep-1.mp3')], {}, 'attract').save[0].id, 'vts-sleep-1');
  assert.equal(V.planImport([file('track01.mp3')], {}, 'nope').save[0].track, null);
  assert.equal(V.planImport([file('a.mp3'), file('b.mp3')], {}, 'attract').save.filter((s) => s.track).length, 0);
});

test('order and formats', () => {
  assert.equal(V.neighbour(['a', 'b', 'c'], 'b', 1), 'c');
  assert.equal(V.neighbour(['a', 'b', 'c'], 'c', 1), null);
  assert.equal(V.neighbour(['a', 'b'], 'a', -1), null);
  assert.equal(V.neighbour(['a', 'b'], 'x', 1), null);
  assert.deepEqual([0, 65, 1820, 3661, NaN].map(V.fmtTime), ['0:00', '1:05', '30:20', '1:01:01', '0:00']);
  assert.deepEqual([14400000, 100600000, 1200000000, 1500000, 10].map(V.fmtSize), ['14 MB', '101 MB', '1.2 GB', '1.5 MB', '0.1 MB']);
  assert.equal(V.prettyName('Deep Alpha 2.0'), 'Deep Alpha 2.0');
  assert.equal(V.prettyName('mi_cancion.mp3'), 'mi cancion');
});
