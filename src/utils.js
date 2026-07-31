export const TAU = Math.PI * 2;

export const clamp = (v, lo, hi) => (v < lo ? lo : v > hi ? hi : v);

export const lerp = (a, b, t) => a + (b - a) * t;

export const randRange = (lo, hi) => lo + Math.random() * (hi - lo);

export const randInt = (lo, hi) => Math.floor(randRange(lo, hi + 1));

export const pick = (arr) => arr[Math.floor(Math.random() * arr.length)];

/** Lleva cualquier ángulo al rango (-PI, PI]. */
export function normalizeAngle(a) {
  a = a % TAU;
  if (a > Math.PI) a -= TAU;
  else if (a <= -Math.PI) a += TAU;
  return a;
}

/**
 * Diferencia con signo del ángulo `from` al ángulo `to`, siempre por el camino corto.
 * Sin esto una serpiente gira 350 grados donde debería girar 10.
 */
export function angleDelta(from, to) {
  return normalizeAngle(to - from);
}

/** Gira `from` hacia `to` sin pasarse de `maxStep` radianes. */
export function turnToward(from, to, maxStep) {
  const d = angleDelta(from, to);
  if (Math.abs(d) <= maxStep) return normalizeAngle(to);
  return normalizeAngle(from + Math.sign(d) * maxStep);
}

/**
 * Curva de saturación: va de `base` a `max` conforme `value` crece, sin llegar nunca
 * del todo. Es la forma de todas las curvas de crecimiento del juego.
 */
export function saturate(value, base, max, k) {
  return base + (max - base) * (value / (value + k));
}

export const dist2 = (ax, ay, bx, by) => {
  const dx = ax - bx;
  const dy = ay - by;
  return dx * dx + dy * dy;
};

/** Punto al azar dentro de un círculo, con distribución uniforme por área. */
export function randomPointInCircle(radius) {
  const r = radius * Math.sqrt(Math.random());
  const a = Math.random() * TAU;
  return { x: Math.cos(a) * r, y: Math.sin(a) * r };
}

/** Mezcla dos colores hex. t=0 devuelve `a`, t=1 devuelve `b`. */
export function mixHex(a, b, t) {
  const pa = parseInt(a.slice(1), 16);
  const pb = parseInt(b.slice(1), 16);
  const ar = (pa >> 16) & 255,
    ag = (pa >> 8) & 255,
    ab = pa & 255;
  const br = (pb >> 16) & 255,
    bg = (pb >> 8) & 255,
    bb = pb & 255;
  const r = Math.round(lerp(ar, br, t));
  const g = Math.round(lerp(ag, bg, t));
  const bl = Math.round(lerp(ab, bb, t));
  return '#' + ((1 << 24) | (r << 16) | (g << 8) | bl).toString(16).slice(1);
}

/** Aclara un color hex hacia el blanco. */
export function lighten(hex, t) {
  return mixHex(hex, '#ffffff', t);
}

/** Convierte hex a `rgba(...)` con el alfa dado. */
export function withAlpha(hex, alpha) {
  const p = parseInt(hex.slice(1), 16);
  return `rgba(${(p >> 16) & 255}, ${(p >> 8) & 255}, ${p & 255}, ${alpha})`;
}

export function formatScore(n) {
  return Math.floor(n).toLocaleString('es');
}
