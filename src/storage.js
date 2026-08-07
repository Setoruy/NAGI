import { SCHEME, isScheme } from './controls.js';

const KEY = 'nagi.save.v1';

/**
 * Récord y nombre. En modo privado localStorage puede lanzar excepción al
 * escribir: se degrada a memoria en vez de tumbar el juego.
 */
let memory = { best: 0, name: '', bestKills: 0, skin: '', muted: false, scheme: '' };
let usable = true;

function read() {
  if (!usable) return memory;
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) memory = { ...memory, ...JSON.parse(raw) };
  } catch (_) {
    usable = false;
  }
  return memory;
}

function write() {
  if (!usable) return;
  try {
    localStorage.setItem(KEY, JSON.stringify(memory));
  } catch (_) {
    usable = false;
  }
}

export function getSave() {
  return { ...read() };
}

export function getName() {
  return read().name || '';
}

export function setName(name) {
  read();
  memory.name = (name || '').slice(0, 14);
  write();
}

export function getSkinId() {
  return read().skin || '';
}

export function setSkinId(id) {
  read();
  memory.skin = id || '';
  write();
}

export function isMuted() {
  return read().muted === true;
}

export function setMuted(muted) {
  read();
  memory.muted = !!muted;
  write();
}

/** Un esquema desconocido —guardado por una versión vieja, o editado a mano— se
 *  trata como si no hubiera nada guardado. */
export function getControlScheme() {
  const id = read().scheme || '';
  return isScheme(id) ? id : SCHEME.FOLLOW;
}

export function setControlScheme(id) {
  read();
  memory.scheme = isScheme(id) ? id : SCHEME.FOLLOW;
  write();
}

/** Devuelve true si se superó el récord anterior. */
export function submitScore(score, kills) {
  read();
  const beat = score > memory.best;
  if (beat) memory.best = Math.floor(score);
  if (kills > (memory.bestKills || 0)) memory.bestKills = kills;
  if (beat || kills > 0) write();
  return beat;
}
