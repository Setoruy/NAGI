import { World } from './world.js';
import { Renderer, drawSkinPreview } from './render.js';
import { Camera } from './camera.js';
import { Input } from './input.js';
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
} from './storage.js';
import { formatScore } from './utils.js';

const MENU = 'menu';
const PLAYING = 'playing';
const DEAD = 'dead';

const canvas = document.getElementById('game');
const ui = document.getElementById('ui');

const world = new World();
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
  again: document.getElementById('again-btn'),
  menuBtn: document.getElementById('menu-btn'),
  boost: document.getElementById('boost-btn'),
  sound: document.getElementById('sound-btn'),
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

  const sound = !isMuted();
  music.enabled = sound;
  sfx.enabled = sound;
  el.sound.classList.toggle('is-muted', !sound);
  el.sound.setAttribute('aria-pressed', String(!sound));

  world.reset(save.name || 'tú', selectedSkinId);
  camera.snapTo(world.leaderboard[0] || { x: 0, y: 0 });

  wireUi();
  syncTouchClass();
  lastTime = performance.now();
  requestAnimationFrame(frame);

  // Para poder inspeccionar el estado y el rendimiento desde la consola.
  window.__nagi = {
    world,
    renderer,
    camera,
    hud,
    input,
    music,
    sfx,
    state: () => state,
    stats: () => ({ fps, segments: world.segCount }),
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
  world.player.setSkin(id);
}

function markSelectedSkin() {
  for (const btn of el.skinGrid.children) {
    const on = btn.dataset.skin === selectedSkinId;
    btn.classList.toggle('is-selected', on);
    btn.setAttribute('aria-checked', String(on));
  }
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
  el.play.addEventListener('click', startGame);
  el.sound.addEventListener('click', toggleSound);
  el.name.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') startGame();
  });
  el.again.addEventListener('click', startGame);
  el.menuBtn.addEventListener('click', goToMenu);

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
  // Solo se pausa en partida. Pausar el menú dejaría la arena congelada de fondo.
  if (state !== PLAYING) {
    paused = false;
    el.pause.hidden = true;
    return;
  }
  paused = value;
  el.pause.hidden = !value;
  if (!value) lastTime = performance.now();
}

function startGame() {
  const name = (el.name.value || '').trim().slice(0, 14);
  setName(name);

  // Pulsar Jugar es el gesto que los navegadores exigen para dejar sonar audio.
  music.start();

  const player = world.spawnPlayer(name || 'tú', selectedSkinId);
  lastAliveRank = world.playerRank;
  camera.snapTo(player);
  input.reset(player.angle);
  hud.reset();
  hud.setBest(getSave().best || 0);
  lastPlayerKills = 0;
  world.drainEvents();

  state = PLAYING;
  el.menu.hidden = true;
  el.over.hidden = true;
  el.hud.hidden = false;
  el.boost.hidden = !isTouchDevice();
  lastTime = performance.now();
}

function goToMenu() {
  state = MENU;
  el.menu.hidden = false;
  el.over.hidden = true;
  el.hud.hidden = true;
  el.boost.hidden = true;
  el.menuBest.textContent = formatScore(getSave().best || 0);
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
  el.boost.hidden = true;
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
    if (state === PLAYING && world.player.alive) {
      const head = camera.worldToScreen(
        world.player.x,
        world.player.y,
        renderer.width,
        renderer.height
      );
      world.player.targetAngle = input.sampleAngle(head.x, head.y);
      world.player.wantsBoost = input.boosting;
    }

    // El puesto se guarda mientras sigue vivo: al morir sale de la tabla y se
    // perdería el dato justo cuando hay que mostrarlo.
    if (world.player.alive) lastAliveRank = world.playerRank;

    world.update(dt);

    // Un solo sonido por cuadro aunque haya tragado varios pellets. El propio
    // efecto se encarga de espaciarlos más si hace falta.
    if (state === PLAYING && world.playerAte > 0) sfx.eat();

    handleEvents();

    // Se mira el estado, no la transición. Atrapar el cambio exacto en un cuadro
    // funciona hasta que algo mata al jugador fuera de este bucle, y entonces la
    // partida se queda colgada sin pantalla de fin.
    if (state === PLAYING && !world.player.alive) {
      endGame(world.player.mass, world.player.kills, lastAliveRank);
    }
  }

  const focus =
    state === PLAYING && world.player.alive
      ? world.player
      : world.leaderboard[0] || { x: 0, y: 0, radius: 12 };

  camera.follow(focus, paused ? 0 : dt, renderer.height, isTouchDevice());
  renderer.draw(world, camera);

  if (state === PLAYING) hud.update(world, dt);
}

function handleEvents() {
  const events = world.drainEvents();
  if (!events) return;
  if (state !== PLAYING) return;

  for (const e of events) {
    if (e.isPlayer) {
      camera.kick(0.9);
      sfx.death();
      hud.notify(e.by ? `${e.by} te comió` : 'Chocaste con el borde', 'bad');
    } else if (e.byPlayer) {
      sfx.kill();
      hud.notify(`Te comiste a ${e.name}`, 'good');
    }
  }

  if (world.player.kills > lastPlayerKills) {
    lastPlayerKills = world.player.kills;
    camera.kick(0.35);
  }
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
  if (touch && state === PLAYING) el.boost.hidden = false;
}

boot();
