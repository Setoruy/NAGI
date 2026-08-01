import { TAU, lighten, mixHex, withAlpha } from './utils.js';
import { THEME } from './config.js';

/**
 * Caché de cuentas pre-renderizadas.
 *
 * Dibujar un círculo con degradado y borde cuesta caro, y hay miles por cuadro.
 * En vez de eso cada color se dibuja UNA vez en un canvas oculto y después solo
 * se estampa con drawImage — que es de las cosas más rápidas que sabe hacer un
 * canvas.
 *
 * El sprite se guarda a un tamaño fijo y se escala al dibujar. Así la clave del
 * caché es solo el color: si además dependiera del radio habría cientos de
 * variantes ocupando memoria para nada.
 *
 * `THEME.glow` decide el aspecto. En 0 los cuerpos son planos con un borde
 * oscuro que los separa del fondo claro; subiéndolo vuelve el halo neón.
 */

const UNIT_RADIUS = 30;
const MAX_ENTRIES = 160;

// Con halo hace falta margen alrededor; plano, casi nada.
const GLOW_PAD = Math.round(4 + 18 * THEME.glow);
const SPRITE_HALF = UNIT_RADIUS + GLOW_PAD;

/** Cuánto más grande que el radio hay que dibujar el sprite para incluir el borde. */
export const SPRITE_SCALE = SPRITE_HALF / UNIT_RADIUS;

const cache = new Map();

export function clearSpriteCache() {
  cache.clear();
  pelletCache.clear();
}

function evict(map) {
  if (map.size >= MAX_ENTRIES) {
    // Map conserva el orden de inserción, así que la primera clave es la más vieja.
    map.delete(map.keys().next().value);
  }
}

export function getSegmentSprite(color) {
  let sprite = cache.get(color);
  if (sprite !== undefined) return sprite;
  evict(cache);

  const size = SPRITE_HALF * 2;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  const c = SPRITE_HALF;

  if (THEME.glow > 0) {
    const glow = ctx.createRadialGradient(c, c, UNIT_RADIUS * 0.5, c, c, SPRITE_HALF);
    glow.addColorStop(0, withAlpha(color, 0.5 * THEME.glow));
    glow.addColorStop(0.4, withAlpha(color, 0.17 * THEME.glow));
    glow.addColorStop(1, withAlpha(color, 0));
    ctx.fillStyle = glow;
    ctx.fillRect(0, 0, size, size);
  }

  // Un poco de volumen, con la luz cayendo desde arriba a la izquierda. Sutil:
  // un degradado fuerte sobre fondo claro se ve sucio.
  const body = ctx.createRadialGradient(
    c - UNIT_RADIUS * 0.3,
    c - UNIT_RADIUS * 0.3,
    UNIT_RADIUS * 0.1,
    c,
    c,
    UNIT_RADIUS
  );
  body.addColorStop(0, lighten(color, 0.3));
  body.addColorStop(0.6, color);
  body.addColorStop(1, mixHex(color, '#0b1220', 0.18));

  ctx.beginPath();
  ctx.arc(c, c, UNIT_RADIUS, 0, TAU);
  ctx.fillStyle = body;
  ctx.fill();

  // El borde es lo que separa un cuerpo de otro cuando se cruzan. Sin él, dos
  // serpientes de tonos parecidos se leen como una sola masa.
  if (THEME.rimDarken > 0) {
    ctx.lineWidth = UNIT_RADIUS * 0.13;
    ctx.strokeStyle = mixHex(color, '#0a1020', THEME.rimDarken);
    ctx.beginPath();
    ctx.arc(c, c, UNIT_RADIUS - ctx.lineWidth / 2, 0, TAU);
    ctx.stroke();
  }

  sprite = { canvas, scale: SPRITE_SCALE };
  cache.set(color, sprite);
  return sprite;
}

/** Pellet: mismo truco, más pequeño. */
const pelletCache = new Map();
const PELLET_UNIT = 16;
const PELLET_PAD = Math.round(3 + 13 * THEME.glow);
const PELLET_HALF = PELLET_UNIT + PELLET_PAD;
export const PELLET_SPRITE_SCALE = PELLET_HALF / PELLET_UNIT;

export function getPelletSprite(color) {
  let sprite = pelletCache.get(color);
  if (sprite !== undefined) return sprite;
  evict(pelletCache);

  const size = PELLET_HALF * 2;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  const c = PELLET_HALF;

  if (THEME.glow > 0) {
    const glow = ctx.createRadialGradient(c, c, PELLET_UNIT * 0.3, c, c, PELLET_HALF);
    glow.addColorStop(0, withAlpha(color, 0.75 * THEME.glow));
    glow.addColorStop(0.35, withAlpha(color, 0.25 * THEME.glow));
    glow.addColorStop(1, withAlpha(color, 0));
    ctx.fillStyle = glow;
    ctx.fillRect(0, 0, size, size);
  }

  const fill = ctx.createRadialGradient(
    c - PELLET_UNIT * 0.3,
    c - PELLET_UNIT * 0.3,
    PELLET_UNIT * 0.1,
    c,
    c,
    PELLET_UNIT
  );
  fill.addColorStop(0, lighten(color, 0.4));
  fill.addColorStop(1, color);

  ctx.beginPath();
  ctx.arc(c, c, PELLET_UNIT, 0, TAU);
  ctx.fillStyle = fill;
  ctx.fill();

  if (THEME.rimDarken > 0) {
    ctx.lineWidth = PELLET_UNIT * 0.14;
    ctx.strokeStyle = mixHex(color, '#0a1020', THEME.rimDarken * 0.85);
    ctx.beginPath();
    ctx.arc(c, c, PELLET_UNIT - ctx.lineWidth / 2, 0, TAU);
    ctx.stroke();
  }

  sprite = { canvas, scale: PELLET_SPRITE_SCALE };
  pelletCache.set(color, sprite);
  return sprite;
}
