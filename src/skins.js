import { mixHex } from './utils.js';

/**
 * Los aspectos que puede tomar una serpiente.
 *
 * Cada skin es *data*, no código: describe cómo se pinta el cuerpo y qué lleva
 * la cabeza, y el renderizador lo interpreta. Agregar un animal nuevo es agregar
 * un objeto a esta lista, sin tocar una sola línea de dibujo.
 *
 * body.mode:
 *   'gradient' — el cuerpo va del primer color al último, de la cola a la cabeza
 *   'bands'    — la secuencia de colores se repite en bloques de `run` cuentas
 *
 * head — decoración opcional. Nada aquí es obligatorio: una serpiente pelada
 * simplemente no trae ninguna.
 */

const BODY_GRADIENT_STEPS = 8;

export const SKINS = [
  // ---------------------------------------------------------------- serpientes
  {
    id: 'nagi',
    name: 'Nagi',
    group: 'Serpientes',
    body: { mode: 'gradient', colors: ['#5b21b6', '#06b6d4'] },
    head: {},
  },
  {
    id: 'esmeralda',
    name: 'Esmeralda',
    group: 'Serpientes',
    body: { mode: 'gradient', colors: ['#065f46', '#84cc16'] },
    head: {},
  },
  {
    id: 'brasa',
    name: 'Brasa',
    group: 'Serpientes',
    body: { mode: 'gradient', colors: ['#9f1239', '#fb923c'] },
    head: {},
  },
  {
    id: 'oceano',
    name: 'Océano',
    group: 'Serpientes',
    body: { mode: 'gradient', colors: ['#1e3a8a', '#38bdf8'] },
    head: {},
  },
  {
    id: 'chicle',
    name: 'Chicle',
    group: 'Serpientes',
    body: { mode: 'gradient', colors: ['#9d174d', '#f9a8d4'] },
    head: {},
  },
  {
    id: 'coral',
    name: 'Coral',
    group: 'Serpientes',
    // La coral de verdad: anillos rojo, amarillo y negro.
    body: {
      mode: 'bands',
      run: 3,
      colors: ['#dc2626', '#fbbf24', '#18181b', '#fbbf24'],
    },
    head: {},
  },

  // ------------------------------------------------------------------ animales
  {
    id: 'vaca',
    name: 'Vaca',
    group: 'Animales',
    // Secuencia irregular a propósito: en bloques parejos se vería a rayas,
    // y una vaca tiene manchas.
    body: {
      mode: 'bands',
      run: 3,
      colors: ['#f8fafc', '#f8fafc', '#27272a', '#f8fafc', '#27272a', '#27272a', '#f8fafc'],
    },
    head: {
      ears: 'round',
      earColor: '#27272a',
      earInner: '#f9a8d4',
      horns: '#e7e5e4',
      snout: '#f9a8d4',
    },
  },
  {
    id: 'pez',
    name: 'Pez',
    group: 'Animales',
    body: { mode: 'gradient', colors: ['#0e7490', '#67e8f9'] },
    head: { fins: '#0891b2', tailFin: '#0891b2' },
  },
  {
    id: 'leon',
    name: 'León',
    group: 'Animales',
    body: { mode: 'gradient', colors: ['#b45309', '#fcd34d'] },
    head: {
      mane: '#92400e',
      ears: 'round',
      earColor: '#b45309',
      earInner: '#fcd34d',
      snout: '#fef3c7',
    },
  },
  {
    id: 'perro',
    name: 'Perro',
    group: 'Animales',
    // Dorado tipo labrador. Tuvo que separarse del capibara: los dos eran
    // marrones y a distancia de juego se confundían.
    body: { mode: 'gradient', colors: ['#8a5a2b', '#f0c98a'] },
    head: {
      ears: 'floppy',
      earColor: '#5b2a0c',
      earInner: '#a16207',
      snout: '#33200f',
    },
  },
  {
    id: 'gato',
    name: 'Gato',
    group: 'Animales',
    body: {
      mode: 'bands',
      run: 2,
      colors: ['#ea9a3e', '#c2610c', '#ea9a3e', '#ea9a3e'],
    },
    head: {
      ears: 'pointy',
      earColor: '#c2610c',
      earInner: '#fbcfe8',
      snout: '#f9a8d4',
      whiskers: true,
    },
  },
  {
    id: 'gusano',
    name: 'Gusano',
    group: 'Animales',
    body: {
      mode: 'bands',
      run: 1,
      colors: ['#f9a8d4', '#ec7fb0'],
    },
    head: {},
  },
  {
    id: 'capibara',
    name: 'Capibara',
    group: 'Animales',
    // Pardo grisáceo, que además es el color real del bicho.
    body: { mode: 'gradient', colors: ['#463528', '#9a8570'] },
    head: {
      ears: 'round',
      earColor: '#2f2419',
      earInner: '#7a6a58',
      snout: '#2f2419',
    },
  },
];

export const DEFAULT_SKIN_ID = 'nagi';

export function getSkin(id) {
  return SKINS.find((s) => s.id === id) || SKINS[0];
}

/**
 * Precalcula la lista de colores del cuerpo, de la cola a la cabeza.
 *
 * Se hace una vez por serpiente porque cada color distinto es un sprite que hay
 * que guardar: dejar que el degradado sea continuo llenaría el caché de tonos
 * indistinguibles entre sí.
 */
export function buildBodyColors(skin) {
  const b = skin.body;

  if (b.mode === 'bands') return b.colors.slice();

  const out = [];
  const from = b.colors[0];
  const to = b.colors[b.colors.length - 1];
  for (let i = 0; i < BODY_GRADIENT_STEPS; i++) {
    out.push(mixHex(from, to, i / (BODY_GRADIENT_STEPS - 1)));
  }
  return out;
}

/**
 * Color de la cuenta `i` de `total`. i = 0 es la cabeza.
 * @param colors la lista que devolvió buildBodyColors
 */
export function colorForSegment(skin, colors, i, total) {
  if (colors.length === 1) return colors[0];

  if (skin.body.mode === 'bands') {
    const run = Math.max(1, skin.body.run);
    return colors[Math.floor(i / run) % colors.length];
  }

  // Degradado: la cabeza toma el último color y la cola el primero.
  if (total <= 1) return colors[colors.length - 1];
  const t = 1 - i / (total - 1);
  const idx = Math.min(colors.length - 1, Math.max(0, Math.round(t * (colors.length - 1))));
  return colors[idx];
}

/** El color que manda: el de la cabeza. Se usa en el minimapa y la tabla. */
export function headColorOf(skin, colors) {
  return skin.body.mode === 'bands' ? colors[0] : colors[colors.length - 1];
}
