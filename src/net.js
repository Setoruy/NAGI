import {
  MSG,
  messageType,
  decodeSnapshot,
  decodeFoodInit,
  decodeFoodDelta,
  encodeInput,
} from './protocol.js';

/**
 * Cliente de red.
 *
 * Todo lo difícil de aquí es una sola cosa: los datos llegan tarde y a saltos.
 * El servidor manda 30 veces por segundo, la pantalla dibuja 60, y entre medias
 * hay 100 ms o más de viaje. Dibujar las posiciones tal como llegan se ve a
 * tirones y se juega tarde.
 *
 * Se resuelve en dos frentes distintos, porque son dos problemas distintos:
 *
 *   Los demás   → se dibujan CON RETRASO deliberado. Se guardan las últimas
 *                 instantáneas y se dibuja el pasado, interpolando entre dos que
 *                 ya llegaron. Se les ve un pelo tarde, pero fluido.
 *
 *   Tú          → te dibujas ADELANTADO. Tu serpiente se simula localmente con
 *                 tu propio mando, sin esperar respuesta, y se corrige suave
 *                 hacia lo que diga el servidor. Sin esto, girar responde con el
 *                 retraso del viaje de ida y vuelta y el juego se siente roto.
 */

// Cuánto pasado se dibuja, en segundos. Tiene que superar el hueco entre
// instantáneas (33 ms a 30 Hz) con margen para un envío que llegue tarde; si no,
// la interpolación se queda sin datos y aparece el tirón que quería evitar.
const INTERP_DELAY = 0.13;
const MAX_BUFFER = 40;
const DEFAULT_TICK_RATE = 30;

export const NET_STATE = {
  IDLE: 'idle',
  CONNECTING: 'connecting',
  PLAYING: 'playing',
  FULL: 'full',
  ERROR: 'error',
  CLOSED: 'closed',
};

export class Net {
  constructor() {
    this.ws = null;
    this.state = NET_STATE.IDLE;
    this.myId = -1;
    this.roster = new Map(); // id -> { name, skin, bot }
    this.buffer = []; // instantáneas recientes, en orden
    this.foodInit = null;
    this.foodDeltas = [];
    this.events = [];
    this.players = 0;
    this.maxPlayers = 0;
    this.lastError = '';
    this.onStateChange = () => {};
    this.tickRate = DEFAULT_TICK_RATE;
    this._offset = null; // segundos que hay que restar al reloj local
    this._lateFrames = 0; // veces que no hubo par para interpolar; diagnóstico
  }

  connect(url, { name, skin }) {
    this.disconnect();
    this._setState(NET_STATE.CONNECTING);

    let ws;
    try {
      ws = new WebSocket(url);
    } catch (err) {
      this.lastError = err.message;
      this._setState(NET_STATE.ERROR);
      return;
    }

    ws.binaryType = 'arraybuffer';
    this.ws = ws;

    ws.onopen = () => {
      ws.send(JSON.stringify({ t: 'join', name, skin }));
    };

    ws.onmessage = (ev) => {
      if (typeof ev.data === 'string') this._onJson(ev.data);
      else this._onBinary(ev.data);
    };

    ws.onerror = () => {
      // El navegador no cuenta por qué falló un WebSocket, a propósito. Lo único
      // honesto que se le puede decir al jugador es que no se pudo conectar.
      if (this.state !== NET_STATE.FULL) {
        this.lastError = 'No se pudo conectar con el servidor.';
        this._setState(NET_STATE.ERROR);
      }
    };

    ws.onclose = () => {
      if (this.state === NET_STATE.FULL || this.state === NET_STATE.ERROR) return;
      this._setState(NET_STATE.CLOSED);
    };
  }

  disconnect() {
    if (this.ws) {
      this.ws.onopen = this.ws.onmessage = this.ws.onerror = this.ws.onclose = null;
      try {
        this.ws.close();
      } catch (_) {
        /* ya estaba cerrado */
      }
      this.ws = null;
    }
    this.buffer.length = 0;
    this.foodInit = null;
    this.foodDeltas.length = 0;
    this.events.length = 0;
    this.roster.clear();
    this.myId = -1;
    this._offset = null;
    this._lateFrames = 0;
    if (this.state !== NET_STATE.IDLE) this._setState(NET_STATE.IDLE);
  }

  get connected() {
    return this.state === NET_STATE.PLAYING;
  }

  sendInput(angle, boost, wantRespawn) {
    if (!this.ws || this.ws.readyState !== 1) return;
    this.ws.send(encodeInput(angle, boost, wantRespawn));
  }

  _setState(s) {
    if (this.state === s) return;
    this.state = s;
    this.onStateChange(s, this);
  }

