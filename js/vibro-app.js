/*
 * SLEEP_LAB "Vibroacústica": the song list with notes, and a player. The app ships no
 * recordings. Songs come from two places:
 *  - `songs`: files on this device. Chosen from the phone (Dropbox, iCloud, downloads...) or
 *    kept here from the cloud, in IndexedDB. The app never uploads them.
 *  - `cloud.songs`: the owner's private collection, behind a password (worker/index.mjs). Where
 *    that server does not exist, the app works with the files on the device alone.
 * Catalogue and logic live in js/vibro-core.js; this file is only UI, storage and playback.
 */
(function () {
  'use strict';
  var V = window.VibroCore;
  var root = document.getElementById('vb-root');
  var section = document.getElementById('vibro-section');
  var picker = document.getElementById('vb-file');
  var homeCta = document.getElementById('home-vibro-cta');
  if (!V || !root || !section || !picker) return;

  var PREFS_KEY = 'sleepLabVibro';
  var DB_NAME = 'sleepLabVibro';
  var FADE_SECONDS = 30;
  var NEW_SESSION_MS = 10 * 60000; // after a pause this long, the timer starts over; after a silence this long, music does not come back by itself
  var API = '/api/music/';
  var CLOUD_KEY = 'sleepLabVibroNube';
  var RETRY_MS = [1000, 4000, 10000, 20000]; // waits before asking again for a song that was cut off
  var ASK_MS = 12000;          // on a connection that hangs, the list and the password do not wait longer

  var songs = {};              // id -> { id, track, name, size, type, added, blob, session, cloud }
  var loaded = null;           // promise of the first read of the device storage
  var prefs = loadPrefs();
  var ui = { open: {}, busy: null, note: '', target: null, focus: null, toastTimer: null, waiting: false, drag: false };
  var player = { id: null, url: null, left: null, last: 0, pausedAt: 0, dir: 0, retried: false, owner: false, cuts: 0, startAt: 0, retry: null, turn: 0, at: 0, heard: 0, sounded: false, sound: 0 };
  // heard: when it last sounded; sounded: whether this song did; sound: for how many seconds since the last cut
  // state: unknown | none (no server here) | locked | open | offline (there is one, but it cannot be reached)
  var cloud = { state: 'unknown', songs: {}, here: false, short: false, tries: 0, checking: null, error: '', sending: false };
  knownCloud();

  // =====================================================================
  // Text
  // =====================================================================
  var STR = {
    es: {
      'title': 'Vibroacústica',
      'subtitle': 'Música para dormir, bajar el estrés y sentir tu cama vibroacústica.',
      'top': 'Recomendada',
      'legend.top': 'La estrella marca las más recomendadas: tienen algún estudio a favor y son de las más escuchadas. Son estudios pequeños, así que a ti puede gustarte más otra.',
      'mark': 'Se siente en la cama',
      'legend': 'Este símbolo marca las hechas para sentirse en la cama: vienen de una marca de camas o equipo vibroacústico, o las hicimos nosotros para la cama. Cuando la marca publica su nota, no es demasiado aguda para mover la cama.',
      'legend.more': 'En cada área van primero las que tienen mejor respaldo y después las más escuchadas. Cuáles se sienten en la cama lo tomamos de lo que publica cada autor; no medimos los archivos.',
      'mine': 'Tus canciones',
      'mine.why': 'Estas grabaciones son de sus autores, por eso la app no las trae incluidas. Si ya las tienes, cárgalas una vez: se guardan solo en este teléfono y nadie más las ve.',
      'mine.count': '{n} de {total} canciones cargadas', 'mine.others': 'y {n} más tuyas', 'mine.others.1': 'y 1 más tuya', 'mine.size': '{s} en este teléfono',
      'lock': 'Las canciones ya están aquí. Escribe la contraseña y salen listas para tocar.', 'lock.one': 'Escribir la contraseña para tocar {t}', 'lock.label': 'Contraseña de la música', 'lock.show': 'Ver', 'lock.hide': 'Ocultar', 'lock.enter': 'Entrar', 'lock.wait': 'Revisando…',
      'lock.bad': 'Esa no es la contraseña. Revísala e inténtalo otra vez.', 'lock.many': 'Fueron muchos intentos seguidos. Espera un minuto y prueba otra vez.', 'lock.net': 'No pudimos conectar. Revisa tu internet e inténtalo otra vez.',
      'lock.own': 'No hace falta si tienes la contraseña. Si no la tienes, puedes cargar tus propios archivos: se guardan solo en este teléfono y nadie más los ve.',
      'open': '{n} canciones listas para tocar', 'open.1': '1 canción lista para tocar', 'open.help': 'Suenan por internet. Para que una no se corte en la noche, o para oírla sin internet, abre su «Saber más» y guárdala en este teléfono.', 'open.ok': 'Listo: ya puedes tocar tus canciones.',
      'offline': 'No pudimos conectar con tu música. Revisa tu internet.', 'offline.again': 'Intentar otra vez', 'offline.n': '{n} canciones suenan sin internet', 'offline.n.1': '1 canción suena sin internet', 'offline.n.0': 'No hay canciones guardadas en este teléfono',
      'kept.count': '{n} guardadas en este teléfono ({s})', 'kept.count.1': '1 guardada en este teléfono ({s})',
      'keep': 'Guardar en este teléfono ({s})', 'keep.busy': 'Guardando «{t}» ({s})… Deja la pantalla prendida y la app abierta.', 'keep.done': 'Listo: «{t}» ya suena sin internet.', 'keep.hidden': 'No se pudo guardar «{t}»: se apagó la pantalla o saliste de la app. Inténtalo otra vez y déjala abierta.', 'keep.space': 'No se pudo guardar «{t}»: falta espacio en este teléfono o es modo privado.', 'keep.net': 'No se pudo guardar «{t}»: se cortó el internet. Inténtalo otra vez.',
      'exit': 'Salir y pedir la contraseña otra vez', 'exit.ask': '¿Salir? Para oír tu música por internet habrá que escribir otra vez la contraseña.', 'exit.kept': 'Las que guardaste en este teléfono seguirán sonando sin contraseña. Para borrarlas usa «Quitar todas de este teléfono».', 'exit.done': 'Listo. Para oírla por internet se pide la contraseña.', 'exit.fail': 'No se pudo salir: revisa tu internet e inténtalo otra vez.', 'phone': 'Agregar canciones desde este teléfono',
      'net.wait': 'Se cortó el internet. Intentando seguir…', 'err.net': 'No se pudo tocar «{t}»: no hay buena conexión.', 'err.locked': 'Tu sesión terminó. Escribe otra vez la contraseña para seguir oyendo.', 'loading': 'Cargando…', 'here': 'en este teléfono', 'file.cloud': 'Guardada en este teléfono: {name} ({size})', 'remove.ask.cloud': '¿Quitar «{t}» de este teléfono?', 'again.open': 'Podrás seguir oyéndola por internet.', 'again.offline': 'Sin internet ya no podrás oírla.', 'again.offline.n': 'Sin internet ya no podrás oírlas.', 'again.locked': 'Para volver a oírla se pide la contraseña.', 'again.locked.n': 'Para volver a oírlas se pide la contraseña.', 'short': 'La contraseña de la música es muy corta: en Cloudflare, cámbiala por una de 8 letras o más.',
      'load': 'Cargar mis canciones', 'load.more': 'Cargar más', 'load.one': 'Cargar {t}',
      'busy': 'Guardando {i} de {n}… No cierres la app.', 'reading': 'Buscando tus canciones…',
      'how': 'Cómo cargarlas desde Dropbox',
      'how.1': 'Ten la app de Dropbox en tu teléfono, con tu cuenta abierta.',
      'how.2': 'Toca «{b}». Si sale un menú con fotos y video, elige la opción de archivos. Luego busca Dropbox: en iPhone está en «Explorar»; en Android, en el menú de tres rayas.',
      'how.3': 'Entra a tu carpeta, marca las canciones y toca «Abrir». Si las tienes en varias carpetas, repite con cada una. Usa wifi: son archivos grandes.',
      'how.ios': 'En iPhone: si no sale Dropbox, abre la app Archivos, toca «Explorar», los tres puntos, «Editar» y actívalo. Agrega primero esta app a tu pantalla de inicio y carga ahí las canciones: Safari puede borrarlas si pasas 7 días sin abrir la página.',
      'how.one': 'Cada canción se acomoda sola por el nombre de su archivo. Si una queda en «Otras tuyas» y está en nuestra lista, vuelve a cargarla con el botón + de su canción. Haz lo mismo, una por una, si no te deja marcar varias. Si te pide permiso para la cámara o el micrófono, puedes decir que no: aquí no se usan.',
      'done': 'Listo: {n} cargadas.', 'done.1': 'Listo: 1 cargada.', 'done.0': 'No se cargó ninguna nueva.',
      'done.repeated': '{n} ya estaban.', 'done.repeated.1': '1 ya estaba.',
      'done.ignored': '{n} archivos no son de audio.', 'done.ignored.1': '1 archivo no es de audio.',
      'done.empty': '{n} no se pudieron leer: ábrelas primero en Dropbox para que se descarguen y vuelve a intentar.', 'done.empty.1': '1 no se pudo leer: ábrela primero en Dropbox para que se descargue y vuelve a intentar.',
      'done.session': '{n} no se pudieron guardar (falta espacio o es modo privado): suenan ahora, pero se pierden al cerrar.', 'done.session.1': '1 no se pudo guardar (falta espacio o es modo privado): suena ahora, pero se pierde al cerrar.',
      'after': 'Al terminar la canción', 'after.stop': 'Parar', 'after.next': 'Seguir con otra', 'after.repeat': 'Repetir',
      'timer': 'Apagar la música en', 'timer.0': 'Sin límite', 'timer.n': '{n} min',
      'timer.help': 'Si tu cama vibra con la música, al parar la música para también la vibración.',
      'g.sleep': 'Para dormir', 'g.sleep.d': 'Para acostarte y quedarte dormido.',
      'g.relax': 'Para el estrés y relajarte', 'g.relax.d': 'De día o antes de acostarte.', 'album': 'Disco: {name}',
      'g.pure': 'Vibración sin música', 'g.pure.d': 'No son música: son para sentir la cama.',
      'g.meditate': 'Para meditar y de ambiente', 'g.meditate.d': 'Para oír; no son de las que mueven la cama.',
      'g.other': 'Otras tuyas', 'g.other.d': 'Canciones que cargaste y no están en nuestra lista.',
      'headphones': 'con audífonos', 'silent': 'No se oye: es solo vibración.',
      'session': 'solo por ahora', 'spotify': 'Oír en Spotify', 'apple': 'Ver en Apple Music', 'store': 'Ver en Sound Oasis',
      'more': 'Saber más', 'k.what': 'Qué es', 'k.use': 'Para qué', 'k.feel': 'Cómo se siente', 'k.proof': 'Qué se sabe', 'study': 'Ver el estudio ({who}, {year})',
      'file': 'Tu archivo: {name} ({size})', 'remove': 'Quitar de este teléfono', 'remove.all': 'Quitar todas de este teléfono',
      'remove.ask': '¿Quitar «{t}» de este teléfono? Tu archivo original no se borra.', 'remove.all.ask': '¿Quitar de este teléfono las {n} canciones guardadas?', 'remove.all.ask.1': '¿Quitar de este teléfono la canción guardada?', 'remove.all.online': 'Las de tu música se pueden seguir oyendo por internet.', 'remove.all.own': 'Tus archivos originales no se borran.', 'removed': 'Listo, se quitó.', 'remove.fail': 'No se pudo quitar. Cierra la app, ábrela otra vez e inténtalo de nuevo.',
      'play': 'Tocar {t}', 'pause': 'Pausar {t}', 'prev': 'Anterior', 'next': 'Siguiente', 'close': 'Parar y cerrar', 'seek': 'Punto de la canción', 'of': '{a} de {b}', 'left': 'Se apaga en {t}', 'playing': 'Sonando',
      'err.play': 'Este teléfono no pudo tocar «{t}». Cárgala otra vez, o carga la versión MP3.', 'err.read': 'No pudimos leer tus canciones. Cierra la app y ábrela otra vez.', 'timer.end': 'Se cumplió el tiempo: música apagada.',
      'care': 'Ten cuidado con la vibración',
      'care.1': 'Empieza con la vibración baja y unos 10 minutos. Sube poco a poco, solo si te sientes bien.',
      'care.2': 'Para dormir, usa «Apagar la música en», así la cama no vibra toda la noche.',
      'care.3': 'No uses la vibración si tienes marcapasos u otro implante, epilepsia o trombosis, durante el embarazo, o si te operaron o te lastimaste hace poco.',
      'foot': 'Datos de cada canción revisados en diciembre de 2026. La app no vende música ni gana nada con los enlaces.',
      'home.text': '{n} canciones para dormir, bajar el estrés y sentir tu cama, con una nota para conocer cada una.', 'home.btn': 'Abrir Vibroacústica'
    },
    en: {
      'title': 'Vibroacoustic',
      'subtitle': 'Music to sleep, ease stress and feel your vibroacoustic bed.',
      'top': 'Recommended',
      'legend.top': 'The star marks the ones we recommend most: they have some study in their favour and are among the most played. The studies are small, so you may like another one more.',
      'mark': 'You feel it on the bed',
      'legend': 'This symbol marks tracks made to be felt on the bed: they come from a brand of vibroacoustic beds or equipment, or we made them for the bed. When the brand publishes the note, it is not too high to move the bed.',
      'legend.more': 'In each section the ones with the best evidence come first, then the most played. Which ones you feel on the bed comes from what each author publishes; we did not measure the files.',
      'mine': 'Your songs',
      'mine.why': 'These recordings belong to their authors, so the app does not include them. If you already have them, load them once: they are kept only on this phone and nobody else sees them.',
      'mine.count': '{n} of {total} songs loaded', 'mine.others': 'plus {n} of your own', 'mine.others.1': 'plus 1 of your own', 'mine.size': '{s} on this phone',
      'lock': 'The songs are already here. Type the password and they are ready to play.', 'lock.one': 'Type the password to play {t}', 'lock.label': 'Music password', 'lock.show': 'Show', 'lock.hide': 'Hide', 'lock.enter': 'Enter', 'lock.wait': 'Checking…',
      'lock.bad': 'That is not the password. Check it and try again.', 'lock.many': 'Too many tries in a row. Wait a minute and try again.', 'lock.net': 'We could not connect. Check your internet and try again.',
      'lock.own': 'You do not need this if you have the password. If you do not, you can load your own files: they are kept only on this phone and nobody else sees them.',
      'open': '{n} songs ready to play', 'open.1': '1 song ready to play', 'open.help': 'They play over the internet. So that one does not cut off at night, or to hear it without internet, open its "Learn more" and keep it on this phone.', 'open.ok': 'Done: you can play your songs now.',
      'offline': 'We could not reach your music. Check your internet.', 'offline.again': 'Try again', 'offline.n': '{n} songs play without internet', 'offline.n.1': '1 song plays without internet', 'offline.n.0': 'There are no songs kept on this phone',
      'kept.count': '{n} kept on this phone ({s})', 'kept.count.1': '1 kept on this phone ({s})',
      'keep': 'Keep on this phone ({s})', 'keep.busy': 'Saving "{t}" ({s})… Keep the screen on and the app open.', 'keep.done': 'Done: "{t}" now plays without internet.', 'keep.hidden': '"{t}" could not be saved: the screen turned off or you left the app. Try again and keep it open.', 'keep.space': '"{t}" could not be saved: not enough space on this phone, or private mode.', 'keep.net': '"{t}" could not be saved: the internet was cut off. Try again.',
      'exit': 'Sign out and ask for the password again', 'exit.ask': 'Sign out? To hear your music over the internet, the password will have to be typed again.', 'exit.kept': 'The songs you kept on this phone will still play without the password. To delete them, use "Remove all from this phone".', 'exit.done': 'Done. The password is needed to hear it over the internet.', 'exit.fail': 'It could not sign out: check your internet and try again.', 'phone': 'Add songs from this phone',
      'net.wait': 'The internet was cut off. Trying to go on…', 'err.net': '"{t}" could not be played: the connection is not good.', 'err.locked': 'Your session ended. Type the password again to keep listening.', 'loading': 'Loading…', 'here': 'on this phone', 'file.cloud': 'Kept on this phone: {name} ({size})', 'remove.ask.cloud': 'Remove "{t}" from this phone?', 'again.open': 'You can still hear it over the internet.', 'again.offline': 'Without internet you will not be able to hear it.', 'again.offline.n': 'Without internet you will not be able to hear them.', 'again.locked': 'The password is needed to hear it again.', 'again.locked.n': 'The password is needed to hear them again.', 'short': 'The music password is too short: in Cloudflare, change it to one with 8 characters or more.',
      'load': 'Load my songs', 'load.more': 'Load more', 'load.one': 'Load {t}',
      'busy': 'Saving {i} of {n}… Do not close the app.', 'reading': 'Looking for your songs…',
      'how': 'How to load them from Dropbox',
      'how.1': 'Have the Dropbox app on your phone, signed in to your account.',
      'how.2': 'Tap "{b}". If a menu with photos and video appears, choose the files option. Then look for Dropbox: on iPhone it is under "Browse"; on Android, in the three-line menu.',
      'how.3': 'Open your folder, select the songs and tap "Open". If they are in several folders, repeat with each one. Use Wi-Fi: the files are large.',
      'how.ios': 'On iPhone: if Dropbox is not there, open the Files app, tap "Browse", the three dots, "Edit" and turn it on. Add this app to your home screen first and load the songs there: Safari may delete them if you go 7 days without opening the page.',
      'how.one': 'Each song sorts itself by its file name. If one lands in "Others of yours" but is on our list, load it again with the + button of its song. Do the same, one by one, if it does not let you select several. If it asks for the camera or the microphone, you can say no: they are not used here.',
      'done': 'Done: {n} loaded.', 'done.1': 'Done: 1 loaded.', 'done.0': 'No new songs were loaded.',
      'done.repeated': '{n} were already here.', 'done.repeated.1': '1 was already here.',
      'done.ignored': '{n} files are not audio.', 'done.ignored.1': '1 file is not audio.',
      'done.empty': '{n} could not be read: open them in Dropbox first so they download, then try again.', 'done.empty.1': '1 could not be read: open it in Dropbox first so it downloads, then try again.',
      'done.session': '{n} could not be saved (not enough space, or private mode): they play now but are lost when you close.', 'done.session.1': '1 could not be saved (not enough space, or private mode): it plays now but is lost when you close.',
      'after': 'When the song ends', 'after.stop': 'Stop', 'after.next': 'Play another', 'after.repeat': 'Repeat',
      'timer': 'Turn the music off in', 'timer.0': 'No limit', 'timer.n': '{n} min',
      'timer.help': 'If your bed vibrates with the music, it stops when the music stops.',
      'g.sleep': 'For sleep', 'g.sleep.d': 'To lie down and fall asleep.',
      'g.relax': 'For stress and to relax', 'g.relax.d': 'During the day or before bed.', 'album': 'Album: {name}',
      'g.pure': 'Vibration without music', 'g.pure.d': 'Not music: they are for feeling the bed.',
      'g.meditate': 'To meditate and as background', 'g.meditate.d': 'For listening; these are not the ones that move the bed.',
      'g.other': 'Others of yours', 'g.other.d': 'Songs you loaded that are not on our list.',
      'headphones': 'with headphones', 'silent': 'You hear nothing: it is only vibration.',
      'session': 'only for now', 'spotify': 'Listen on Spotify', 'apple': 'See it on Apple Music', 'store': 'See it at Sound Oasis',
      'more': 'Learn more', 'k.what': 'What it is', 'k.use': 'What for', 'k.feel': 'How it feels', 'k.proof': 'What is known', 'study': 'See the study ({who}, {year})',
      'file': 'Your file: {name} ({size})', 'remove': 'Remove from this phone', 'remove.all': 'Remove all from this phone',
      'remove.ask': 'Remove "{t}" from this phone? Your original file is not deleted.', 'remove.all.ask': 'Remove the {n} songs kept on this phone?', 'remove.all.ask.1': 'Remove the song kept on this phone?', 'remove.all.online': 'You can still hear the ones from your music over the internet.', 'remove.all.own': 'Your original files are not deleted.', 'removed': 'Done, removed.', 'remove.fail': 'It could not be removed. Close the app, open it again and try once more.',
      'play': 'Play {t}', 'pause': 'Pause {t}', 'prev': 'Previous', 'next': 'Next', 'close': 'Stop and close', 'seek': 'Position in the song', 'of': '{a} of {b}', 'left': 'Turns off in {t}', 'playing': 'Playing',
      'err.play': 'This phone could not play "{t}". Load it again, or load the MP3 version.', 'err.read': 'We could not read your songs. Close the app and open it again.', 'timer.end': 'Time is up: music off.',
      'care': 'Be careful with vibration',
      'care.1': 'Start with low vibration and about 10 minutes. Go up little by little, only if you feel well.',
      'care.2': 'To sleep, use "Turn the music off in", so the bed does not vibrate all night.',
      'care.3': 'Do not use the vibration if you have a pacemaker or other implant, are pregnant, have epilepsy or thrombosis, or had a recent operation or injury.',
      'foot': 'Song details checked in December 2026. The app does not sell music and earns nothing from the links.',
      'home.text': '{n} songs to sleep, ease stress and feel your bed, with a note about each one.', 'home.btn': 'Open Vibroacoustic'
    }
  };
  function lang() { return document.documentElement.lang === 'es' ? 'es' : 'en'; }
  function T(key, vars) {
    var s = STR[lang()][key];
    if (s == null) return key;
    return vars ? s.replace(/\{(\w+)\}/g, function (m, k) { return vars[k] != null ? vars[k] : m; }) : s;
  }
  // "1 cargada" / "3 cargadas": uses the ".1" (or ".0") text when there is one
  function Tn(key, n, vars) { return T(STR.es[key + '.' + n] ? key + '.' + n : key, Object.assign({ n: n }, vars)); }
  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
  function icon(name) { return '<i class="fa-solid fa-' + name + '" aria-hidden="true"></i>'; }
  var WAVES = '<svg class="vb-waves" viewBox="0 0 30 16" aria-hidden="true" focusable="false"><circle cx="15" cy="8" r="2.6"/><path d="M10 3.4a7 7 0 0 0 0 9.2M20 3.4a7 7 0 0 1 0 9.2M5.6 1a11.4 11.4 0 0 0 0 14M24.4 1a11.4 11.4 0 0 1 0 14"/></svg>';
  function mark() { return '<span class="vb-mark" title="' + esc(T('mark')) + '">' + WAVES + '<span class="vb-sr">' + esc(T('mark')) + '</span></span>'; }
  function star() { return '<span class="vb-top" title="' + esc(T('top')) + '">' + icon('star') + '<span class="vb-sr">' + esc(T('top')) + '</span></span>'; }

  // =====================================================================
  // Preferences and storage on the device
  // =====================================================================
  function loadPrefs() {
    var p = {};
    try { p = JSON.parse(localStorage.getItem(PREFS_KEY)) || {}; } catch (e) { /* defaults */ }
    return {
      after: ['stop', 'next', 'repeat'].indexOf(p.after) !== -1 ? p.after : 'stop',
      timer: [0, 15, 30, 60].indexOf(p.timer) !== -1 ? p.timer : 0
    };
  }
  function savePrefs() { try { localStorage.setItem(PREFS_KEY, JSON.stringify(prefs)); } catch (e) { /* only this visit */ } }

  var dbPromise = null;
  function openDb() {
    if (!dbPromise) {
      dbPromise = new Promise(function (resolve, reject) {
        var req = indexedDB.open(DB_NAME, 1);
        req.onupgradeneeded = function () {
          req.result.createObjectStore('songs', { keyPath: 'id' }); // name, size... without the audio
          req.result.createObjectStore('audio');                    // id -> Blob
        };
        req.onsuccess = function () {
          req.result.onclose = function () { dbPromise = null; };
          resolve(req.result);
        };
        req.onerror = function () { reject(req.error); };
      });
      dbPromise.catch(function () { dbPromise = null; });
    }
    return dbPromise;
  }
  // Runs `work(songsStore, audioStore)` in one transaction; resolves with the value it returned
  // (or the result of the request it returned) once the data is really on disk.
  // Phones can drop the connection while the app is in the background, so it is retried once.
  function transaction(mode, work) {
    return attempt(mode, work).catch(function (e) {
      if (e && e.name === 'QuotaExceededError') throw e;
      dbPromise = null;
      return attempt(mode, work);
    });
  }
  function attempt(mode, work) {
    return openDb().then(function (db) {
      return new Promise(function (resolve, reject) {
        var tx = db.transaction(['songs', 'audio'], mode);
        var out = work(tx.objectStore('songs'), tx.objectStore('audio'));
        tx.oncomplete = function () { resolve(out instanceof IDBRequest ? out.result : out); };
        tx.onerror = tx.onabort = function () { reject(tx.error || new Error('aborted')); };
      });
    });
  }
  function readSongs() {
    var list, keys, blobs;
    return transaction('readonly', function (s, a) { list = s.getAll(); keys = a.getAllKeys(); blobs = a.getAll(); }).then(function () {
      var byKey = {};
      keys.result.forEach(function (k, i) { byKey[k] = blobs.result[i]; });
      var taken = {};
      list.result.forEach(function (rec) { taken[rec.id] = true; });
      list.result.forEach(function (rec) {
        if (!byKey[rec.id] || songs[rec.id]) return;
        rec.blob = byKey[rec.id]; // a handle: the browser reads the disk only when it plays
        // Loaded before its song was in the list: show it in its place now; on disk it keeps its key
        var track = rec.track ? null : V.matchTrack(rec.name);
        if (track && !taken[track] && !songs[track]) { taken[track] = true; rec.key = rec.id; rec.id = rec.track = track; }
        songs[rec.id] = rec;
      });
    });
  }
  function ensureLoaded() {
    if (!loaded) {
      loaded = (window.indexedDB ? readSongs() : Promise.resolve())
        .catch(function () { loaded = null; ui.note = T('err.read'); }) // tried again on the next visit to the view
        .then(function () { ui.ready = true; render(); });
    }
    return loaded;
  }
  function keyOf(id) { return songs[id].key || id; }
  function erase(keys) { return transaction('readwrite', function (s, a) { keys.forEach(function (k) { s.delete(k); a.delete(k); }); }); }
  // `old` holds the keys of copies that this one replaces: they go only once this one is safe
  function saveSong(rec, blob, old) {
    return transaction('readwrite', function (s, a) { s.put(rec); a.put(blob, rec.id); })
      .then(function () { return transaction('readonly', function (s, a) { return a.get(rec.id); }); })
      .then(function (kept) {
        if (!kept || kept.size !== rec.size) throw new Error('not kept');
        return readable(kept).then(function (ok) { if (!ok) throw new Error('not kept'); return kept; });
      })
      .then(function (kept) { return old.length ? erase(old).then(function () { return kept; }, function () { return kept; }) : kept; });
  }
  // A file in the cloud can show its size and still not be readable (no connection, cut download)
  function readable(blob) {
    return Promise.all([blob.slice(0, 1).arrayBuffer(), blob.slice(blob.size - 1).arrayBuffer()])
      .then(function (ends) { return ends[0].byteLength === 1 && ends[1].byteLength === 1; }, function () { return false; });
  }

  // =====================================================================
  // The owner's private collection
  // =====================================================================
  // The last list seen, so that a visit without connection does not look like an empty app. An empty
  // list also says something: this address does have a collection.
  function knownCloud() {
    try {
      var list = JSON.parse(localStorage.getItem(CLOUD_KEY));
      cloud.here = Array.isArray(list);
      (list || []).forEach(function (s) { if (s && s.id && s.size > 0) cloud.songs[s.id] = s; });
    } catch (e) { /* none */ }
  }
  function online() { return Object.keys(cloud.songs).length; }
  function setCloud(state, list) {
    var before = cloud.state + Object.keys(cloud.songs).join();
    if (cloud.state === 'offline' && state === 'open') player.cuts = 0; // the connection is back: all the tries again
    cloud.state = state;
    if (list) {
      cloud.songs = {}; cloud.here = state !== 'none';
      list.forEach(function (s) { cloud.songs[s.id] = { id: s.id, name: s.name, size: s.size, type: s.type }; });
      try { if (cloud.here) localStorage.setItem(CLOUD_KEY, JSON.stringify(list)); else localStorage.removeItem(CLOUD_KEY); } catch (e) { /* only this visit */ }
    }
    if (state !== 'locked') cloud.error = '';
    if (before !== cloud.state + Object.keys(cloud.songs).join()) render();
  }
  function ask(path, options, patient) {
    var stop = new AbortController();
    if (!patient) setTimeout(function () { stop.abort(); }, ASK_MS); // once answered, this does nothing
    return fetch(API + path, Object.assign({ credentials: 'same-origin', cache: 'no-store', signal: stop.signal }, options));
  }
  function isOurs(res) { return /json/.test(res.headers.get('content-type') || ''); }
  // The session is over. If there was a list, the person was inside: say why the songs are gone.
  function shut() { if (online()) cloud.error = 'err.locked'; setCloud('locked', []); }
  function unreachable() {
    if (cloud.state === 'locked') return; // the password box stays, with whatever is typed in it
    setCloud(online() || cloud.here ? 'offline' : 'none');
    // Never reached before: it may be a slow connection, or a host without collection. Look again in silence.
    if (!cloud.here && cloud.tries++ < 3) setTimeout(function () { if (cloud.state === 'none') checkCloud(); }, 10000);
  }
  function checkCloud() {
    if (!cloud.checking) {
      cloud.checking = ask('songs').then(function (res) {
        if (isOurs(res)) {
          if (res.status === 401) return shut();
          if (res.ok) return res.json().then(function (d) { setCloud('open', d.songs); });
          if (res.status === 503) return res.json().then(function (d) { // the owner has not set a password, or a short one
            cloud.short = d.error === 'password-too-short';
            setCloud('none', []); render();
          });
        } else if (res.ok || res.status === 404) return setCloud('none', []); // another host: it answers any address with the app's own page
        unreachable();
      }).catch(unreachable).then(function () { cloud.checking = null; });
    }
    return cloud.checking;
  }
  function tryAgain() {
    toast(T('lock.wait'), true);
    ensureLoaded();
    checkCloud().then(function () {
      if (cloud.state === 'locked') showLogin();
      toast(T(cloud.state === 'open' ? 'open.ok' : cloud.state === 'locked' ? cloud.error || 'lock' : 'lock.net'));
    });
  }
  function showLogin() { var el = document.getElementById('vb-pass'); if (el && el.offsetParent) { el.scrollIntoView({ block: 'center' }); el.focus({ preventScroll: true }); } }
  function login() {
    var input = document.getElementById('vb-pass');
    if (!input || !input.value || cloud.sending) return;
    cloud.sending = true; cloud.error = ''; render();
    ask('session', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ password: input.value }) })
      .then(function (res) { return res.ok && isOurs(res) ? '' : res.status === 401 ? 'lock.bad' : res.status === 429 ? 'lock.many' : 'lock.net'; }, function () { return 'lock.net'; })
      .then(function (error) {
        cloud.sending = false; cloud.error = error;
        if (error) { render(); var again = document.getElementById('vb-pass'); if (again) { again.focus(); again.select(); } return; }
        // A check from before the password would still say "locked"
        return Promise.resolve(cloud.checking).then(checkCloud).then(function () {
          if (cloud.state === 'open') { toast(T('open.ok')); return; }
          cloud.error = 'lock.net'; render();
        });
      });
  }
  function logout() {
    var kept = Object.keys(songs).length;
    if (!window.confirm(T('exit.ask') + (kept ? ' ' + T('exit.kept') : ''))) return;
    ask('session', { method: 'DELETE' }).then(function (res) { if (!res.ok) throw new Error('exit'); }).then(function () {
      if (player.id !== null && !player.url) closePlayer();
      setCloud('locked', []); toast(T('exit.done'));
    }).catch(function () { toast(T('exit.fail')); });
  }
  // A copy on the phone, to hear the song without internet
  function keepSong(id) {
    var from = cloud.songs[id], t = V.byId(id), busy = { keep: id, hidden: false };
    if (ui.busy || !from || !t || songs[id]) return;
    ui.busy = busy; ui.note = ''; ui.focus = 'vb-more-' + id; render(); paintStatus();
    stayAwake();
    try { if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(function () {}); } catch (e) { /* optional */ }
    ask('songs/' + id, null, true).then(function (res) {
      if (res.status === 401) { shut(); throw new Error('locked'); }
      if (!res.ok) throw new Error('net');
      return res.blob();
    }).then(function (blob) {
      if (blob.size !== from.size) throw new Error('net');
      var rec = { id: id, track: id, name: from.name, size: from.size, type: from.type, added: new Date().toISOString(), cloud: true };
      return saveSong(rec, blob.slice(0, blob.size, from.type), []).then(function (kept) { rec.blob = kept; songs[id] = rec; if (cloud.state === 'offline') checkCloud(); return 'keep.done'; }, function () { return 'keep.space'; });
    }).catch(function (e) { return e && e.message === 'locked' ? 'err.locked' : busy.hidden ? 'keep.hidden' : 'keep.net'; }).then(function (result) {
      ui.busy = null; ui.note = ''; render(); toast(T(result, { t: t.title }));
      if (awake) { awake.release().catch(function () {}); awake = null; }
      if (result === 'err.locked') showLogin(); else focusOn(ui.focus);
    });
  }
  // A phone that turns its screen off stops the download. Not every phone allows this, so the text asks for it too.
  var awake = null;
  function stayAwake() {
    if (!navigator.wakeLock) return;
    navigator.wakeLock.request('screen').then(function (lock) { if (ui.busy && ui.busy.keep) awake = lock; else lock.release(); }).catch(function () {});
  }
  document.addEventListener('visibilitychange', function () {
    if (!ui.busy || !ui.busy.keep) return;
    if (document.hidden) ui.busy.hidden = true; else stayAwake();
  });

  // =====================================================================
  // Loading the person's own files
  // =====================================================================
  function isApplePhone() { return /iP(hone|ad|od)/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1); }
  // On iPhone, "audio/*" would add a menu with photos and video before Files. On
  // Android an audio filter can hide Dropbox or grey out FLAC files, so there the app sorts out
  // what is audio.
  if (isApplePhone()) picker.setAttribute('accept', '.mp3,.flac,.m4a,.aac,.wav,.ogg');

  function pick(target) {
    if (ui.busy) return;
    ui.target = target || null;
    ui.focus = target ? 'vb-play-' + target : 'vb-load';
    picker.multiple = !target;
    picker.value = '';
    picker.click();
  }
  picker.addEventListener('change', function () {
    var files = Array.prototype.slice.call(picker.files || []);
    if (files.length) importFiles(files, ui.target);
  });

  function importFiles(files, target) {
    if (ui.busy) return Promise.resolve();
    ui.busy = { i: 0, n: 0 }; ui.note = ''; render(); paintStatus();
    return ensureLoaded().then(function () {
      var have = {}, session = 0, saved = 0;
      // Songs that failed to play or could not be kept may be loaded again
      Object.keys(songs).forEach(function (id) { var s = songs[id]; if (!s.failed && !s.session) have[id] = have[V.otherId(s.name, s.size)] = s.size; });
      var plan = V.planImport(files, have, target);
      ui.note = '';
      ui.busy.n = plan.save.length;
      try { if (plan.save.length && navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(function () {}); } catch (e) { /* optional */ }
      return plan.save.reduce(function (before, item) {
        return before.then(function () {
          ui.busy.i++; paintStatus();
          var rec = { id: item.id, track: item.track, name: item.file.name, size: item.file.size, type: item.type, added: new Date().toISOString() };
          var blob = item.file.slice(0, item.file.size, item.type), stray = V.otherId(rec.name, rec.size), old = [];
          if (stray === rec.id || !songs[stray]) stray = null; // the same file, until now under "other"
          if (stray) old.push(stray);
          if (songs[rec.id] && songs[rec.id].key) old.push(songs[rec.id].key);
          return readable(blob).then(function (ok) {
            if (!ok) { plan.empty.push(item.file); return; }
            return saveSong(rec, blob, old).then(function (kept) { rec.blob = kept; return true; }, function () {
              return readable(blob).then(function (still) {
                if (!still) { plan.empty.push(item.file); return false; }
                rec.blob = blob; rec.session = true; session++;
                if (songs[rec.id]) rec.key = songs[rec.id].key; // still on disk, to be replaced next time
                return true;
              });
            }).then(function (usable) {
              if (!usable) return;
              if (player.id === rec.id || (stray && player.id === stray)) closePlayer(); // its old file is gone
              if (stray && (!rec.session || songs[stray].session)) delete songs[stray];
              songs[rec.id] = rec; saved++;
            });
          });
        });
      }, Promise.resolve()).then(function () {
        var text = [Tn('done', saved)];
        if (plan.repeated.length) text.push(Tn('done.repeated', plan.repeated.length));
        if (plan.empty.length) text.push(Tn('done.empty', plan.empty.length));
        if (plan.ignored.length) text.push(Tn('done.ignored', plan.ignored.length));
        if (session) text.push(Tn('done.session', session));
        ui.note = text.join(' ');
      });
    }).then(finish, finish);
    function finish() {
      ui.busy = null; render(); toast(ui.note);
      focusOn(ui.focus);
    }
  }

  // What is needed to hear a deleted copy again
  function again(n) { return T('again.' + (cloud.state === 'open' || cloud.state === 'offline' ? cloud.state : 'locked') + (n > 1 ? '.n' : '')); }
  function removeAll() {
    var ids = Object.keys(songs), fromCloud = ids.filter(function (id) { return songs[id].cloud; }).length;
    removeSongs(ids, Tn('remove.all.ask', ids.length) + (fromCloud ? ' ' + (cloud.state === 'open' ? T('remove.all.online') : again(ids.length)) : '') + (fromCloud < ids.length ? ' ' + T('remove.all.own') : ''));
  }
  function removeSongs(ids, question) {
    if (!window.confirm(question)) return;
    if (ids.indexOf(player.id) !== -1) closePlayer();
    var stored = ids.filter(function (id) { return !songs[id].session; });
    (stored.length ? erase(stored.map(keyOf)) : Promise.resolve())
      .then(function () {
        ids.forEach(function (id) { delete songs[id]; });
        ui.note = ''; render(); toast(T('removed'));
        focusOn(ids.length === 1 && document.getElementById('vb-play-' + ids[0]) ? 'vb-play-' + ids[0] : 'vb-load');
      }, function () { toast(T('remove.fail')); });
  }

  // =====================================================================
  // Player
  // =====================================================================
  var audio = document.createElement('audio');
  audio.preload = 'auto';
  audio.setAttribute('playsinline', '');
  // iPhone ignores volume changes from a page, so there the timer stops without a fade
  audio.volume = 0.5;
  var canFade = audio.volume === 0.5;
  audio.volume = 1;

  function available(id) { return songs[id] || cloud.songs[id]; } // the copy on the phone goes first
  function songTitle(id) { var t = V.byId(id); return t ? t.title : V.prettyName((available(id) || {}).name); }
  function songArtist(id) { var t = V.byId(id); return t ? t.artist : ''; }
  function groupOf(id) { var t = V.byId(id); return t ? t.group : 'other'; }
  function otherIds() { return Object.keys(Object.assign({}, cloud.songs, songs)).filter(function (id) { return !V.byId(id); }).sort(function (a, b) { return songTitle(a).localeCompare(songTitle(b)); }); }
  // What comes before or after the current song. Without connection the ones kept on the phone go
  // first; if there is none, the next one anyway: the connection may be back by now.
  function neighbour(dir, keptOnly) {
    var g = groupOf(player.id), ids = (g === 'other' ? otherIds() : V.inGroup(g).map(function (t) { return t.id; })).filter(function (id) { return id === player.id || available(id); });
    var kept = ids.filter(function (id) { return id === player.id || songs[id]; });
    return ((keptOnly || cloud.state === 'offline') && V.neighbour(kept, player.id, dir)) || (keptOnly ? null : V.neighbour(ids, player.id, dir));
  }
  function isPlaying() { return player.id !== null && !audio.paused && !audio.ended; }

  function toggle(id) {
    player.retried = false; player.dir = 0; player.heard = Date.now();
    if (player.id === id) { if (isPlaying()) pause(); else resume(); return; }
    var wasPlaying = isPlaying();
    open(id);
    if (!wasPlaying) player.left = null; // a new listening session: the timer starts over
    resume();
  }
  // Everything up to audio.play() runs inside the tap: phones refuse to start sound later
  function open(id) { stopRetry(); player.heard = Date.now(); player.sounded = false; load(id); }
  function load(id) {
    var old = player.url;
    player.id = id; ui.drag = false; player.startAt = 0;
    player.url = songs[id] ? URL.createObjectURL(songs[id].blob) : null; // null: it comes from the cloud
    audio.src = player.url || API + 'songs/' + id;
    if (old) URL.revokeObjectURL(old);
  }
  function resume() {
    if (typeof window.stopGuidedSession === 'function') window.stopGuidedSession(); // one sound at a time
    try { if ('audioSession' in navigator) navigator.audioSession.type = 'playback'; } catch (e) { /* older phones */ }
    audio.loop = prefs.after === 'repeat';
    if (player.pausedAt && Date.now() - player.pausedAt > NEW_SESSION_MS) player.left = null;
    player.pausedAt = 0;
    if (player.left === null && prefs.timer) player.left = prefs.timer * 60;
    player.last = Date.now();
    if (audio.error) { // it broke while it was paused, or before: ask for it again, at the same point
      var at = audio.currentTime || player.startAt;
      load(player.id); player.startAt = at;
    }
    fade();
    var started = audio.play();
    if (started) started.catch(function () { paint(); }); // a file that cannot play reports it in the 'error' event
    takeMediaSession();
    paint();
  }
  function pause() { stopRetry(); audio.pause(); paint(); }
  function step(dir) {
    var id = neighbour(dir);
    if (!id) return false;
    player.dir = dir; player.retried = false;
    open(id); resume();
    return true;
  }
  function fade() { audio.volume = canFade && player.left !== null ? Math.max(0, Math.min(1, player.left / FADE_SECONDS)) : 1; }
  function failed() {
    var id = player.id, song = songs[id], turn = player.turn;
    if (id === null) return;
    var at = player.startAt = audio.currentTime || player.startAt;
    if (!wanted(turn)) return; // resume() will load it again
    if (!player.url) { cutOff(id, at); return; }
    if (song.session || player.retried) { giveUp(id); return; }
    // After hours in the background a phone can lose its handle to a file that is still well
    // stored: read it again once before saying that it does not play.
    player.retried = true;
    transaction('readonly', function (s, a) { return a.get(keyOf(id)); }).then(function (blob) {
      if (!wanted(turn)) return;
      if (!blob) { giveUp(id); return; }
      song.blob = blob;
      load(id); player.startAt = at; resume();
    }, function () { if (wanted(turn)) giveUp(id); });
  }
  // Asked every time the app is about to make sound after waiting for something
  function wanted(turn) {
    tick(); // the wait counts for the timer; this may end it here, or see that it was too long
    if (player.turn !== turn) return false; // turned off, closed or changed meanwhile
    if (audio.paused) { stopRetry(); return false; } // the phone paused it (a call, headphones)
    return true;
  }
  // After a song that was playing, what "when the song ends" says; after one that never started, the way we were going
  function onward() { return player.sounded ? (prefs.after === 'next' ? 1 : 0) : player.dir; }
  function giveUp(id, why) {
    var dir = onward();
    if (songs[id]) songs[id].failed = true;
    if (!dir || !step(dir)) closePlayer(); // in a queue, one bad file does not end the night
    toast(T(why || 'err.play', { t: songTitle(id) }));
  }
  // A song from the cloud stopped arriving: wait a little longer each time and go on from the same point
  function cutOff(id, at) {
    var turn = player.turn;
    if (player.sound > 5) player.cuts = 0; // it did sound since the last cut
    player.sound = 0;
    // Wait for this one, until tick() stops it, if no other follows or if it would not arrive either
    var patient = cloud.state === 'offline' ? player.sounded || player.dir : player.sounded && !onward();
    if (player.cuts >= RETRY_MS.length && !patient) { giveUp(id, 'err.net'); return; }
    if (player.cuts || cloud.state === 'offline') { toast(T('net.wait'), true); ui.waiting = true; }
    player.retry = setTimeout(function () {
      checkCloud().then(function () {
        if (!wanted(turn)) return;
        if (cloud.state === 'locked') { closePlayer(); toast(T('err.locked')); if (!player.sounded) showLogin(); return; }
        // Better a song kept on the phone than a long silence
        if (cloud.state === 'offline' && player.cuts > 1 && onward() && neighbour(onward(), true)) { giveUp(id, 'err.net'); return; }
        load(id); player.startAt = at; resume();
      });
    }, RETRY_MS[Math.min(player.cuts++, RETRY_MS.length - 1)]);
  }
  // Whatever the person (or the timer) does next cancels the pending retry, or it would start music on its own
  function stopRetry() {
    clearTimeout(player.retry); player.turn++; player.cuts = 0; player.sound = 0;
    hideWaiting();
  }
  function hideWaiting() { if (ui.waiting) { ui.waiting = false; document.getElementById('sl-toast').classList.remove('on'); } }
  function closePlayer() {
    releaseMediaSession(); stopRetry();
    player.id = null; player.left = null; player.pausedAt = 0; player.startAt = 0; ui.drag = false;
    audio.pause();
    audio.removeAttribute('src'); audio.load();
    if (player.url) { URL.revokeObjectURL(player.url); player.url = null; }
    paint();
  }

  // The timer counts listening time only. It is checked with the audio's own events as well,
  // because phones slow down page timers while the screen is locked.
  function tick() {
    var now = Date.now();
    // Turned on without this app's buttons, by the phone's own controls: it is wanted just the same
    if (isPlaying() && player.pausedAt) { player.pausedAt = 0; player.heard = player.last = now; }
    var spent = (now - player.last) / 1000, moved = audio.currentTime - player.at, length = audio.duration;
    player.last = now; player.at = audio.currentTime;
    if (isPlaying() && player.left !== null) {
      player.left -= spent;
      if (player.left <= 0) { player.left = null; stopRetry(); audio.pause(); audio.volume = 1; toast(T('timer.end')); }
      else fade();
    }
    if (isPlaying()) {
      if (audio.loop && moved && isFinite(length)) moved += Math.round((spent - moved) / length) * length; // it went back to the start
      // It sounds if it is where it should be by now: not moved by hand, nor left behind while the device slept
      if (moved > 0 && moved < spent + 2 && (spent - moved < 60 || spent * 1000 < NEW_SESSION_MS)) {
        player.heard = now; player.sounded = true; player.sound += moved;
      } else if (now - player.heard > NEW_SESSION_MS) {
        // Silent for too long, by a cut or with the device asleep: it must not start by itself hours later
        var cut = player.cuts, title = songTitle(player.id);
        pause();
        if (cut) toast(T('err.net', { t: title }));
      }
    }
    paintTime();
  }
  audio.addEventListener('timeupdate', tick);
  audio.addEventListener('durationchange', paintTime);
  audio.addEventListener('waiting', paintTime);
  audio.addEventListener('loadedmetadata', function () { if (player.startAt) { audio.currentTime = player.at = player.startAt; player.startAt = 0; } });
  setInterval(function () { if (isPlaying()) tick(); }, 1000);
  audio.addEventListener('playing', function () {
    hideWaiting();
    tick();
    if (!isPlaying()) return; // it was stuck, and the device went to sleep
    paint();
    if (!player.url && cloud.state === 'offline') checkCloud(); // a song that arrives proves there is connection
  });
  audio.addEventListener('pause', function () { if (audio.ended || !audio.paused) return; player.pausedAt = Date.now(); paint(); });
  audio.addEventListener('ended', function () {
    if (prefs.after === 'next' && step(1)) return;
    audio.currentTime = 0; player.left = null; player.pausedAt = Date.now(); paint();
  });
  audio.addEventListener('error', function () { if (audio.getAttribute('src')) failed(); });
  // The sound lab, a guided session or the breathing exercise is starting: give way
  document.addEventListener('sleeplab:audiostart', function () { releaseMediaSession(); if (player.id !== null) { stopRetry(); audio.pause(); } });

  // Lock-screen controls
  var ACTIONS = {
    play: function () { if (player.id !== null && !isPlaying()) toggle(player.id); }, pause: pause, stop: function () { closePlayer(); },
    previoustrack: function () { step(-1); }, nexttrack: function () { step(1); },
    seekto: function (d) { if (d && isFinite(d.seekTime)) audio.currentTime = d.seekTime; }
  };
  function takeMediaSession() {
    if (!('mediaSession' in navigator)) return;
    player.owner = true;
    try {
      navigator.mediaSession.metadata = new MediaMetadata({
        title: songTitle(player.id), artist: songArtist(player.id), album: 'SLEEP_LAB · ' + T('title'),
        artwork: [{ src: '/icons/IMG_7864.png', sizes: '192x192', type: 'image/png' }, { src: '/icons/IMG_7865.png', sizes: '512x512', type: 'image/png' }]
      });
    } catch (e) { /* no artwork */ }
    Object.keys(ACTIONS).forEach(function (a) { setAction(a, true); });
  }
  function setAction(a, on) { try { navigator.mediaSession.setActionHandler(a, on ? ACTIONS[a] : null); } catch (e) { /* unknown action */ } }
  function releaseMediaSession() {
    if (!player.owner) return;
    player.owner = false;
    navigator.mediaSession.metadata = null;
    navigator.mediaSession.playbackState = 'none';
    try { navigator.mediaSession.setPositionState(); } catch (e) { /* older phones */ }
    Object.keys(ACTIONS).forEach(function (a) { setAction(a, false); });
  }

  // =====================================================================
  // Screen
  // =====================================================================
  function chips(action, value, options) {
    return '<div class="sl-chips">' + options.map(function (o) {
      return '<button type="button" class="sl-chip" id="vb-' + action + '-' + o[0] + '" data-vb="' + action + '" data-arg="' + o[0] + '" aria-pressed="' + (o[0] === value) + '">' + esc(o[1]) + '</button>';
    }).join('') + '</div>';
  }
  function link(url, label, cls) { return '<a class="' + (cls || '') + '" href="' + esc(url) + '" target="_blank" rel="noopener">' + esc(label) + ' ' + icon('arrow-up-right-from-square') + '</a>'; }

  function renderLogin() {
    var out = '<p>' + esc(T('lock')) + '</p><form id="vb-login" class="vb-login" novalidate><input type="text" name="username" autocomplete="username" value="SLEEP_LAB" hidden>' +
      '<label class="sl-label" for="vb-pass">' + esc(T('lock.label')) + '</label><div class="vb-pass"><input class="sl-input" type="password" id="vb-pass" name="password" autocomplete="current-password" autocapitalize="none" autocorrect="off" spellcheck="false"' + (cloud.error ? ' aria-describedby="vb-login-error"' : '') + (cloud.error === 'lock.bad' ? ' aria-invalid="true"' : '') + '>' +
      '<button type="button" class="sl-btn sl-btn-small sl-btn-quiet" id="vb-pass-show" data-vb="show-pass" aria-pressed="false">' + esc(T('lock.show')) + '</button></div>' +
      '<p class="vb-error" id="vb-login-error" role="alert">' + (cloud.error ? esc(T(cloud.error)) : '') + '</p>' +
      '<button type="submit" class="sl-btn sl-btn-primary sl-btn-block" id="vb-enter"' + (cloud.sending ? ' disabled' : '') + '>' + icon('lock-open') + ' ' + esc(T(cloud.sending ? 'lock.wait' : 'lock.enter')) + '</button></form>';
    return out;
  }
  function renderMine() {
    var ids = Object.keys(songs), some = online(), off = cloud.state === 'offline', others = ids.filter(function (id) { return !V.byId(id); }).length, n = ids.length - others;
    var size = V.fmtSize(ids.reduce(function (sum, id) { return sum + (songs[id].session ? 0 : songs[id].size); }, 0)), stored = ids.filter(function (id) { return !songs[id].session; }).length;
    var locked = cloud.state === 'locked', any = ids.length || some, main = cloud.state === 'none' && !any;
    var out = '<section class="sl-card' + (any ? '' : ' sl-card-hero') + '"><h2 class="sl-h2">' + icon('folder-open') + ' ' + esc(T('mine')) + '</h2>';
    if (some || off) {
      // "None kept" only if the phone's storage was really read
      out += '<p class="sl-lead">' + esc(off ? (ids.length || (ui.ready && loaded) ? Tn('offline.n', ids.length) : ui.ready ? '' : T('reading')) : Tn('open', otherIds().length + V.TRACKS.filter(function (t) { return available(t.id); }).length)) + '</p>';
      out += off
        ? '<p>' + esc(T('offline')) + '</p><div class="sl-row"><button type="button" class="sl-btn sl-btn-ghost" id="vb-again" data-vb="again">' + icon('rotate-right') + ' ' + esc(T('offline.again')) + '</button></div>'
        : '<p class="sl-muted sl-small">' + esc(T('open.help')) + '</p>';
      if (stored) out += '<p class="sl-muted sl-small" id="vb-kept">' + esc(Tn('kept.count', stored, { s: size })) + '</p>';
    } else if (ids.length) {
      out += '<p class="sl-lead">' + esc(T('mine.count', { n: n, total: V.TRACKS.length })) + (others ? ' ' + esc(Tn('mine.others', others)) : '') + '</p>' + (stored ? '<p class="sl-muted sl-small">' + esc(T('mine.size', { s: size })) + '</p>' : '');
    }
    if (locked) out += renderLogin();
    else if (main && cloud.short) out += '<p class="vb-error">' + esc(T('short')) + '</p>';
    else if (main) out += '<p class="sl-muted">' + esc(T('mine.why')) + '</p>';
    else if (cloud.state === 'unknown' && !any) out += '<p class="sl-muted">' + esc(T('reading')) + '</p>';
    // Loading files is only the way in when there is no collection: otherwise it waits inside its fold
    var fold = some || locked, label = fold ? 'phone' : ids.length ? 'load.more' : 'load';
    var load = '<div class="sl-row"><button type="button" class="sl-btn ' + (main ? 'sl-btn-primary sl-btn-block' : 'sl-btn-ghost') + '" id="vb-load" data-vb="load"' + (ui.busy ? ' disabled' : '') + '>' + icon('plus') + ' ' + esc(T(label)) + '</button></div>';
    if (!fold) out += load;
    out += '<p class="vb-status" id="vb-status">' + esc(statusText()) + '</p>';
    if (any) {
      out += '<p class="sl-label" id="vb-after-l">' + esc(T('after')) + '</p><div role="group" aria-labelledby="vb-after-l">' + chips('after', prefs.after, [['stop', T('after.stop')], ['next', T('after.next')], ['repeat', T('after.repeat')]]) + '</div>' +
        '<p class="sl-label" id="vb-timer-l">' + esc(T('timer')) + '</p><div role="group" aria-labelledby="vb-timer-l">' + chips('timer', prefs.timer, [0, 15, 30, 60].map(function (m) { return [m, m ? T('timer.n', { n: m }) : T('timer.0')]; })) + '</div>' +
        '<p class="sl-muted sl-small">' + esc(T('timer.help')) + '</p>';
    }
    out += '<details class="sl-details vb-how" data-key="how"' + (ui.open.how ? ' open' : '') + '><summary class="sl-label" id="vb-how">' + esc(T(fold ? 'phone' : 'how')) + '</summary>' + (locked ? '<p class="sl-muted sl-small">' + esc(T('lock.own')) + '</p>' : '') + (fold ? load : '') + '<ol class="sl-list">' +
      [1, 2, 3].map(function (i) { return '<li>' + esc(T('how.' + i, { b: T(label) })) + '</li>'; }).join('') + '</ol><p class="sl-muted sl-small">' + esc(T('how.one')) + '</p><p class="sl-muted sl-small">' + esc(T('how.ios')) + '</p>' +
      '</details>';
    out += '<div class="vb-end">';
    if (ids.length) out += '<button type="button" class="sl-btn sl-btn-small sl-btn-quiet" id="vb-remove-all" data-vb="remove-all">' + icon('trash') + ' ' + esc(T('remove.all')) + '</button>';
    if (some && cloud.state === 'open') out += '<button type="button" class="sl-btn sl-btn-small sl-btn-quiet" id="vb-exit" data-vb="exit">' + icon('lock') + ' ' + esc(T('exit')) + '</button>';
    out += '</div>';
    return out + '</section>';
  }
  function statusText() {
    if (ui.busy && ui.busy.keep) return T('keep.busy', { t: songTitle(ui.busy.keep), s: V.fmtSize(cloud.songs[ui.busy.keep] ? cloud.songs[ui.busy.keep].size : 0) });
    return ui.busy ? (ui.busy.i ? T('busy', { i: ui.busy.i, n: ui.busy.n }) : T('reading')) : ui.note;
  }
  // The card can be far up the page from the song being loaded, so the message is also shown in the toast
  function paintStatus() { var el = document.getElementById('vb-status'); if (el) el.textContent = statusText(); toast(statusText(), true); }
  function focusOn(id) {
    var el = document.activeElement && document.activeElement !== document.body ? null : document.getElementById(id);
    if (el && el.offsetParent) el.focus({ preventScroll: true });
  }

  function renderSong(id) {
    var t = V.byId(id), song = songs[id], remote = cloud.songs[id], title = songTitle(id), on = player.id === id, text = t && t[lang()], studies = t ? V.sourcesFor(id) : [];
    var meta = t ? [t.artist, t.time, t.hz, t.headphones ? T('headphones') : null] : [V.fmtSize((song || remote).size)];
    if (song && song.session) meta.push(T('session'));
    else if (song && online()) meta.push(T('here')); // tells apart the ones that play without internet
    var out = '<li class="vb-song' + (on ? ' vb-on' : '') + (albumOf(id) ? ' vb-in-album' : '') + '" data-id="' + esc(id) + '">';
    out += song || remote
      ? '<button type="button" class="vb-play" id="vb-play-' + esc(id) + '" data-vb="play" data-arg="' + esc(id) + '"></button>'
      : cloud.state === 'locked' && !Object.keys(songs).length
      ? '<button type="button" class="vb-play vb-add" id="vb-play-' + esc(id) + '" data-vb="unlock" aria-label="' + esc(T('lock.one', { t: title })) + '">' + icon('lock') + '</button>'
      : '<button type="button" class="vb-play vb-add" id="vb-play-' + esc(id) + '" data-vb="load-one" data-arg="' + esc(id) + '" aria-label="' + esc(T('load.one', { t: title })) + '"' + (ui.busy ? ' disabled' : '') + '>' + icon('plus') + '</button>';
    out += '<div class="vb-main"><h3 class="vb-title">' + esc(title) + (t && t.top ? ' ' + star() : '') + (t && t.vibro ? ' ' + mark() : '') + '</h3><p class="vb-meta">' + esc(meta.filter(Boolean).join(' · ')) + '</p>';
    if (t && t.silent) out += '<p class="vb-meta vb-silent">' + icon('volume-xmark') + ' ' + esc(T('silent')) + '</p>';
    if (t && t.link && !song && !remote) out += link(t.link.url, T(t.link.kind), 'vb-link');
    out += '<details class="sl-details vb-more" data-key="' + esc(id) + '"' + (ui.open[id] ? ' open' : '') + '><summary id="vb-more-' + esc(id) + '">' + esc(T('more')) + '<span class="vb-sr"> – ' + esc(title) + '</span></summary>';
    if (t) out += '<dl class="vb-info">' + ['what', 'use', 'feel', 'proof'].map(function (k) { return '<dt>' + esc(T('k.' + k)) + '</dt><dd>' + esc(text[k]) + '</dd>'; }).join('') + '</dl>';
    if (studies.length) out += '<p>' + studies.map(function (s) { return link(s.url, T('study', s), 'vb-link'); }).join('') + '</p>';
    if (t && t.link && (song || remote)) out += '<p>' + link(t.link.url, T(t.link.kind)) + '</p>';
    if (song) out += '<p class="sl-muted sl-small vb-file-name">' + esc(T(song.cloud ? 'file.cloud' : 'file', { name: song.name, size: V.fmtSize(song.size) })) + '</p><button type="button" class="sl-btn sl-btn-small sl-btn-quiet" id="vb-remove-' + esc(id) + '" data-vb="remove" data-arg="' + esc(id) + '">' + icon('trash') + ' ' + esc(T('remove')) + '</button>';
    else if (t && remote) out += '<button type="button" class="sl-btn sl-btn-small sl-btn-ghost" id="vb-keep-' + esc(id) + '" data-vb="keep" data-arg="' + esc(id) + '"' + (ui.busy ? ' disabled' : '') + '>' + icon('download') + ' ' + esc(T('keep', { s: V.fmtSize(remote.size) })) + '</button>';
    return out + '</details></div></li>';
  }
  // The album name goes once, above its first song
  function albumOf(id) { var t = V.byId(id); return t && t.album; }
  function albumLine(id, before) { var a = albumOf(id); return a && a !== albumOf(before) ? '<li class="vb-album">' + icon('compact-disc') + ' ' + esc(T('album', { name: a })) + '</li>' : ''; }
  function renderGroup(g, ids) {
    return '<section class="sl-card"><h2 class="sl-h2">' + icon({ sleep: 'moon', relax: 'spa', pure: 'bed', meditate: 'om', other: 'music' }[g]) + ' ' + esc(T('g.' + g)) + '</h2><p class="sl-muted sl-small">' + esc(T('g.' + g + '.d')) + '</p><ul class="vb-list">' + ids.map(function (id, i) { return albumLine(id, ids[i - 1]) + renderSong(id); }).join('') + '</ul></section>';
  }

  function topOf(id) { var el = id && document.getElementById(id); return el && el.offsetParent ? el.getBoundingClientRect().top : null; }
  function render() {
    var active = document.activeElement, focusId = active && root.contains(active) ? active.id : null, others = otherIds();
    var row = focusId || (ui.target && 'vb-play-' + ui.target), before = topOf(row), typed = document.getElementById('vb-pass');
    typed = typed && { value: typed.value, type: typed.type };
    root.innerHTML = '<header class="sl-head"><h1 class="sl-h1">' + icon('wave-square') + ' ' + esc(T('title')) + '</h1><p class="sl-muted">' + esc(T('subtitle')) + '</p></header>' +
      '<div class="vb-legend"><p>' + star() + ' ' + esc(T('legend.top')) + '</p><p>' + mark() + ' ' + esc(T('legend')) + '</p><p class="sl-muted sl-small">' + esc(T('legend.more')) + '</p></div>' +
      renderMine() +
      V.GROUPS.map(function (g) { return renderGroup(g, V.inGroup(g).map(function (t) { return t.id; })); }).join('') +
      (others.length ? renderGroup('other', others) : '') +
      '<section class="sl-card"><h2 class="sl-h2">' + icon('triangle-exclamation') + ' ' + esc(T('care')) + '</h2><ul class="sl-ev-list">' + [1, 2, 3].map(function (i) { return '<li>' + esc(T('care.' + i)) + '</li>'; }).join('') + '</ul></section>' +
      '<p class="sl-disclaimer">' + esc(T('foot')) + '</p>';
    var pass = document.getElementById('vb-pass');
    if (pass && typed) { pass.value = typed.value; showPass(typed.type === 'text'); }
    if (focusId) { var el = document.getElementById(focusId); if (el) el.focus({ preventScroll: true }); }
    // Cards above can change height: keep the row in use under the finger
    var after = topOf(row);
    if (before !== null && after !== null && after !== before) window.scrollBy({ top: after - before, behavior: 'instant' });
    if (homeCta) homeCta.setAttribute('aria-label', T('title'));
    if (homeCta) homeCta.innerHTML = '<div class="sl-home"><div class="vb-home"><h2 class="sl-h2">' + icon('wave-square') + ' ' + esc(T('title')) + '</h2><p>' + esc(T('home.text', { n: V.TRACKS.length })) + '</p><button type="button" class="sl-btn sl-btn-ghost" data-vb="view">' + esc(T('home.btn')) + '</button></div></div>';
    paint();
  }

  function showPass(on) {
    var pass = document.getElementById('vb-pass'), b = document.getElementById('vb-pass-show');
    pass.type = on ? 'text' : 'password'; b.textContent = T(on ? 'lock.hide' : 'lock.show'); b.setAttribute('aria-pressed', on);
  }

  // Player bar, always the same element, above the navigation
  var bar = document.createElement('div');
  bar.id = 'vb-bar'; bar.className = 'vb-bar'; bar.hidden = true;
  bar.setAttribute('role', 'region'); bar.setAttribute('data-no-translate', '');
  bar.innerHTML = '<div class="vb-bar-in"><div class="vb-bar-top"><p class="vb-bar-title"><b id="vb-bar-name"></b><span id="vb-bar-left"></span></p>' +
    [['prev', 'backward-step'], ['toggle', 'play'], ['next', 'forward-step'], ['close', 'xmark']].map(function (b) { return '<button type="button" class="vb-bar-btn" id="vb-bar-' + b[0] + '" data-vb="bar-' + b[0] + '">' + icon(b[1]) + '</button>'; }).join('') +
    '</div><div class="vb-bar-seek"><span id="vb-now">0:00</span><input type="range" id="vb-seek" min="0" max="1" step="1" value="0"><span id="vb-total">0:00</span></div></div>';
  document.body.appendChild(bar);
  var seek = document.getElementById('vb-seek');
  function setLabel(id, text) { var el = document.getElementById(id); el.setAttribute('aria-label', text); el.title = text; return el; }

  function paint() {
    var on = isPlaying();
    root.querySelectorAll('[data-vb="play"]').forEach(function (b) {
      var mine = b.dataset.arg === player.id, playing = mine && on;
      b.innerHTML = icon(playing ? 'pause' : 'play');
      b.setAttribute('aria-label', T(playing ? 'pause' : 'play', { t: songTitle(b.dataset.arg) }));
      b.closest('.vb-song').classList.toggle('vb-on', mine);
    });
    bar.hidden = player.id === null;
    document.body.classList.toggle('vb-has-bar', player.id !== null);
    if (player.owner) navigator.mediaSession.playbackState = on ? 'playing' : 'paused';
    if (player.id === null) return;
    var title = songTitle(player.id), prev = neighbour(-1), next = neighbour(1);
    if (player.owner) { setAction('previoustrack', !!prev); setAction('nexttrack', !!next); }
    bar.setAttribute('aria-label', T('title'));
    document.getElementById('vb-bar-name').textContent = title;
    setLabel('vb-bar-toggle', T(on ? 'pause' : 'play', { t: title })).innerHTML = icon(on ? 'pause' : 'play');
    setLabel('vb-bar-prev', T('prev')).disabled = !prev;
    setLabel('vb-bar-next', T('next')).disabled = !next;
    setLabel('vb-bar-close', T('close'));
    seek.setAttribute('aria-label', T('seek'));
    paintTime();
  }
  function paintTime() {
    if (player.id === null) return;
    var total = isFinite(audio.duration) ? audio.duration : 0, now = ui.drag ? Number(seek.value) : audio.currentTime;
    seek.max = Math.max(1, Math.floor(total));
    if (!ui.drag) seek.value = Math.floor(now);
    var a = V.fmtTime(now), b = V.fmtTime(total);
    seek.setAttribute('aria-valuetext', T('of', { a: a, b: b }));
    document.getElementById('vb-now').textContent = a;
    document.getElementById('vb-total').textContent = b;
    document.getElementById('vb-bar-left').textContent = isPlaying() && !player.url && audio.readyState < 3 ? T('loading') : player.left !== null ? T('left', { t: V.fmtTime(Math.ceil(player.left)) }) : songArtist(player.id);
    if (player.owner && total && navigator.mediaSession.setPositionState) {
      try { navigator.mediaSession.setPositionState({ duration: total, position: Math.min(total, audio.currentTime), playbackRate: 1 }); } catch (e) { /* not ready */ }
    }
  }
  seek.addEventListener('input', function () { ui.drag = true; paintTime(); });
  // Dragging back to the starting point sends no 'change', so the end of the touch also counts
  ['blur', 'pointerup', 'pointercancel', 'touchend', 'touchcancel'].forEach(function (e) {
    seek.addEventListener(e, function () { setTimeout(function () { ui.drag = false; paintTime(); }, 100); }); // 'change' may come after these
  });
  seek.addEventListener('change', function () { ui.drag = false; audio.currentTime = Number(seek.value); paintTime(); });

  function toast(msg, keep) {
    if (!msg) return;
    var el = document.getElementById('sl-toast');
    if (!el) {
      el = document.createElement('div'); el.id = 'sl-toast'; el.className = 'sl-toast'; el.setAttribute('role', 'status'); el.setAttribute('data-no-translate', '');
      document.body.appendChild(el);
    }
    el.textContent = msg; el.classList.add('on'); ui.waiting = false;
    clearTimeout(ui.toastTimer);
    if (!keep) ui.toastTimer = setTimeout(function () { el.classList.remove('on'); }, Math.max(3200, msg.length * 75));
  }

  // =====================================================================
  // Events
  // =====================================================================
  document.addEventListener('click', function (ev) {
    var b = ev.target.closest && ev.target.closest('[data-vb]');
    if (!b) return;
    var arg = b.dataset.arg;
    switch (b.dataset.vb) {
      case 'view': window.showView('vibro'); break;
      case 'load': pick(); break;
      case 'load-one': pick(arg); break;
      case 'unlock': showLogin(); break;
      case 'play': toggle(arg); break;
      case 'after': prefs.after = arg; savePrefs(); audio.loop = arg === 'repeat'; render(); break;
      case 'timer': prefs.timer = Number(arg); savePrefs(); player.left = player.id !== null && prefs.timer ? prefs.timer * 60 : null; player.last = Date.now(); audio.volume = 1; render(); break;
      case 'remove': removeSongs([arg], songs[arg].cloud ? T('remove.ask.cloud', { t: songTitle(arg) }) + ' ' + again(1) : T('remove.ask', { t: songTitle(arg) })); break;
      case 'keep': keepSong(arg); break;
      case 'show-pass': showPass(document.getElementById('vb-pass').type === 'password'); document.getElementById('vb-pass').focus(); break;
      case 'again': tryAgain(); break;
      case 'exit': logout(); break;
      case 'remove-all': removeAll(); break;
      case 'bar-toggle': toggle(player.id); break;
      case 'bar-prev': step(-1); break;
      case 'bar-next': step(1); break;
      case 'bar-close': arg = player.id; closePlayer(); if (document.activeElement) document.activeElement.blur(); focusOn('vb-play-' + arg); break;
    }
  });
  root.addEventListener('submit', function (ev) { if (ev.target.id === 'vb-login') { ev.preventDefault(); login(); } });
  window.addEventListener('online', function () { if (cloud.state !== 'open' && cloud.state !== 'unknown') checkCloud(); });
  // Remember which notes are open, so a repaint does not close them
  root.addEventListener('toggle', function (ev) { var k = ev.target.dataset && ev.target.dataset.key; if (k) ui.open[k] = ev.target.open; }, true);
  document.addEventListener('sleeplab:langchange', render);
  document.addEventListener('sleeplab:viewchange', function (ev) { if (ev.detail && ev.detail.view === 'vibro') enter(); });
  function enter() { ensureLoaded(); if (cloud.state !== 'open') checkCloud(); }

  // For tests and debugging
  window.VibroApp = {
    importFiles: importFiles,
    getState: function () {
      return {
        ready: !!ui.ready, busy: !!ui.busy, note: ui.note, prefs: Object.assign({}, prefs), id: player.id, playing: isPlaying(), left: player.left, time: audio.currentTime, duration: audio.duration, loop: audio.loop,
        cloud: { state: cloud.state, songs: Object.keys(cloud.songs), checking: !!cloud.checking }, online: player.id !== null && !player.url,
        songs: Object.keys(songs).map(function (id) { var s = songs[id]; return { id: id, track: s.track, name: s.name, size: s.size, type: s.type, session: !!s.session }; })
      };
    }
  };

  render();
  if (section.style.display !== 'none') enter();
})();
