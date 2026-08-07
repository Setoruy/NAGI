import { World } from './world.js';
import { RemoteWorld } from './remote-world.js';
import { Net, NET_STATE } from './net.js';
import { Renderer, drawSkinPreview } from './render.js';
import { Camera } from './camera.js';
import { Input } from './input.js';
import { Joystick } from './joystick.js';
import { SCHEME, SCHEMES, effectiveScheme } from './controls.js';
import { Hud } from './hud.js';
import { Music, Sfx } from './audio.js';
import { SKINS, getSkin, DEFAULT_SKIN_ID } from './skins.js';
import {
  getSave,
  setName,
  submitScore,
  getSkinId,
  setSkinId,
  isMuted,
  setMuted,
  getControlScheme,
  setControlScheme,
} from './storage.js';
import { formatScore } from './utils.js';

const MENU = 'menu';
const PLAYING = 'playing';
const DEAD = 'dead';

const SOLO = 'solo';
const ONLINE = 'online';

// Cada cuánto se le cuenta al servidor hacia dónde vas. Treinta veces por
// segundo sobra: el rumbo cambia despacio comparado con la tasa de dibujo, y
// mandar en cada cuadro sería gastar subida para repetir el mismo número.
const INPUT_HZ = 30;

// Cuánto se acerca por cuadro la serpiente predicha a la que dice el servidor.
// Más alto corrige antes pero se nota como tirón; más bajo va suave pero deja
// que la diferencia crezca.
const RECONCILE = 0.16;

const canvas = document.getElementById('game');
const ui = document.getElementById('ui');

const soloWorld = new World();
const remoteWorld = new RemoteWorld();
const net = new Net();
let world = soloWorld;      // el mundo que se está dibujando ahora mismo
let mode = SOLO;
const renderer = new Renderer();
const camera = new Camera();
const hud = new Hud(ui);
const input = new Input(canvas);
const music = new Music();
const sfx = new Sfx();

const el = {
  menu: document.getElementById('screen-menu'),
  over: document.getElementById('screen-over'),
  pause: document.getElementById('screen-pause'),
  fatal: document.getElementById('screen-fatal'),
  hud: document.getElementById('hud'),
  name: document.getElementById('name-input'),
  play: document.getElementById('play-btn'),
  playOnline: document.getElementById('play-online-btn'),
  netStatus: document.getElementById('net-status'),
  onlineCount: document.getElementById('online-count'),
  boardPlayers: document.getElementById('board-players'),
  again: document.getElementById('again-btn'),
  menuBtn: document.getElementById('menu-btn'),
  boost: document.getElementById('boost-btn'),
  joystick: document.getElementById('joystick'),
  joystickKnob: document.getElementById('joystick-knob'),
  sound: document.getElementById('sound-btn'),
  controlsBtn: document.getElementById('controls-btn'),
  controls: document.getElementById('screen-controls'),
  controlsBack: document.getElementById('controls-back-btn'),
  schemeList: document.getElementById('scheme-list'),
  skinGrid: document.getElementById('skin-grid'),
  menuBest: document.getElementById('menu-best'),
  overScore: document.getElementById('over-score'),
  overKills: document.getElementById('over-kills'),
  overRank: document.getElementById('over-rank'),
  overBest: document.getElementById('over-best'),
  overTitle: document.getElementById('over-title'),
};

let state = MENU;
let paused = false;
let lastTime = 0;
let lastPlayerKills = 0;
let fps = 60;
let lastTouchClass = null;
let lastAliveRank = 0;
let selectedSkinId = DEFAULT_SKIN_ID;
let inputAccum = 0;
let wantRespawn = false;
let onlineSpawned = false;
let joystick = null;
let controlScheme = SCHEME.FOLLOW;

