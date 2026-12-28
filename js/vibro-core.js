/*
 * SLEEP_LAB "Vibroacústica": song catalogue and pure logic (no DOM, no storage).
 * Used by js/vibro-app.js and by tests/unit/vibro-core.test.js.
 *
 * The recordings belong to their authors, so none of them ship with the app or live in
 * this repository. The app only holds titles, notes and official links; people play the
 * files they already have, which stay on their own device.
 */
(function (global) {
  'use strict';

  var SPOTIFY = 'https://open.spotify.com/track/';
  var OASIS = 'https://www.soundoasis.com/products/';

  var APPLE_JOURNEY = 'https://music.apple.com/us/album/musicure-1-the-journey/993443036?i=';

  // Order of the sections on screen: sleep first, then stress.
  var GROUPS = ['sleep', 'relax', 'pure', 'meditate'];

  // "Deep Relaxation 1 Hour" is a common title by other people: a plain 1 needs the author's name.
  function thompson(name) {
    return new RegExp('\\b' + name + ' one\\b(?! hours?\\b)|^(?=.*\\bthompson\\b).*\\b' + name + ' 1\\b(?! ?(?:h|hrs?|hours?|min)\\b)');
  }

  // The seven parts of "MusiCure 1 - The Journey" have very common names (Night, Dawn...), so the file
  // name must also say Niels Eje or MusiCure, and may only add the track number, the album name and a few harmless words.
  function journeyPart(n, id, title, time, useEs, useEn) {
    var extra = '(?:\\d+|niels eje|musicure|the journey|vol|remaster(?:ed)?|official audio|\\d+ ?kbps)';
    return {
      id: 'journey-' + id, group: 'relax', vibro: false, album: 'MusiCure 1 – The Journey', title: title, artist: 'Niels Eje', time: time, hz: null,
      link: { kind: 'apple', url: APPLE_JOURNEY + (993443036 + n) },
      match: new RegExp('^(?=.*\\b(?:niels eje|musicure)\\b)(?:' + extra + ' )*' + title.toLowerCase() + '(?: ' + extra + ')*$'),
      es: {
        what: 'Parte ' + n + ' de 7 de The Journey, un disco danés de 2003 pensado para bajar el estrés. Lleva instrumentos acústicos y sonidos de la naturaleza.',
        use: useEs,
        feel: 'Es para oír. El autor no publica qué graves lleva.',
        proof: 'En un estudio con 300 personas que esperaban un examen médico, la música de MusiCure no bajó los nervios de forma clara. La que cada persona escogió, sí: usa la que más te guste.'
      },
      en: {
        what: 'Part ' + n + ' of 7 of The Journey, a Danish album from 2003 created to ease stress. It has acoustic instruments and nature sounds.',
        use: useEn,
        feel: 'Made for listening. The author does not publish its low notes.',
        proof: 'In a study with 300 people waiting for a medical exam, MusiCure music did not clearly calm their nerves. The music each person chose did: use the one you like best.'
      }
    };
  }

  /*
   * vibro: it gets the symbol. Published by a maker of vibroacoustic beds or equipment, and its
   * declared note, when there is one, is low enough for a bed to move (up to about 200 Hz).
   * It comes from what each author or maker publishes, not from measuring the files.
   * The app's own pieces have no link and get the symbol because their low note was chosen for the bed.
   * top: it gets the star. It has at least one study in its favour and it is among the most played.
   * Inside a group: first what the studies say, then how much each one is played, then whether it is made for
   * the bed. An album stays together, in its own order.
   */
  var TRACKS = [
    // ----- Sleep -----
    {
      id: 'drifting-delta', group: 'sleep', vibro: false, top: true, headphones: true, title: 'Drifting into Delta', artist: 'SonicAid', time: '11:10', hz: null,
      link: { kind: 'spotify', url: SPOTIFY + '2y8G3Q8ie1REWDZQ5yXTrc' }, match: /\bdrifting into delta\b/,
      es: {
        what: 'Música de Hennie Bekker, creada con Lee Bartel, investigador de música de la Universidad de Toronto.',
        use: 'Para quedarte dormido o para una siesta.',
        feel: 'Es para oír. Lleva pulsos que necesitan audífonos.',
        proof: 'Es la que tiene mejor estudio para dormir de esta lista: en siestas, 27 mujeres sintieron que durmieron mejor que después de oír una voz leyendo. El sueño profundo subió solo en una parte del grupo.'
      },
      en: {
        what: 'Music by Hennie Bekker, created with Lee Bartel, a music researcher at the University of Toronto.',
        use: 'For falling asleep or for a nap.',
        feel: 'Made for listening. It carries pulses that need headphones.',
        proof: 'It has the best sleep study on this list: in naps, 27 women felt they slept better than after hearing a voice reading. Deep sleep increased only in part of the group.'
      }
    },
    {
      id: 'journey-dreamland', group: 'sleep', vibro: false, top: true, headphones: true, title: 'Journey to Dreamland', artist: 'SonicAid', time: '7:25', hz: null,
      link: { kind: 'spotify', url: SPOTIFY + '0iPCn5uld0OMCP1BEsnDFY' }, match: /\bjourney to dreamland\b/,
      es: {
        what: 'La más escuchada del álbum Music to Promote Sleep, con más de un millón de reproducciones en Spotify.',
        use: 'Para empezar la noche: es la más corta de las tres de SonicAid.',
        feel: 'Es para oír, de preferencia con audífonos.',
        proof: 'El álbum se probó 4 semanas con 20 personas con dolor crónico y dijeron dormir mejor. No hubo grupo de comparación y un autor gana dinero con la música.'
      },
      en: {
        what: 'The most played track on Music to Promote Sleep, with over a million plays on Spotify.',
        use: 'To start the night: it is the shortest of the three SonicAid tracks.',
        feel: 'Made for listening, preferably with headphones.',
        proof: 'The album was tried for 4 weeks by 20 people with chronic pain, who said they slept better. There was no comparison group and one author earns money from the music.'
      }
    },
    {
      id: 'floating-free', group: 'sleep', vibro: false, top: true, headphones: true, title: 'Floating Free', artist: 'SonicAid', time: '11:34', hz: null,
      link: { kind: 'spotify', url: SPOTIFY + '1JnSzYw1nd4al3VtrySCtp' }, match: /\bfloating free\b/,
      es: {
        what: 'Del mismo álbum que Drifting into Delta: Music to Promote Sleep.',
        use: 'Para dormir. Va bien después de Drifting into Delta.',
        feel: 'Es para oír, de preferencia con audífonos.',
        proof: 'Mismo álbum y misma prueba que Journey to Dreamland: buena señal, pero sin grupo de comparación.'
      },
      en: {
        what: 'From the same album as Drifting into Delta: Music to Promote Sleep.',
        use: 'For sleep. It goes well after Drifting into Delta.',
        feel: 'Made for listening, preferably with headphones.',
        proof: 'Same album and same trial as Journey to Dreamland: a good sign, but with no comparison group.'
      }
    },
    {
      id: 'delta-sleep-one', group: 'sleep', vibro: true, title: 'Delta Sleep One', artist: 'Jeffrey Thompson', time: '30:20', hz: null,
      link: { kind: 'spotify', url: SPOTIFY + '3p4BJpBP6siFDM0VzhH9CR' }, match: thompson('delta sleep'),
      es: {
        what: 'Un clásico de 1999: media hora seguida, de un autor que también diseña mesas y sillones de sonido.',
        use: 'Para dejarla sonando mientras te duermes.',
        feel: 'El autor dice que su música también está hecha para sentirse en sus mesas de sonido. No publica qué graves lleva.',
        proof: 'En un laboratorio, 10 estudiantes oyeron este disco al acostarse y no durmieron mejor que en silencio, aunque les pareció relajante.'
      },
      en: {
        what: 'A 1999 classic: half an hour in one piece, by an author who also designs sound tables and chairs.',
        use: 'To leave playing while you fall asleep.',
        feel: 'The author says his music is also made to be felt on his sound tables. He does not publish its low notes.',
        proof: 'In a sleep lab, 10 students heard this album at bedtime and did not sleep better than in silence, although they found it relaxing.'
      }
    },
    {
      id: 'deep-rest', group: 'sleep', vibro: true, title: 'Deep Rest | Delta Waves', artist: 'OPUS, Sam Bottner', time: '12:04', hz: null,
      link: { kind: 'spotify', url: SPOTIFY + '4M5jynEu2ZYNStUeyRtDgt' }, match: /^(?=.*\bdeep rest\b)(?=.*\b(opus|bottner|delta)\b)/,
      es: {
        what: 'Música lenta de OPUS, una marca que fabrica camas vibroacústicas.',
        use: 'Para dormir o para un descanso profundo.',
        feel: 'Hecha por gente que diseña camas. OPUS no publica qué graves lleva, y la versión de su cama puede ser distinta.',
        proof: 'No encontramos un estudio de esta pista.'
      },
      en: {
        what: 'Slow music by OPUS, a brand that makes vibroacoustic beds.',
        use: 'For sleep or a deep rest.',
        feel: 'Made by people who design beds. OPUS does not publish its low notes, and the version for its own bed may differ.',
        proof: 'We found no study of this track.'
      }
    },
    {
      id: 'vts-sleep-1', group: 'sleep', vibro: true, title: 'VTS Sleep 1', artist: 'Sound Oasis', time: '15 min', hz: '32 Hz',
      link: { kind: 'store', url: OASIS + 'vts-sleep-1' }, match: /\bvts sleep ?0?1\b/,
      es: {
        what: 'Sonido digital con un solo grave, de 32 Hz.',
        use: 'Para dormir, si quieres la vibración más simple.',
        feel: 'Es un grave para sentirse. Empieza con la vibración baja.',
        proof: 'No encontramos un estudio de esta pista.'
      },
      en: {
        what: 'Digital sound with a single low note, at 32 Hz.',
        use: 'For sleep, if you want the simplest vibration.',
        feel: 'It is a low note meant to be felt. Start with low vibration.',
        proof: 'We found no study of this track.'
      }
    },
    {
      id: 'vts-sleep-3', group: 'sleep', vibro: true, title: 'VTS Sleep 3', artist: 'Sound Oasis', time: '18 min', hz: '34–52 Hz',
      link: { kind: 'store', url: OASIS + 'vts-sleep-3' }, match: /\bvts sleep ?0?3\b/,
      es: {
        what: 'Teclados digitales con graves de 34 a 52 Hz. Es la más musical de las tres VTS Sleep.',
        use: 'Para dormir, si prefieres algo con música.',
        feel: 'Sus graves caen en lo que una cama vibroacústica mueve bien.',
        proof: 'No encontramos un estudio de esta pista.'
      },
      en: {
        what: 'Digital keyboards with low notes from 34 to 52 Hz. The most musical of the three VTS Sleep tracks.',
        use: 'For sleep, if you prefer something with music.',
        feel: 'Its low notes sit where a vibroacoustic bed works well.',
        proof: 'We found no study of this track.'
      }
    },
    {
      id: 'vts-sleep-2', group: 'sleep', vibro: true, title: 'VTS Sleep 2', artist: 'Sound Oasis', time: '15 min', hz: '27.5–44 Hz',
      link: { kind: 'store', url: OASIS + 'vts-sleep-2' }, match: /\bvts sleep ?0?2\b/,
      es: {
        what: 'Sonido digital con varios graves, de 27.5 a 44 Hz, hecho por una marca de equipo vibroacústico.',
        use: 'Para acostarte y soltar el cuerpo antes de dormir.',
        feel: 'Sus graves son para sentirse. La bocina de un teléfono no los alcanza: usa la cama o una bocina con buenos graves.',
        proof: 'No encontramos un estudio de esta pista.'
      },
      en: {
        what: 'Digital sound with several low notes, from 27.5 to 44 Hz, made by a brand of vibroacoustic equipment.',
        use: 'To lie down and let your body go before sleep.',
        feel: 'Its low notes are meant to be felt. A phone speaker cannot reach them: use the bed or a speaker with good bass.',
        proof: 'We found no study of this track.'
      }
    },
    {
      id: 'rejuvenated-285', group: 'sleep', vibro: false, title: 'I Am Rejuvenated 285Hz', artist: 'inHarmony, Hohm', time: '11:11', hz: '285 Hz',
      link: { kind: 'spotify', url: SPOTIFY + '1To06ctYDI2wuvljf0S1kX' }, match: /\bi am rejuvenated\b/,
      es: {
        what: 'Música tranquila de inHarmony, una marca de camas y cojines vibroacústicos.',
        use: 'Para quedarte dormido. inHarmony también usa 285 Hz en su video largo para dormir.',
        feel: 'La nota de 285 Hz se oye más de lo que se siente: las camas mueven de unos 200 Hz para abajo.',
        proof: 'Que 285 Hz rejuvenezca es una creencia; no encontramos pruebas.'
      },
      en: {
        what: 'Calm music by inHarmony, a brand of vibroacoustic beds and cushions.',
        use: 'For falling asleep. inHarmony also uses 285 Hz in its long sleep video.',
        feel: 'You hear the 285 Hz note more than you feel it: beds move from about 200 Hz down.',
        proof: 'That 285 Hz rejuvenates is a belief; we found no proof.'
      }
    },

    // ----- Stress and relaxing -----
    {
      id: 'weightless', group: 'relax', vibro: false, top: true, title: 'Weightless, Part 1', artist: 'Marconi Union', time: '8:06', hz: null,
      link: { kind: 'spotify', url: SPOTIFY + '2UZZtkoLOg7IHxeTAdPFvd' }, match: /\bweightless\b(?!.*\b(part|pt) ?([2-9]|1\d)\b)/,
      es: {
        what: 'La canción para relajarse más famosa: unos 570 millones de reproducciones en Spotify. Hecha con una terapeuta de sonido.',
        use: 'Para un descanso de 8 minutos, de día o antes de acostarte.',
        feel: 'Es para oír; no se hizo para camas.',
        proof: 'Es la mejor respaldada de esta lista para calmar los nervios. Antes de una cesárea, 35 mujeres que la oyeron quedaron más tranquilas que las que no oyeron nada. A 57 estudiantes los calmó más que el silencio en una medida del cuerpo, igual en el pulso y menos en la respiración. Y en 157 personas que esperaban una anestesia no hubo diferencia clara con un sedante, aunque el cambio con la música fue muy pequeño.'
      },
      en: {
        what: 'The most famous relaxation track: about 570 million plays on Spotify. Made with a sound therapist.',
        use: 'For an 8-minute break, during the day or before bed.',
        feel: 'Made for listening, not for beds.',
        proof: 'It has the best evidence on this list for calming nerves. Before a caesarean, 35 women who heard it felt calmer than those who heard nothing. It calmed 57 students more than silence on one body measure, the same on heart rate and less on breathing. And in 157 people waiting for anaesthesia there was no clear difference from a sedative, although the change with the music was very small.'
      }
    },
    {
      id: 'deep-alpha-13', group: 'relax', vibro: false, title: 'Deep Alpha 2.0, Pt. 13', artist: 'Steven Halpern, Jorge Alfano', time: '7:25', hz: null,
      link: { kind: 'spotify', url: SPOTIFY + '15YRdkm1rfMIlvjCjYpbXt' }, match: /\bdeep alpha\b.*\b(pt|part) ?13\b/,
      es: {
        what: 'Flauta de bambú y piano eléctrico. Es la más escuchada de Steven Halpern: unos 31 millones de reproducciones.',
        use: 'Para relajarte o meditar.',
        feel: 'Es para oír. Los 8 Hz que anuncia son un ritmo, no un grave que la cama mueva.',
        proof: 'No encontramos un estudio de esta pista.'
      },
      en: {
        what: 'Bamboo flute and electric piano. Steven Halpern\'s most played track: about 31 million plays.',
        use: 'To relax or meditate.',
        feel: 'Made for listening. The 8 Hz it announces is a rhythm, not a low note the bed can move.',
        proof: 'We found no study of this track.'
      }
    },
    {
      id: 'cosmic-consciousness', group: 'relax', vibro: false, headphones: true, title: 'Cosmic Consciousness', artist: 'Barry Goldstein, Hemi-Sync', time: '1:00:01', hz: null,
      link: { kind: 'spotify', url: SPOTIFY + '12msLcR21Z1W1SvS5FUvLh' }, match: /^(\d+ )?cosmic consciousness$|^(?=.*\bcosmic consciousness\b)(?=.*\b(goldstein|hemi ?sync)\b)/,
      es: {
        what: 'Una hora seguida de teclados y sintetizadores. Tiene más de un millón de reproducciones en Spotify.',
        use: 'Para una sesión larga de relajación o para meditar.',
        feel: 'Es para oír. Lleva pulsos que necesitan audífonos.',
        proof: 'No encontramos un estudio de esta pista.'
      },
      en: {
        what: 'One hour in one piece, with keyboards and synthesizers. It has over a million plays on Spotify.',
        use: 'For a long relaxation session or to meditate.',
        feel: 'Made for listening. It carries pulses that need headphones.',
        proof: 'We found no study of this track.'
      }
    },
    {
      id: 'deep-relaxation-one', group: 'relax', vibro: true, title: 'Deep Relaxation One', artist: 'Jeffrey Thompson', time: '30:56', hz: null,
      link: { kind: 'spotify', url: SPOTIFY + '5UWMUlEip6IsnYW3MDX1wU' }, match: thompson('deep relaxation'),
      es: {
        what: 'Media hora seguida, de 1999. Es del autor de Delta Sleep One, que también diseña mesas y sillones de sonido.',
        use: 'Para un descanso largo, o para bajar el ritmo antes de dormir.',
        feel: 'El autor dice que su música también está hecha para sentirse en sus mesas de sonido. No publica qué graves lleva.',
        proof: 'No encontramos un estudio de esta pista.'
      },
      en: {
        what: 'Half an hour in one piece, from 1999. By the author of Delta Sleep One, who also designs sound tables and chairs.',
        use: 'For a long rest, or to slow down before sleep.',
        feel: 'The author says his music is also made to be felt on his sound tables. He does not publish its low notes.',
        proof: 'We found no study of this track.'
      }
    },
    {
      id: 'vts-relax-1', group: 'relax', vibro: true, title: 'VTS Relax 1', artist: 'Sound Oasis', time: '14 min', hz: '40–68 Hz',
      link: { kind: 'store', url: OASIS + 'vts-relax-1' }, match: /\bvts relax ?0?1\b/,
      es: {
        what: 'Olas del mar con teclados, voz y guitarra, sobre graves de alrededor de 40, 52 y 68 Hz. La hace una marca de equipo vibroacústico.',
        use: 'Para bajar el estrés en tu cama vibroacústica, de día o antes de dormir.',
        feel: 'Sus graves son para sentirse. La bocina de un teléfono no los alcanza: usa la cama o una bocina con buenos graves.',
        proof: 'No encontramos un estudio de esta pista.'
      },
      en: {
        what: 'Ocean waves with keyboards, voice and guitar, over low notes around 40, 52 and 68 Hz. Made by a brand of vibroacoustic equipment.',
        use: 'To ease stress on your vibroacoustic bed, during the day or before sleep.',
        feel: 'Its low notes are meant to be felt. A phone speaker cannot reach them: use the bed or a speaker with good bass.',
        proof: 'We found no study of this track.'
      }
    },
    {
      id: 'la-marea', group: 'relax', vibro: true, title: 'La Marea', artist: 'SLEEP_LAB', time: '24:00', hz: '43.65 Hz',
      link: null, match: /^(?=.*\bla marea\b)(?=.*\b(cama|sleep ?lab)\b)|^la marea$/,
      es: {
        what: 'Pieza original de SLEEP_LAB, creada con inteligencia artificial: orquesta con muestras de instrumentos reales y un poco de voz sin palabras.',
        use: 'Para un descanso largo, despierto, en tu cama vibroacústica. No está hecha para dormir.',
        feel: 'Lleva un grave fijo de 43.65 Hz, pensado para sentirse en la cama. La música crece hacia la mitad y luego baja: empieza con volumen bajo.',
        proof: 'Es una pieza nueva: ningún estudio la ha probado.'
      },
      en: {
        what: 'An original SLEEP_LAB piece, created with artificial intelligence: an orchestra made from samples of real instruments and a little wordless voice.',
        use: 'For a long rest, awake, on your vibroacoustic bed. It is not made for sleep.',
        feel: 'It has a steady low note at 43.65 Hz, meant to be felt on the bed. The music grows towards the middle and then settles: start at a low volume.',
        proof: 'It is a new piece: no study has tested it.'
      }
    },
    {
      id: 'la-luz-que-vuelve', group: 'relax', vibro: true, title: 'La Luz Que Vuelve', artist: 'SLEEP_LAB', time: '12:14', hz: '43.65 Hz',
      link: null, match: /\bla luz que vuelve\b/,
      es: {
        what: 'Pieza original de SLEEP_LAB para cuerdas, creada con inteligencia artificial y muestras de instrumentos reales.',
        use: 'Para un descanso de 12 minutos, despierto. No está hecha para dormir.',
        feel: 'Se puede oír en el teléfono y sentir en la cama: lleva un grave fijo de 43.65 Hz. Crece hasta el minuto 8 y luego baja: empieza con volumen bajo.',
        proof: 'Es una pieza nueva: ningún estudio la ha probado.'
      },
      en: {
        what: 'An original SLEEP_LAB piece for strings, created with artificial intelligence and samples of real instruments.',
        use: 'For a 12-minute rest, awake. It is not made for sleep.',
        feel: 'You can hear it on the phone and feel it on the bed: it has a steady low note at 43.65 Hz. It grows until minute 8 and then settles: start at a low volume.',
        proof: 'It is a new piece: no study has tested it.'
      }
    },
    journeyPart(1, 'dawn', 'Dawn', '9:47', 'Para empezar un descanso largo: el disco completo dura una hora.', 'To start a long rest: the whole album lasts one hour.'),
    journeyPart(2, 'journey', 'Journey', '8:26', 'Para un descanso de unos 8 minutos.', 'For a break of about 8 minutes.'),
    journeyPart(3, 'heart', 'Song of the Heart', '9:54', 'Para un descanso de 10 minutos, de día o antes de acostarte.', 'For a 10-minute break, during the day or before bed.'),
    journeyPart(4, 'enchantment', 'Enchantment', '8:51', 'Para un descanso de unos 9 minutos.', 'For a break of about 9 minutes.'),
    journeyPart(5, 'poem', 'Poem', '3:14', 'Para una pausa corta: es la más breve del disco.', 'For a short pause: it is the shortest on the album.'),
    journeyPart(6, 'twilight', 'Twilight', '5:15', 'Para una pausa de 5 minutos.', 'For a 5-minute pause.'),
    journeyPart(7, 'night', 'Night', '14:56', 'Para cerrar el día: es la última del disco y la más larga.', 'To close the day: it is the last on the album and the longest.'),
    {
      id: 'aligned-174', group: 'relax', vibro: true, title: 'My Body Is Aligned 174Hz', artist: 'inHarmony, Hohm', time: '11:11', hz: '174 Hz',
      link: { kind: 'spotify', url: SPOTIFY + '0ln0dCfsaNEsPlZGK1QZmg' }, match: /\bmy body is aligned\b/,
      es: {
        what: 'Música de inHarmony, una marca de camas y cojines vibroacústicos.',
        use: 'Para soltar el cuerpo al acostarte, antes de poner una de dormir.',
        feel: '174 Hz está en la parte alta de lo que una cama mueve; inHarmony dice que las suyas llegan a unos 200 Hz.',
        proof: 'Que 174 Hz "alinee" el cuerpo es una creencia; no encontramos pruebas.'
      },
      en: {
        what: 'Music by inHarmony, a brand of vibroacoustic beds and cushions.',
        use: 'To let your body go as you lie down, before a sleep track.',
        feel: '174 Hz is near the top of what a bed can move; inHarmony says its own reach about 200 Hz.',
        proof: 'That 174 Hz "aligns" the body is a belief; we found no proof.'
      }
    },

    // ----- Pure vibration -----
    {
      id: 'vts-study-2', group: 'pure', vibro: true, title: 'VTS Research Study 2', artist: 'Sound Oasis', time: '31 min', hz: '40 Hz',
      link: { kind: 'store', url: OASIS + 'vts-research-study-2' }, match: /\bvts research study ?0?2\b/,
      es: {
        what: 'Vibración de 40 Hz que sube y baja, con un sonido más agudo que pulsa al mismo ritmo.',
        use: 'Para sentir la vibración de 40 Hz. No es música ni está hecha para dormir: mejor de día.',
        feel: 'Se siente en la cama y también se oye un sonido que pulsa. Empieza con la vibración baja y con 10 minutos.',
        proof: 'El fabricante dice que es la pista de un estudio. Aquí es solo para sentir la vibración: no trata ninguna enfermedad.'
      },
      en: {
        what: 'A 40 Hz vibration that rises and falls, with a higher sound pulsing at the same rate.',
        use: 'To feel the 40 Hz vibration. It is not music and it is not made for sleep: better by day.',
        feel: 'You feel it on the bed and also hear a pulsing sound. Start with low vibration and 10 minutes.',
        proof: 'The maker says it is the track from a study. Here it is only for feeling the vibration: it does not treat any illness.'
      }
    },
    {
      id: 'vts-study-3', group: 'pure', vibro: true, silent: true, title: 'VTS Research Study 3', artist: 'Sound Oasis', time: '31 min', hz: '30 Hz',
      link: { kind: 'store', url: OASIS + 'vts-research-study-3' }, match: /\bvts research study ?0?3\b/,
      es: {
        what: 'Solo vibración de 30 Hz que sube y baja. No tiene música.',
        use: 'Para sentir la vibración en silencio.',
        feel: 'No se oye nada, y así debe ser: solo se siente en la cama.',
        proof: 'El fabricante dice que copia la pista de un estudio. Aquí es solo para sentir la vibración: no trata ninguna enfermedad.'
      },
      en: {
        what: 'Only a 30 Hz vibration that rises and falls. There is no music.',
        use: 'To feel the vibration in silence.',
        feel: 'You will not hear anything, and that is how it should be: you only feel it on the bed.',
        proof: 'The maker says it copies the track from a study. Here it is only for feeling the vibration: it does not treat any illness.'
      }
    },

    // ----- Meditate / ambient -----
    {
      id: 'integration', group: 'meditate', vibro: false, title: 'Integration', artist: 'Equanimous, Ruby Chase, Bliss Looper, OPUS', time: '2:54', hz: null,
      link: { kind: 'spotify', url: SPOTIFY + '2Rdu1w66Rt2AKdbU9a5RfQ' }, match: /^(?=.*\bintegration\b)(?=.*\b(equanimous|opus|ruby chase|bliss looper)\b)/,
      es: {
        what: 'La más escuchada de OPUS: unos 4.7 millones de reproducciones. Es una canción corta, no una pista vibroacústica.',
        use: 'De ambiente, para meditar o para empezar tu rutina.',
        feel: 'Es para oír.',
        proof: 'No encontramos un estudio de esta canción.'
      },
      en: {
        what: 'OPUS\'s most played track: about 4.7 million plays. It is a short song, not a vibroacoustic track.',
        use: 'As background, to meditate or to start your routine.',
        feel: 'Made for listening.',
        proof: 'We found no study of this song.'
      }
    },
    {
      id: 'attract', group: 'meditate', vibro: false, title: 'Attract', artist: 'Equanimous, Ruby Chase, Bliss Looper, OPUS', time: '2:24', hz: null,
      link: { kind: 'spotify', url: SPOTIFY + '6eWuJ0YzMf8y2sXLFbrlCM' }, match: /^(?=.*\battract\b)(?=.*\b(equanimous|opus|ruby chase|bliss looper)\b)/,
      es: {
        what: 'Canción de los mismos artistas que Integration: unos 1.4 millones de reproducciones.',
        use: 'De ambiente, durante el día.',
        feel: 'Es para oír.',
        proof: 'No encontramos un estudio de esta canción.'
      },
      en: {
        what: 'A song by the same artists as Integration: about 1.4 million plays.',
        use: 'As background, during the day.',
        feel: 'Made for listening.',
        proof: 'We found no study of this song.'
      }
    },
    {
      id: 'cleansed-741', group: 'meditate', vibro: false, title: 'My Body Is Cleansed 741Hz', artist: 'inHarmony, Hohm', time: '11:11', hz: '741 Hz',
      link: { kind: 'spotify', url: SPOTIFY + '6LVYdS95jB6psdzH9t7FMI' }, match: /\bmy body is cleansed\b/,
      es: {
        what: 'La más escuchada de inHarmony.',
        use: 'Para meditar o para un rato tranquilo.',
        feel: 'La nota de 741 Hz se oye, no se siente en la cama.',
        proof: 'Que 741 Hz "limpie" el cuerpo es una creencia; no encontramos pruebas.'
      },
      en: {
        what: 'inHarmony\'s most played track.',
        use: 'To meditate or for a quiet moment.',
        feel: 'You hear the 741 Hz note; you do not feel it on the bed.',
        proof: 'That 741 Hz "cleanses" the body is a belief; we found no proof.'
      }
    }
  ];

  // Studies named in the notes above.
  var SOURCES = [
    { ids: ['drifting-delta'], who: 'Cordi', year: 2019, url: 'https://pmc.ncbi.nlm.nih.gov/articles/PMC6591240/' },
    { ids: ['journey-dreamland', 'floating-free'], who: 'Picard', year: 2014, url: 'https://pubmed.ncbi.nlm.nih.gov/24555178/' },
    { ids: ['delta-sleep-one'], who: 'Lazic', year: 2007, url: 'https://stanlazic.github.io/PDF/2007_Lazic_IJP.pdf' },
    { ids: ['journey-dawn', 'journey-journey', 'journey-heart', 'journey-enchantment', 'journey-poem', 'journey-twilight', 'journey-night'], who: 'Jeppesen', year: 2019, url: 'https://pubmed.ncbi.nlm.nih.gov/30915199/' },
    { ids: ['weightless'], who: 'Abarghoee', year: 2022, url: 'https://pmc.ncbi.nlm.nih.gov/articles/PMC9803568/' },
    { ids: ['weightless'], who: 'Shepherd', year: 2023, url: 'https://journals.sagepub.com/doi/abs/10.1177/03057356221081169' },
    { ids: ['weightless'], who: 'Graff', year: 2019, url: 'https://pubmed.ncbi.nlm.nih.gov/31320504/' }
  ];

  var TYPES = { mp3: 'audio/mpeg', flac: 'audio/flac', m4a: 'audio/mp4', mp4: 'audio/mp4', aac: 'audio/aac', wav: 'audio/wav', ogg: 'audio/ogg', oga: 'audio/ogg', opus: 'audio/ogg' };

  function byId(id) { for (var i = 0; i < TRACKS.length; i++) if (TRACKS[i].id === id) return TRACKS[i]; return null; }
  function inGroup(group) { return TRACKS.filter(function (t) { return t.group === group; }); }
  function sourcesFor(id) { return SOURCES.filter(function (s) { return s.ids.indexOf(id) !== -1; }); }

  function extension(name) { var m = /\.([a-z0-9]{2,4})$/i.exec(String(name || '')); return m ? m[1].toLowerCase() : ''; }
  // Phones often hand over FLAC files with an empty type, so the extension decides.
  // Playlists (.m3u8) can arrive labelled as audio, but they hold no sound.
  function mimeFor(name, type) { return TYPES[extension(name)] || (/^audio\/(?!.*mpegurl|.*scpls)/i.test(type || '') ? type : ''); }
  function isAudio(name, type) { return mimeFor(name, type) !== ''; }

  function normalize(name) {
    return String(name || '').replace(/\.[a-z0-9]{2,4}$/i, '').normalize('NFD').replace(/[\u0300-\u036f]/g, '')
      .toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
  }
  // Which song of the catalogue a file is, by its name. Null when it is another song.
  function matchTrack(name) {
    var n = normalize(name);
    for (var i = 0; i < TRACKS.length; i++) if (TRACKS[i].match.test(n)) return TRACKS[i].id;
    return null;
  }
  // Id for a song that is not in the catalogue: same name and size means same file.
  function otherId(name, size) { return 'other:' + normalize(name) + ':' + (size || 0); }
  function prettyName(name) { return String(name || '').replace(/\.[a-z0-9]{2,4}$/i, '').replace(/_+/g, ' ').trim() || String(name || ''); }

  // What to do with the chosen files: which to save, which repeat and which are not audio.
  // `target` is the song whose own "load" button was used: it wins when the file name says nothing.
  // `have` is what is already kept and works: { id: size in bytes }.
  function planImport(files, have, target) {
    var one = files.length === 1, seen = {}, plan = { save: [], repeated: [], ignored: [], empty: [] };
    Array.prototype.forEach.call(files, function (f) {
      if (!isAudio(f.name, f.type)) { plan.ignored.push(f); return; }
      if (!f.size) { plan.empty.push(f); return; } // cloud file the phone has not downloaded yet
      var track = matchTrack(f.name) || (one && byId(target) ? target : null), id = track || otherId(f.name, f.size);
      // The same file again is skipped, wherever it was put (only + moves it); a different one (say, the MP3 of a FLAC) takes its place
      if (seen[id] || (have && (have[id] === f.size || (!(one && target) && have[otherId(f.name, f.size)])))) { plan.repeated.push(f); return; }
      seen[id] = true;
      plan.save.push({ id: id, track: track, file: f, type: mimeFor(f.name, f.type) });
    });
    return plan;
  }

  // The song before (-1) or after (+1) in a list of ids, or null at the ends.
  function neighbour(ids, current, step) {
    var i = ids.indexOf(current);
    if (i === -1) return null;
    return ids[i + step] || null;
  }

  function fmtTime(sec) {
    if (!isFinite(sec) || sec < 0) sec = 0;
    sec = Math.floor(sec);
    var h = Math.floor(sec / 3600), m = Math.floor((sec % 3600) / 60), s = sec % 60;
    return (h ? h + ':' + String(m).padStart(2, '0') : m) + ':' + String(s).padStart(2, '0');
  }
  function fmtSize(bytes) {
    var mb = (bytes || 0) / 1e6;
    return mb >= 1000 ? (mb / 1000).toFixed(1) + ' GB' : (mb >= 10 ? Math.round(mb) : Math.max(0.1, mb).toFixed(1)) + ' MB';
  }

  var api = {
    GROUPS: GROUPS, TRACKS: TRACKS, SOURCES: SOURCES, byId: byId, inGroup: inGroup, sourcesFor: sourcesFor,
    normalize: normalize, matchTrack: matchTrack, otherId: otherId, prettyName: prettyName, mimeFor: mimeFor, isAudio: isAudio,
    planImport: planImport, neighbour: neighbour, fmtTime: fmtTime, fmtSize: fmtSize
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  global.VibroCore = api;
})(typeof window !== 'undefined' ? window : globalThis);
