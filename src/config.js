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
  magnetRatio: 3.0, // los pellets se dejan atraer a este múltiplo del radio de la cabeza
  magnetSpeed: 420,
  eatRatio: 1.05, // qué tan cerca de la cabeza cuenta como comido
  dropLossRatio: 0.25, // se pierde 25% de la masa al morir, para que la economía no se infle
  dropPelletMass: 9, // masa por pellet del botín
  dropMaxPellets: 34, // tope: pasado esto el botín crece en tamaño, no en cantidad

  // Tres tamaños bien separados, porque cada uno cuenta una historia distinta y
  // el jugador tiene que leerla de un vistazo desde lejos:
  //   grano  → comida de siempre, esparcida por el mapa
  //   chispa → lo que alguien va soltando al acelerar; alguien pasó corriendo por aquí
  //   botín  → aquí murió una serpiente. Es la oportunidad de crecer de golpe.
  radius: {
    grain: [4, 6.5],
    spark: [7, 8.5],
    loot: [9, 17],
  },

  // Rango de valor sobre el que se estira cada tipo. Cada uno necesita el suyo:
  // con una sola escala, el botín de una serpiente diminuta salía del mismo
  // tamaño que el de una gigante, y la muerte de un grande dejaba de ser noticia.
  valueSpan: {
    grain: [1.2, 3.4],
    spark: [4, 7],
    loot: [3, 18],
  },
};

export const BOTS = {
  count: 22,
  respawnDelay: [0.6, 2.4], // segundos
  minSpawnDistanceFromPlayer: 680,
  retargetInterval: [0.3, 0.7],
  lookaheadBase: 95,
  lookaheadPerRadius: 4.0,
  // Rumbos a probar, en radianes desde el deseado. Los de ±2.4 permiten la
  // vuelta en U: sin ellos, un bot acorralado contra el borde no tiene salida.
  candidateAngles: [
    0, 0.2, -0.2, 0.45, -0.45, 0.8, -0.8, 1.2, -1.2, 1.7, -1.7, 2.4, -2.4,
  ],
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

// Esquemas de control táctil. Estos números se sienten, no se calculan: si girar
// cuesta demasiado o se pasa de vueltas, es aquí donde se toca.
export const CONTROLS = {
  // Con el puntero encima de la cabeza el ángulo salta de un lado a otro y la
  // serpiente tiembla. Píxeles de pantalla. Se usa en Seguir y en Flecha.
  pointerDeadzone: 20,
  // Cuántos píxeles se mueve el puntero de Flecha por píxel de dedo. Por encima
  // de 1 se gira sin arrastrar media pantalla.
  arrowSensitivity: 1.5,
  // Dónde nace el puntero de Flecha: delante de la cabeza, para que la serpiente
  // salga recta en vez de pegar un volantazo en el primer cuadro.
  arrowSeedDistance: 170,
  // El puntero no se sale de la pantalla: si se pierde de vista hay que
  // arrastrar a ciegas para traerlo de vuelta.
  arrowScreenMargin: 24,
  // Fracción del radio del aro por debajo de la cual el joystick no gira. Sin
  // ella, apoyar el pulgar sin moverlo hace temblar la serpiente.
  joystickDeadzone: 0.18,
};

// Paleta "Día claro": plana, sin halos ni viñeta.
//
// El fondo oscuro con neón se ve bien en una captura, pero una partida dura
// minutos mirando fijo: el brillo sobre negro cansa la vista rápido. Un fondo
// claro con cuerpos saturados da el mismo contraste sin el deslumbre, y es lo
// que usan los juegos del género que la gente juega durante horas.
export const THEME = {
  background: '#e9eff7',
  gridLine: 'rgba(72, 108, 164, 0.16)',
  gridStep: 160,
  borderGlow: '#e23a52',
  vignette: 0, // 0 desactiva la viñeta por completo
  glow: 0, // 0 = plano, 1 = neón. Sube esto y vuelve el look espacial.
  rimDarken: 0.26, // borde oscuro: sobre fondo claro, sin él los cuerpos se funden
  nameColor: 'rgba(26, 40, 68, 0.9)',
  nameHalo: 'rgba(255, 255, 255, 0.92)',
  aimFill: 'rgba(255, 255, 255, 0.94)',
  aimEdge: 'rgba(26, 40, 68, 0.55)',
  minimapFill: 'rgba(255, 255, 255, 0.74)',
  minimapEdge: 'rgba(60, 95, 150, 0.36)',
};

// Cada serpiente toma un par: el cuerpo va del color de la cola al de la cabeza.
// Tonos medios y saturados: los neón se lavan sobre fondo claro.
export const SNAKE_PALETTES = [
  ['#6d28d9', '#0ea5e9'],
  ['#db2777', '#f59e0b'],
  ['#0369a1', '#10b981'],
  ['#e11d48', '#fb923c'],
  ['#7c3aed', '#ec4899'],
  ['#0891b2', '#8b5cf6'],
  ['#047857', '#84cc16'],
  ['#c2410c', '#eab308'],
  ['#1d4ed8', '#7c3aed'],
  ['#0d9488', '#0369a1'],
];

export const PLAYER_PALETTE = ['#5b21b6', '#06b6d4'];

// Cuántos tonos se interpolan a lo largo del cuerpo. Menos tonos = menos sprites
// que cachear. Ocho es indistinguible de un degradado continuo.
export const BODY_COLOR_STEPS = 8;