function boot() {
  try {
    renderer.init(canvas);
  } catch (err) {
    // Sin canvas no hay juego. Mejor decirlo que dejar una pantalla negra.
    el.fatal.hidden = false;
    el.fatal.querySelector('p').textContent = err.message;
    el.menu.hidden = true;
    return;
  }

  const save = getSave();
  el.name.value = save.name || '';
  el.menuBest.textContent = formatScore(save.best || 0);
  hud.setBest(save.best || 0);

  selectedSkinId = getSkin(getSkinId() || DEFAULT_SKIN_ID).id;
  buildSkinGrid();

  // El esquema efectivo (¿lo puede alimentar este dispositivo?) depende de si
  // ya se sabe que hay tacto, y eso se decide más abajo en syncControlWidgets().
  // Fijarlo aquí sin esa condición es lo que dejaba un esquema táctil guardado
  // gobernando un dispositivo que no puede alimentarlo.
  controlScheme = getControlScheme();
  buildSchemeList();

  const sound = !isMuted();
  music.enabled = sound;
  sfx.enabled = sound;
  el.sound.classList.toggle('is-muted', !sound);
  el.sound.setAttribute('aria-pressed', String(!sound));

  soloWorld.reset(save.name || 'tú', selectedSkinId);
  camera.snapTo(soloWorld.leaderboard[0] || { x: 0, y: 0 });

  joystick = new Joystick(el.joystick, el.joystickKnob, input);
  wireUi();
  syncTouchClass();
  pollLobby();
  lastTime = performance.now();
  requestAnimationFrame(frame);

  // Para poder inspeccionar el estado y el rendimiento desde la consola.
  window.__nagi = {
    world,
    renderer,
    camera,
    hud,
    input,
    joystick,
    music,
    sfx,
    net,
    soloWorld,
    remoteWorld,
    state: () => state,
    mode: () => mode,
    stats: () => ({ fps, segments: soloWorld.segCount }),
  };
}

/** Arma la grilla del selector. Las miniaturas se dibujan una sola vez. */
function buildSkinGrid() {
  el.skinGrid.innerHTML = '';

  for (const skin of SKINS) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'skin-option';
    btn.dataset.skin = skin.id;
    btn.setAttribute('role', 'radio');

    const preview = document.createElement('canvas');
    const label = document.createElement('span');
    label.className = 'skin-name';
    label.textContent = skin.name;

    btn.append(preview, label);
    btn.addEventListener('click', () => selectSkin(skin.id));
    el.skinGrid.appendChild(btn);

    // Después de insertarlo: el canvas necesita estar en el documento para
    // conocer su tamaño, y de ahí sale la resolución de la miniatura.
    drawSkinPreview(preview, skin);
  }

  markSelectedSkin();
}

function selectSkin(id) {
  selectedSkinId = id;
  setSkinId(id);
  markSelectedSkin();
  // Se aplica en el acto, para que se vea en la arena de fondo del menú.
  soloWorld.player.setSkin(id);
}

function markSelectedSkin() {
  for (const btn of el.skinGrid.children) {
    const on = btn.dataset.skin === selectedSkinId;
    btn.classList.toggle('is-selected', on);
    btn.setAttribute('aria-checked', String(on));
  }
}

/** Arma la lista de esquemas a partir del registro, para que agregar uno sea
 *  agregar un objeto en `controls.js` y nada más. */
function buildSchemeList() {
  el.schemeList.innerHTML = '';

  for (const s of SCHEMES) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'scheme-option';
    btn.dataset.scheme = s.id;
    btn.setAttribute('role', 'radio');

    const name = document.createElement('strong');
    name.textContent = s.name;
    const hint = document.createElement('span');
    hint.textContent = s.hint;

    btn.append(name, hint);
    btn.addEventListener('click', () => selectScheme(s.id));
    el.schemeList.appendChild(btn);
  }

  markScheme();
}

function markScheme() {
  for (const btn of el.schemeList.children) {
    const on = btn.dataset.scheme === controlScheme;
    btn.classList.toggle('is-selected', on);
    btn.setAttribute('aria-checked', String(on));
  }
}

function selectScheme(id) {
  controlScheme = id;
  setControlScheme(id);
  input.setScheme(id);
  markScheme();
  syncControlWidgets();
}

/** Un solo interruptor para todo: música y efectos. */
function toggleSound() {
  const on = !music.enabled;
  music.setEnabled(on);
  sfx.enabled = on;
  setMuted(!on);
  el.sound.classList.toggle('is-muted', !on);
  el.sound.setAttribute('aria-pressed', String(!on));
}

