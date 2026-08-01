/**
 * Protocolo binario entre cliente y servidor.
 *
 * Este archivo lo importan los dos lados, así que un cambio de formato no puede
 * quedar a medias: si el emisor y el receptor se desincronizan, el juego no
 * falla con un error, se ve *raro*, que es mucho peor de depurar.
 *
 * Es binario y no JSON por una razón medible. Una serpiente en JSON son unos
 * 90 bytes; aquí son 10. Con 25 serpientes a 20 envíos por segundo, eso es la
 * diferencia entre 45 KB/s y 5 KB/s por jugador — o sea, entre pagar ancho de
 * banda por veinte personas o por doscientas.
 *
 * Nada de esto envía el cuerpo de las serpientes. Solo viaja la cabeza; cada
 * cliente reconstruye el cuerpo con el mismo muestreo del rastro que usa el
 * modo solo. Un cuerpo de 150 cuentas serían 1.2 KB por serpiente y por envío:
 * eso solo no cabría.
 */

export const MSG = {
  SNAPSHOT: 1,
  FOOD_INIT: 2,
  FOOD_DELTA: 3,
  INPUT: 4,
};

export const FLAG = {
  ALIVE: 1,
  BOOSTING: 2,
};

export const INPUT_FLAG = {
  BOOST: 1,
  RESPAWN: 2,
};

export const FOOD_KINDS = ['grain', 'spark', 'loot'];

// Las posiciones viajan como enteros de 16 bits en décimas de unidad. El mundo
// mide 1700 de radio, o sea ±17000 décimas, y en i16 entran ±32767: sobra sitio
// y la precisión de 0.1 es muy inferior al radio de cualquier serpiente.
const POS_SCALE = 10;
const ANGLE_SCALE = 10000;

const SNAKE_BYTES = 10;
const FOOD_BYTES = 11;

export const TAU = Math.PI * 2;

/* ------------------------------------------------------------------ colores */

export function hexToRgb(hex) {
  const v = parseInt(hex.slice(1), 16);
  return [(v >> 16) & 255, (v >> 8) & 255, v & 255];
}

export function rgbToHex(r, g, b) {
  return '#' + ((1 << 24) | (r << 16) | (g << 8) | b).toString(16).slice(1);
}

/* --------------------------------------------------------------- instantánea */

/**
 * @param snakes lista de serpientes vivas o recién muertas
 * @returns ArrayBuffer listo para enviar
 */
export function encodeSnapshot(tick, snakes) {
  const buf = new ArrayBuffer(7 + snakes.length * SNAKE_BYTES);
  const v = new DataView(buf);
  v.setUint8(0, MSG.SNAPSHOT);
  v.setUint32(1, tick >>> 0);
  v.setUint16(5, snakes.length);

  let o = 7;
  for (const s of snakes) {
    v.setUint16(o, s.id);
    v.setInt16(o + 2, Math.round(s.x * POS_SCALE));
    v.setInt16(o + 4, Math.round(s.y * POS_SCALE));
    // El ángulo cabe en un byte: 256 pasos es 1.4 grados, y solo decide hacia
    // dónde miran los ojos. El rumbo real se deduce del movimiento.
    v.setUint8(o + 6, Math.round((((s.angle % TAU) + TAU) % TAU) / TAU * 255));
    v.setUint16(o + 7, Math.min(65535, Math.round(s.mass)));
    v.setUint8(
      o + 9,
      (s.alive ? FLAG.ALIVE : 0) | (s.boosting ? FLAG.BOOSTING : 0)
    );
    o += SNAKE_BYTES;
  }
  return buf;
}

export function decodeSnapshot(buf) {
  const v = new DataView(buf);
  const tick = v.getUint32(1);
  const count = v.getUint16(5);
  const snakes = [];

  let o = 7;
  for (let i = 0; i < count; i++) {
    const flags = v.getUint8(o + 9);
    snakes.push({
      id: v.getUint16(o),
      x: v.getInt16(o + 2) / POS_SCALE,
      y: v.getInt16(o + 4) / POS_SCALE,
      angle: (v.getUint8(o + 6) / 255) * TAU,
      mass: v.getUint16(o + 7),
      alive: (flags & FLAG.ALIVE) !== 0,
      boosting: (flags & FLAG.BOOSTING) !== 0,
    });
    o += SNAKE_BYTES;
  }
  return { tick, snakes };
}

/* -------------------------------------------------------------------- comida */

