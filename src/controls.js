import { CONTROLS } from './config.js';

/**
 * Esquemas de control táctil.
 *
 * Aquí vive solo la matemática: convertir lo que hace el dedo en un ángulo.
 * Quién escucha los eventos es cosa de `input.js`, y quién dibuja el widget es
 * cosa de `joystick.js`. Separado así, esto se prueba sin DOM.
 */

export const SCHEME = {
  FOLLOW: 'seguir',
  JOYSTICK: 'joystick',
  ARROW: 'flecha',
};

export const SCHEMES = [
  {
    id: SCHEME.FOLLOW,
    name: 'Seguir',
    hint: 'Tu serpiente va hacia donde tocas.',
  },
  {
    id: SCHEME.JOYSTICK,
    name: 'Joystick',
    hint: 'Mueves el stick del círculo y ella sigue.',
  },
  {
    id: SCHEME.ARROW,
    name: 'Flecha',
    hint: 'Arrastras como un mouse y la flecha marca el rumbo.',
  },
];

export function isScheme(id) {
  return SCHEMES.some((s) => s.id === id);
}

/** Qué esquema manda de verdad. Joystick y Flecha dependen de que algo los
 *  alimente (el widget, el `pointermove`); en un dispositivo que el juego no
 *  clasifica como táctil nada los alimenta, así que un esquema guardado de una
 *  sesión anterior (celular con mouse pareado, laptop táctil) se cae a Seguir,
 *  que sí funciona con mouse y teclado. */
export function effectiveScheme(scheme, touch) {
  return touch ? scheme : SCHEME.FOLLOW;
}

/** Deja un punto dentro de la pantalla. */
export function clampToScreen(x, y, width, height, margin = CONTROLS.arrowScreenMargin) {
  const maxX = Math.max(margin, width - margin);
  const maxY = Math.max(margin, height - margin);
  return {
    x: Math.min(Math.max(x, margin), maxX),
    y: Math.min(Math.max(y, margin), maxY),
  };
}

/** Desplazamiento del stick respecto al centro, limitado al radio del aro. */
export function stickVector(dx, dy, radius) {
  const dist = Math.hypot(dx, dy);
  if (dist <= radius || dist === 0) return { x: dx, y: dy, dist };
  const k = radius / dist;
  return { x: dx * k, y: dy * k, dist: radius };
}

/** Ángulo de un vector, o null si cae dentro de la zona muerta. Devolver null en
 *  vez de un ángulo cualquiera es lo que evita que la serpiente tiemble cuando el
 *  dedo está casi encima del centro. */
export function vectorAngle(x, y, deadzone) {
  if (x * x + y * y <= deadzone * deadzone) return null;
  return Math.atan2(y, x);
}