function wireUi() {
  el.play.addEventListener('click', startSolo);
  el.playOnline.addEventListener('click', startOnline);
  el.sound.addEventListener('click', toggleSound);
  el.controlsBtn.addEventListener('click', () => {
    el.controls.hidden = false;
  });
  el.controlsBack.addEventListener('click', () => {
    el.controls.hidden = true;
  });
  el.name.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') startOnline();
  });
  el.again.addEventListener('click', playAgain);
  el.menuBtn.addEventListener('click', () => {
    net.disconnect();
    mode = SOLO;
    world = soloWorld;
    goToMenu();
  });

  net.onStateChange = onNetState;

  // El botón de boost existe para que la mecánica se descubra; el segundo dedo
  // es el atajo real una vez que ya la conoces.
  const press = (down) => (e) => {
    e.preventDefault();
    input.setButtonBoost(down);
  };
  el.boost.addEventListener('pointerdown', press(true));
  el.boost.addEventListener('pointerup', press(false));
  el.boost.addEventListener('pointercancel', press(false));
  el.boost.addEventListener('pointerleave', press(false));

  window.addEventListener('resize', () => renderer.resize());
  window.addEventListener('orientationchange', () => setTimeout(() => renderer.resize(), 120));

  document.addEventListener('visibilitychange', () => {
    setPaused(document.hidden);
    // La música también se calla en segundo plano: nada más molesto que una
    // pestaña olvidada que sigue sonando.
    if (document.hidden) music.suspend();
    else music.resume();
  });
  window.addEventListener('blur', () => setPaused(true));
  window.addEventListener('focus', () => setPaused(false));
}

function setPaused(value) {
  // En línea no se pausa: el mundo sigue corriendo en el servidor, y enseñar un
  // cartel de "en pausa" mientras te comen sería mentir. Solo se pausa la
  // partida local, y solo estando en ella.
  if (state !== PLAYING || mode === ONLINE) {
    paused = false;
    el.pause.hidden = true;
    return;
  }
  paused = value;
  el.pause.hidden = !value;
  if (!value) lastTime = performance.now();
}

function playerName() {
  return (el.name.value || '').trim().slice(0, 14) || 'tú';
}

function startSolo() {
  const name = playerName();
  setName(name === 'tú' ? '' : name);

  net.disconnect();
  mode = SOLO;
  world = soloWorld;

  // Pulsar Jugar es el gesto que los navegadores exigen para dejar sonar audio.
  music.start();

  const player = soloWorld.spawnPlayer(name, selectedSkinId);
  lastAliveRank = soloWorld.playerRank;
  camera.snapTo(player);
  input.reset(player.angle);
  soloWorld.drainEvents();
  enterPlaying();
}

function startOnline() {
  const name = playerName();
  setName(name === 'tú' ? '' : name);
  music.start();

  mode = ONLINE;
  remoteWorld.reset();
  wantRespawn = false;
  onlineSpawned = false;
  setNetStatus('Conectando…', 'busy');
  net.connect(serverUrl(), { name, skin: selectedSkinId });
}

/**
 * El servidor es el mismo origen que sirvió la página, así que no hay nada que
 * configurar al desplegar. `?servidor=` permite apuntar a otro para probar.
 */
function serverUrl() {
  const override = new URLSearchParams(location.search).get('servidor');
  if (override) return override;
  const proto = location.protocol === 'https:' ? 'wss:' : 'ws:';
  return `${proto}//${location.host}`;
}

function setNetStatus(text, tone) {
  el.netStatus.hidden = !text;
  el.netStatus.textContent = text || '';
  el.netStatus.classList.toggle('is-bad', tone === 'bad');
  el.netStatus.classList.toggle('is-busy', tone === 'busy');
}

function onNetState(s) {
  if (s === NET_STATE.PLAYING) {
    remoteWorld.setMyId(net.myId);
    // Mientras no hayas nacido se mira al centro de la arena, y no a donde
    // estuviera la cámara del modo solo.
    camera.snapTo({ x: 0, y: 0 });
    setNetStatus('');
    lastAliveRank = 0;
    world = remoteWorld;
    input.reset(0);
    enterPlaying();
    return;
  }

  if (s === NET_STATE.FULL) {
    backToMenuFromNet(
      `La arena está llena (${net.players} de ${net.maxPlayers}). ` +
        'Prueba en unos segundos o juega solo.'
    );
    return;
  }

  if (s === NET_STATE.ERROR) {
    backToMenuFromNet(net.lastError || 'No se pudo conectar.');
    return;
  }

  if (s === NET_STATE.CLOSED) {
    backToMenuFromNet('Se perdió la conexión con el servidor.');
  }
}

