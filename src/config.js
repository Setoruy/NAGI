// Todos los números que definen el "feel" del juego viven aquí.
// Si algo se siente mal al jugar, se ajusta en este archivo y en ningún otro.

// El tamaño del mundo se calcula desde la densidad, no al gusto: con la vista
// típica (~1.1M de unidades cuadradas) y esta cantidad de bots, el jugador ve
// entre 2 y 3 rivales en todo momento. Más grande y la arena se siente muerta;
// más chico y no hay dónde huir.
export const WORLD_RADIUS = 1700;

export const SNAKE = {
  startMass: 18,

  // Radio: crece rápido al principio y se frena. Nunca pasa de maxRadius.
  baseRadius: 7,
  maxRadius: 26,
  radiusK: 900, // masa a la que el radio va a la mitad del recorrido

  // Largo del cuerpo en unidades de mundo.
  baseLength: 110,
  lengthPerMass: 1.7,
  maxLength: 5200,

  // Velocidad: crecer te hace más lento, pero poco.
  baseSpeed: 152,
  minSpeed: 120,
  speedK: 1500,
  boostMultiplier: 1.85,

  // Giro: crecer te hace menos ágil. Este es el verdadero costo del tamaño.
  baseTurnRate: 4.8, // rad/s
  minTurnRate: 2.4,
  turnK: 1100,

  // Geometría del cuerpo.
  segmentSpacingRatio: 0.44, // separación entre cuentas, en múltiplos del radio
  trailPointSpacing: 4, // cada cuántas unidades se guarda un punto del rastro
  trailCap: 1700,

  // Boost.
  boostDrainPerSec: 15,
  boostMinMass: 30,
  boostMassPerPellet: 7, // masa gastada por cada pellet soltado
};

export const FOOD = {
  count: 620,
  minValue: 1.2,
  maxValue: 3.4,
  minRadius: 4.5,
  maxRadius: 8,
  magnetRatio: 3.0, // los pellets se dejan atraer a este múltiplo del radio de la cabeza
  magnetSpeed: 420,
  eatRatio: 1.05, // qué tan cerca de la cabeza cuenta como comido
  dropLossRatio: 0.25, // se pierde 25% de la masa al morir, para que la economía no se infle
  dropPelletMass: 5, // masa por pellet del botín
};

export const BOTS = {
  count: 22,
  respawnDelay: [0.6, 2.4], // segundos
  minSpawnDistanceFromPlayer: 680,
  retargetInterval: [0.3, 0.7],
  lookaheadBase: 70,
  lookaheadPerRadius: 3.2,
  candidateAngles: [0, 0.26, -0.26, 0.55, -0.55, 0.95, -0.95, 1.5, -1.5],
  borderMargin: 260,
};

export const CAMERA = {
  // Cuánto mundo se ve en vertical. Crece con el radio: mientras más grande eres,
  // más lejos ves — si no, sería imposible esquivar nada.
  viewBase: 640,
  viewPerRadius: 26,
  minScale: 0.42,
  maxScale: 1.7,
  mobileZoomOut: 0.86,
  followSmoothing: 9, // mayor = la cámara pega más a la cabeza
};

// Paleta "Neón profundo".
export const THEME = {
  background: '#070c1c',
  gridLine: 'rgba(60, 96, 190, 0.16)',
  gridStep: 160,
  borderGlow: '#ff2e6a',
  vignette: 0.72,
};

// Cada serpiente toma un par: el cuerpo va del color de la cola al de la cabeza.
export const SNAKE_PALETTES = [
  ['#7b2ff7', '#2ee6d6'],
  ['#ff2e88', '#ffb648'],
  ['#00b4ff', '#5df7a4'],
  ['#f95d6a', '#ffd166'],
  ['#8b5cf6', '#ff4fa3'],
  ['#12c2e9', '#c471ed'],
  ['#00d97e', '#d6ff4b'],
  ['#ff6a00', '#ffe259'],
  ['#3a86ff', '#8338ec'],
  ['#06d6a0', '#118ab2'],
];

export const PLAYER_PALETTE = ['#7b2ff7', '#2ee6d6'];

// Cuántos tonos se interpolan a lo largo del cuerpo. Menos tonos = menos sprites
// que cachear. Ocho es indistinguible de un degradado continuo.
export const BODY_COLOR_STEPS = 8;