  _onJson(text) {
    let msg;
    try {
      msg = JSON.parse(text);
    } catch (_) {
      return;
    }

    if (msg.t === 'welcome') {
      this.myId = msg.id;
      this.players = msg.players;
      this.maxPlayers = msg.maxPlayers;
      if (msg.tickRate > 0) this.tickRate = msg.tickRate;
      this._setState(NET_STATE.PLAYING);
    } else if (msg.t === 'roster') {
      this.roster.clear();
      for (const s of msg.list) this.roster.set(s.id, s);
      this.players = msg.players;
    } else if (msg.t === 'events') {
      for (const e of msg.list) this.events.push(e);
    } else if (msg.t === 'full') {
      this.players = msg.players;
      this.maxPlayers = msg.maxPlayers;
      this._setState(NET_STATE.FULL);
    }
  }

  _onBinary(buf) {
    const type = messageType(buf);

    if (type === MSG.SNAPSHOT) {
      const snap = decodeSnapshot(buf);

      // El sello de tiempo sale del NÚMERO DE TICK del servidor, no de cuándo
      // llegó el paquete. La hora de llegada es irregular —la red agrupa
      // mensajes y el navegador los entrega a rachas—, y usarla hacía que la
      // interpolación saltara adelante y atrás: las serpientes parpadeaban.
      // Los ticks del servidor están perfectamente espaciados.
      snap.time = snap.tick / this.tickRate;
      const localNow = performance.now() / 1000;
      const offset = localNow - snap.time;

      if (this._offset === null || snap.time + 5 < this._lastTime) {
        this._offset = offset; // primer paquete, o el servidor se reinició
      } else if (offset < this._offset) {
        // Un paquete solo puede llegar tarde, nunca pronto: el retraso más
        // pequeño visto es la mejor estimación del real.
        this._offset = offset;
      } else {
        this._offset += (offset - this._offset) * 0.003; // deriva lenta del reloj
      }
      this._lastTime = snap.time;

      this.buffer.push(snap);
      while (this.buffer.length > MAX_BUFFER) this.buffer.shift();
    } else if (type === MSG.FOOD_INIT) {
      this.foodInit = decodeFoodInit(buf);
    } else if (type === MSG.FOOD_DELTA) {
      this.foodDeltas.push(decodeFoodDelta(buf));
    }
  }

  /**
   * Estado interpolado para dibujar ahora mismo.
   *
   * Devuelve null hasta tener dos instantáneas: con una sola no hay nada entre
   * qué interpolar, y empezar a dibujar con un solo dato produce justo el salto
   * inicial que la gente lee como "el juego va mal".
   */
  sample() {
    if (this.buffer.length < 2 || this._offset === null) return null;

    const target = performance.now() / 1000 - this._offset - INTERP_DELAY;

    let a = null;
    let b = null;
    for (let i = this.buffer.length - 1; i > 0; i--) {
      if (this.buffer[i - 1].time <= target && this.buffer[i].time >= target) {
        a = this.buffer[i - 1];
        b = this.buffer[i];
        break;
      }
    }

    // Si el objetivo se salió del buffer —una racha de retraso en la red— se usa
    // el par más reciente. Es preferible un salto puntual a congelarse.
    if (a === null) {
      this._lateFrames++;
      a = this.buffer[this.buffer.length - 2];
      b = this.buffer[this.buffer.length - 1];
    }

    const span = b.time - a.time;
    const t = span > 0 ? Math.max(0, Math.min(1, (target - a.time) / span)) : 1;

    const byId = new Map();
    for (const s of a.snakes) byId.set(s.id, { from: s, to: null });
    for (const s of b.snakes) {
      const e = byId.get(s.id);
      if (e) e.to = s;
      else byId.set(s.id, { from: s, to: s });
    }

    const out = [];
    for (const [id, pair] of byId) {
      const from = pair.from;
      const to = pair.to || pair.from;
      out.push({
        id,
        x: from.x + (to.x - from.x) * t,
        y: from.y + (to.y - from.y) * t,
        angle: lerpAngle(from.angle, to.angle, t),
        mass: from.mass + (to.mass - from.mass) * t,
        alive: to.alive,
        boosting: to.boosting,
      });
    }
    return out;
  }

  /** El estado más reciente sin interpolar. Lo usa la corrección de tu propia
   *  serpiente: para eso conviene el dato más nuevo, no el más suave. */
  latestOf(id) {
    for (let i = this.buffer.length - 1; i >= 0; i--) {
      for (const s of this.buffer[i].snakes) if (s.id === id) return s;
    }
    return null;
  }

  takeEvents() {
    if (this.events.length === 0) return null;
    const out = this.events.slice();
    this.events.length = 0;
    return out;
  }

  takeFoodInit() {
    const f = this.foodInit;
    this.foodInit = null;
    return f;
  }

  takeFoodDeltas() {
    if (this.foodDeltas.length === 0) return null;
    const out = this.foodDeltas.slice();
    this.foodDeltas.length = 0;
    return out;
  }
}

const TAU = Math.PI * 2;

/** Interpolar ángulos por el camino corto. Sin esto, al cruzar PI la cabeza
 *  gira 350 grados en un cuadro y parece que la serpiente tiene un tic. */
function lerpAngle(a, b, t) {
  let d = ((b - a + Math.PI) % TAU + TAU) % TAU - Math.PI;
  return a + d * t;
}