function backToMenuFromNet(message) {
  mode = SOLO;
  world = soloWorld;
  goToMenu();
  setNetStatus(message, 'bad');
}

/** Lo común a empezar una partida, sea local o en línea. */
function enterPlaying() {
  hud.reset();
  hud.setBest(getSave().best || 0);
  lastPlayerKills = 0;
  inputAccum = 0;

  state = PLAYING;
  el.menu.hidden = true;
  el.over.hidden = true;
  // El gear abre la pantalla de controles tanto sobre el menú como sobre la
  // de fin de partida (ver syncControlWidgets), y en línea entrar a jugar
  // puede llegar mientras sigue abierta (se tocó el gear esperando al
  // servidor). Sin cerrarla aquí, `.screen` sigue clickeable por encima del
  // canvas y el jugador queda vivo detrás de un modal.
  el.controls.hidden = true;
  el.hud.hidden = false;
  syncControlWidgets();
  lastTime = performance.now();
}

/**
 * Revancha. En solo se resucita de inmediato; en línea se le pide al servidor y
 * se espera su permiso, porque la vida y la muerte las decide él.
 */
function playAgain() {
  if (mode === ONLINE) {
    if (!net.connected) {
      backToMenuFromNet('Se perdió la conexión con el servidor.');
      return;
    }
    wantRespawn = true;
    setNetStatus('');
    el.over.hidden = true;
    return;
  }
  startSolo();
}

function goToMenu() {
  state = MENU;
  el.menu.hidden = false;
  el.over.hidden = true;
  // Mismo motivo que en enterPlaying(): backToMenuFromNet puede llamar a esto
  // mientras el jugador tiene la pantalla de controles abierta (se desconectó
  // el servidor con el gear a la vista), y sin cerrarla el menú queda debajo
  // de un modal.
  el.controls.hidden = true;
  el.hud.hidden = true;
  syncControlWidgets();
  el.menuBest.textContent = formatScore(getSave().best || 0);
  el.boardPlayers.textContent = '';
  pollLobby();
}

/**
 * Cuánta gente hay ahora mismo, para que el botón lo diga antes de entrar.
 *
 * Es una petición normal y no el WebSocket a propósito: abrir un socket solo
 * para preguntar ocuparía una plaza del aforo, que es justo lo que se quiere
 * medir. Si falla, el botón simplemente no muestra número.
 */
let lobbyTimer = null;

async function pollLobby() {
  clearTimeout(lobbyTimer);
  try {
    const res = await fetch('/estado', { cache: 'no-store' });
    if (res.ok) {
      const s = await res.json();
      el.onlineCount.hidden = false;
      el.onlineCount.textContent = `${s.jugadores}/${s.aforo}`;
    }
  } catch (_) {
    el.onlineCount.hidden = true; // servidor apagado: se juega solo y ya
  }
  if (state === MENU) lobbyTimer = setTimeout(pollLobby, 5000);
}

function endGame(finalScore, finalKills, rank) {
  state = DEAD;
  const isRecord = submitScore(finalScore, finalKills);
  const save = getSave();

  el.overTitle.textContent = isRecord ? '¡Nuevo récord!' : 'Te comieron';
  el.overScore.textContent = formatScore(finalScore);
  el.overKills.textContent = finalKills;
  el.overRank.textContent = rank > 0 ? '#' + rank : '—';
  el.overBest.textContent = formatScore(save.best || 0);
  el.over.hidden = false;
  el.hud.hidden = true;
  syncControlWidgets();
  input.setButtonBoost(false);
}