function writeFood(v, o, index, item) {
  const [r, g, b] = hexToRgb(item.color);
  v.setUint16(o, index);
  v.setInt16(o + 2, Math.round(item.x * POS_SCALE));
  v.setInt16(o + 4, Math.round(item.y * POS_SCALE));
  v.setUint8(o + 6, Math.max(0, FOOD_KINDS.indexOf(item.kind)));
  v.setUint8(o + 7, r);
  v.setUint8(o + 8, g);
  v.setUint8(o + 9, b);
  v.setUint8(o + 10, Math.min(255, Math.round(item.value * 4)));
}

function readFood(v, o) {
  return {
    index: v.getUint16(o),
    x: v.getInt16(o + 2) / POS_SCALE,
    y: v.getInt16(o + 4) / POS_SCALE,
    kind: FOOD_KINDS[v.getUint8(o + 6)] || 'grain',
    color: rgbToHex(v.getUint8(o + 7), v.getUint8(o + 8), v.getUint8(o + 9)),
    value: v.getUint8(o + 10) / 4,
  };
}

/** Estado completo de la comida. Se envía una sola vez, al entrar. */
export function encodeFoodInit(items) {
  const live = [];
  for (let i = 0; i < items.length; i++) {
    if (items[i] && items[i].active) live.push(i);
  }

  const buf = new ArrayBuffer(3 + live.length * FOOD_BYTES);
  const v = new DataView(buf);
  v.setUint8(0, MSG.FOOD_INIT);
  v.setUint16(1, live.length);

  let o = 3;
  for (const i of live) {
    writeFood(v, o, i, items[i]);
    o += FOOD_BYTES;
  }
  return buf;
}

export function decodeFoodInit(buf) {
  const v = new DataView(buf);
  const count = v.getUint16(1);
  const out = [];
  let o = 3;
  for (let i = 0; i < count; i++) {
    out.push(readFood(v, o));
    o += FOOD_BYTES;
  }
  return out;
}

/**
 * Cambios desde el envío anterior.
 *
 * Solo diferencias, sin reenviar el estado completo: WebSocket va sobre TCP, así
 * que llegan todas y en orden, y no hace falta reconciliar nada. Si el
 * transporte fuera UDP esto no sería válido.
 */
export function encodeFoodDelta(removed, added, items) {
  const buf = new ArrayBuffer(5 + removed.length * 2 + added.length * FOOD_BYTES);
  const v = new DataView(buf);
  v.setUint8(0, MSG.FOOD_DELTA);
  v.setUint16(1, removed.length);

  let o = 3;
  for (const idx of removed) {
    v.setUint16(o, idx);
    o += 2;
  }

  v.setUint16(o, added.length);
  o += 2;
  for (const idx of added) {
    writeFood(v, o, idx, items[idx]);
    o += FOOD_BYTES;
  }
  return buf;
}

export function decodeFoodDelta(buf) {
  const v = new DataView(buf);
  const removedCount = v.getUint16(1);
  const removed = [];
  let o = 3;
  for (let i = 0; i < removedCount; i++) {
    removed.push(v.getUint16(o));
    o += 2;
  }

  const addedCount = v.getUint16(o);
  o += 2;
  const added = [];
  for (let i = 0; i < addedCount; i++) {
    added.push(readFood(v, o));
    o += FOOD_BYTES;
  }
  return { removed, added };
}

/* -------------------------------------------------------------------- mando */

export function encodeInput(angle, boost, wantRespawn) {
  const buf = new ArrayBuffer(4);
  const v = new DataView(buf);
  v.setUint8(0, MSG.INPUT);
  const a = Math.max(-Math.PI, Math.min(Math.PI, angle || 0));
  v.setInt16(1, Math.round(a * ANGLE_SCALE));
  v.setUint8(
    3,
    (boost ? INPUT_FLAG.BOOST : 0) | (wantRespawn ? INPUT_FLAG.RESPAWN : 0)
  );
  return buf;
}

export function decodeInput(buf) {
  const v = new DataView(buf);
  const flags = v.getUint8(3);
  return {
    angle: v.getInt16(1) / ANGLE_SCALE,
    boost: (flags & INPUT_FLAG.BOOST) !== 0,
    wantRespawn: (flags & INPUT_FLAG.RESPAWN) !== 0,
  };
}

export function messageType(buf) {
  return new DataView(buf).getUint8(0);
}

/** Tamaños, para poder razonar sobre el ancho de banda sin adivinar. */
export const SIZES = { SNAKE_BYTES, FOOD_BYTES };
