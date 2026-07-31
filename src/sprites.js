import { TAU, lighten, mixHex, withAlpha } from './utils.js';

/**
 * Caché de cuentas pre-renderizadas.
 *
 * Dibujar un círculo con degradado y halo cuesta caro, y hay miles por cuadro.
 * En vez de eso cada color se dibuja UNA vez en un canvas oculto, con su brillo
 * ya horneado, y después solo se estampa con drawImage — que es de las cosas más
 * rápidas que sabe hacer un canvas.
 *
 * El sprite se guarda a un tamaño fijo y se escala al dibujar. Así la clave del
 * caché es solo el color: si además dependiera del radio habría cientos de
 * variantes ocupando memoria para nada.
 */

const UNIT_RADIUS = 30;
const GLOW_PAD = 22;
const SPRITE_HALF = UNIT_RADIUS + GLOW_PAD;
const MAX_ENTRIES = 160;

/** Cuánto más grande que el radio hay que dibujar el sprite para incluir el halo. */
export const SPRITE_SCALE = SPRITE_HALF / UNIT_RADIUS;

const cache = new Map();

export function clearSpriteCache() {
  cache.clear();
}

export function getSegmentSprite(color) {
  let sprite = cache.get(color);
  if (sprite !== undefined) return sprite;

  if (cache.size >= MAX_ENTRIES) {
    // Map conserva el orden de inserción, así que la primera clave es la más vieja.
    const oldest = cache.keys().next().value;
    cache.delete(oldest);
  }

  const size = SPRITE_HALF * 2;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  const c = SPRITE_HALF;

  // Halo.
  const glow = ctx.createRadialGradient(c, c, UNIT_RADIUS * 0.5, c, c, SPRITE_HALF);
  glow.addColorStop(0, withAlpha(color, 0.5));
  glow.addColorStop(0.4, withAlpha(color, 0.17));
  glow.addColorStop(1, withAlpha(color, 0));
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, size, size);

  // Cuerpo, con la luz cayendo desde arriba a la izquierda para que se lea redondo.
  const body = ctx.createRadialGradient(
    c - UNIT_RADIUS * 0.34,
    c - UNIT_RADIUS * 0.34,
    UNIT_RADIUS * 0.08,
    c,
    c,
    UNIT_RADIUS
  );
  body.addColorStop(0, lighten(color, 0.6));
  body.addColorStop(0.5, color);
  body.addColorStop(1, mixHex(color, '#050818', 0.42));

  ctx.beginPath();
  ctx.arc(c, c, UNIT_RADIUS, 0, TAU);
  ctx.fillStyle = body;
  ctx.fill();

  sprite = { canvas, scale: SPRITE_SCALE };
  cache.set(color, sprite);
  return sprite;
}

/** Pellet: mismo truco, pero más pequeño y con el halo más marcado. */
const pelletCache = new Map();
const PELLET_UNIT = 16;
const PELLET_PAD = 16;
const PELLET_HALF = PELLET_UNIT + PELLET_PAD;
export const PELLET_SPRITE_SCALE = PELLET_HALF / PELLET_UNIT;

export function getPelletSprite(color) {
  let sprite = pelletCache.get(color);
  if (sprite !== undefined) return sprite;

  if (pelletCache.size >= MAX_ENTRIES) {
    pelletCache.delete(pelletCache.keys().next().value);
  }

  const size = PELLET_HALF * 2;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  const c = PELLET_HALF;

  const glow = ctx.createRadialGradient(c, c, PELLET_UNIT * 0.3, c, c, PELLET_HALF);
  glow.addColorStop(0, withAlpha(color, 0.75));
  glow.addColorStop(0.35, withAlpha(color, 0.25));
  glow.addColorStop(1, withAlpha(color, 0));
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, size, size);

  ctx.beginPath();
  ctx.arc(c, c, PELLET_UNIT, 0, TAU);
  ctx.fillStyle = lighten(color, 0.35);
  ctx.fill();

  sprite = { canvas, scale: PELLET_SPRITE_SCALE };
  pelletCache.set(color, sprite);
  return sprite;
}