function frame(now) {
  requestAnimationFrame(frame);
  syncTouchClass();

  let dt = (now - lastTime) / 1000;
  lastTime = now;

  // Una pestaña en segundo plano puede devolver un dt enorme. Sin este tope, al
  // volver la serpiente se teletransportaría dentro de alguien y moriría sola.
  if (dt > 1 / 30) dt = 1 / 30;
  if (dt <= 0) dt = 1 / 60;

  fps += (1 / dt - fps) * 0.05;

  if (!paused) {
    if (mode === ONLINE) stepOnline(dt);
    else stepSolo(dt);
  }

  const player = world.player;
  const focus =
    state === PLAYING && player && player.alive
      ? player
      : world.leaderboard[0] || { x: 0, y: 0, radius: 12 };

  camera.follow(focus, paused ? 0 : dt, renderer.height, isTouchDevice());
  renderer.draw(world, camera, aimMarker(player));

  if (state === PLAYING) hud.update(world, dt);
}

/* ------------------------------------------------------------------ modo solo */

function stepSolo(dt) {
  const player = soloWorld.player;

  if (state === PLAYING && player.alive) {
    aimPlayer(player);
  }

  // El puesto se guarda mientras sigue vivo: al morir sale de la tabla y se
  // perdería el dato justo cuando hay que mostrarlo.
  if (player.alive) lastAliveRank = soloWorld.playerRank;

  soloWorld.update(dt);

  // Un solo sonido por cuadro aunque haya tragado varios pellets. El propio
  // efecto se encarga de espaciarlos más si hace falta.
  if (state === PLAYING && soloWorld.playerAte > 0) sfx.eat();

  handleEvents(soloWorld.drainEvents());

  // Se mira el estado, no la transición. Atrapar el cambio exacto en un cuadro
  // funciona hasta que algo mata al jugador fuera de este bucle, y entonces la
  // partida se queda colgada sin pantalla de fin.
  if (state === PLAYING && !player.alive) {
    endGame(player.mass, player.kills, lastAliveRank);
  }
}

/* ---------------------------------------------------------------- modo en línea */

function stepOnline(dt) {
  if (!net.connected) return;

  // 1. Fichas de quién es quién, y comida. Llegan por su cuenta.
  if (net.roster.size > 0) remoteWorld.applyRoster(net.roster);
  if (remoteWorld.myId !== net.myId) remoteWorld.setMyId(net.myId);

  const foodInit = net.takeFoodInit();
  if (foodInit) remoteWorld.applyFoodInit(foodInit);
  const deltas = net.takeFoodDeltas();
  if (deltas) for (const d of deltas) remoteWorld.applyFoodDelta(d);

  const player = remoteWorld.player;

  // 2. Lo que el servidor dice de MI serpiente: masa y si sigue viva. La
  //    posición no, que esa la lleva la predicción de aquí abajo.
  const mine = net.latestOf(net.myId);
  if (player && mine) {
    const wasAlive = player.alive;
    player.mass = mine.mass;
    player.alive = mine.alive;

    if (!wasAlive && mine.alive) {
      // Acaba de (re)nacer: se acepta la posición del servidor tal cual, porque
      // no hay nada que predecir todavía.
      player.spawn(mine.x, mine.y, mine.angle, mine.mass);
      // La cámara salta, no viaja. Al nacer en línea puede estar a media arena
      // de distancia —donde la dejó el menú—, y recorrerla suavemente deja unos
      // segundos de pantalla vacía que se leen como "el juego no funciona".
      camera.snapTo(player);
      input.reset(mine.angle);
      wantRespawn = false;
      onlineSpawned = true;
      lastPlayerKills = player.kills;
      if (state === DEAD) enterPlaying();
    }
  }

  // 3. Los demás, dibujados con retraso e interpolados.
  const sampled = net.sample();
  if (sampled) remoteWorld.applySnapshot(sampled, net.myId);

  // 4. Mi serpiente, predicha localmente para que girar responda al instante.
  if (player && player.alive) {
    if (state === PLAYING) aimPlayer(player);
    player.update(dt, NO_PELLETS);
    if (mine) player.reconcile(mine.x, mine.y, RECONCILE);
    lastAliveRank = remoteWorld.playerRank;
  }

  remoteWorld.update(dt);

  // 5. Mando hacia el servidor, a ritmo fijo.
  inputAccum += dt;
  if (inputAccum >= 1 / INPUT_HZ) {
    inputAccum = 0;
    const angle = player ? player.targetAngle : 0;
    net.sendInput(angle, input.boosting, wantRespawn);
  }

  handleEvents(net.takeEvents());

  // Solo cuenta como muerte si antes se llegó a nacer. Al conectar la serpiente
  // está muerta a la espera del primer mando, y sin esta guarda el juego
  // enseñaría la pantalla de "te comieron" antes de empezar.
  if (state === PLAYING && onlineSpawned && player && !player.alive) {
    endGame(player.mass, player.kills, lastAliveRank);
  }

  updateOnlineCounters();
}

const NO_PELLETS = () => {};

function aimPlayer(player) {
  const head = camera.worldToScreen(
    player.x,
    player.y,
    renderer.width,
    renderer.height
  );
  player.targetAngle = input.sampleAngle(head.x, head.y);
  player.wantsBoost = input.boosting;
}

/** La flecha solo tiene sentido en su esquema, con tu serpiente viva y jugando. */
function aimMarker(player) {
  if (effectiveScheme(controlScheme, isTouchDevice()) !== SCHEME.ARROW) return null;
  if (state !== PLAYING || !player || !player.alive) return null;
  AIM.x = player.x;
  AIM.y = player.y;
  AIM.radius = player.radius;
  AIM.angle = player.targetAngle;
  return AIM;
}

// Se reusa en vez de crear uno por cuadro: esto corre 60 veces por segundo y el
// archivo ya hace lo mismo con NO_PELLETS. Lo lee el render dentro del mismo
// cuadro y nadie se lo guarda, así que compartirlo no molesta a nadie.
const AIM = { x: 0, y: 0, radius: 0, angle: 0 };

function updateOnlineCounters() {
  const humans = net.players;
  el.boardPlayers.textContent = humans > 0 ? `${humans} 👤` : '';
}

/* ---------------------------------------------------------------------- avisos */

function handleEvents(events) {
  if (!events || state !== PLAYING) return;
  const me = world.player;

  for (const e of events) {
    // En línea el servidor no sabe quién mira esta pantalla, así que la
    // comparación se hace por id en vez de por la marca `isPlayer`.
    const mine = me ? e.id === me.id : e.isPlayer;
    const byMe = me ? e.byId === me.id : e.byPlayer;

    if (mine) {
      camera.kick(0.9);
      sfx.death();
      hud.notify(e.by ? `${e.by} te comió` : 'Chocaste con el borde', 'bad');
    } else if (byMe) {
      if (me) me.kills++;
      sfx.kill();
      hud.notify(`Te comiste a ${e.name}`, 'good');
    }
  }

  if (me && me.kills > lastPlayerKills) {
    lastPlayerKills = me.kills;
    camera.kick(0.35);
  }
}

/**
 * Qué controles se ven ahora mismo. Depende de tres cosas a la vez —el
 * dispositivo, el estado del juego y el esquema elegido— y tenerlas en un solo
 * sitio evita que se desincronicen al agregar la cuarta.
 */
function syncControlWidgets() {
  const touch = isTouchDevice();
  const playing = state === PLAYING;
  el.boost.hidden = !(touch && playing);
  el.controlsBtn.hidden = !(touch && !playing);
  // El esquema guardado puede ser de un dispositivo distinto al de ahora mismo
  // (un celular con mouse pareado, una laptop táctil): sin este cálculo,
  // `input` quedaría en Joystick o Flecha sin nada que los alimente y la
  // serpiente no giraría. `isTouchDevice()` se corrige sola apenas llega un
  // toque real (ver `syncTouchClass`), así que el esquema guardado se retoma
  // en cuanto ese toque llega.
  input.setScheme(effectiveScheme(controlScheme, touch));
  joystick.setVisible(touch && playing && controlScheme === SCHEME.JOYSTICK);
}

/**
 * Hay equipos con pantalla táctil y mouse a la vez, así que la detección empieza
 * por lo que dice el navegador y se corrige sola en cuanto el jugador toca la
 * pantalla. De esto dependen la ayuda del menú, el botón de acelerar y el zoom.
 */
function isTouchDevice() {
  return input.usedTouch || window.matchMedia('(pointer: coarse)').matches;
}

function syncTouchClass() {
  const touch = isTouchDevice();
  if (touch === lastTouchClass) return;
  lastTouchClass = touch;
  document.documentElement.classList.toggle('is-touch', touch);
  syncControlWidgets();
}

boot();
