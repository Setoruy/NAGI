import { World } from '../src/world.js';
import { WORLD_RADIUS } from '../src/config.js';
import {
  MSG,
  encodeSnapshot,
  encodeFoodInit,
  encodeFoodDelta,
  decodeInput,
  messageType,
} from '../src/protocol.js';

/**
 * Una arena autoritativa.
 *
 * El servidor manda: aquí se decide quién come, quién choca y quién muere. El
 * cliente solo dibuja y opina sobre su propio rumbo. Esa asimetría es lo que
 * hace que no se pueda hacer trampa cambiando variables en la consola.
 *
 * La simulación es *el mismo archivo* que corre en el modo solo. No hay dos
 * versiones del juego que mantener sincronizadas, que es de donde salen los
 * bugs más caros de este tipo de proyectos.
 */
export class Room {
  constructor({ maxPlayers, targetSnakes, tickRate }) {
    this.maxPlayers = maxPlayers;
    this.targetSnakes = targetSnakes;
    this.tickRate = tickRate;

    this.world = new World();
    this.world.food.trackChanges = true;
    this.world.resetArena(targetSnakes);

    this.clients = new Map(); // ws -> { snake, input, alive }
    this.tick = 0;
    this._rosterKey = '';
    this._bytesOut = 0;
    this._bytesIn = 0;
  }

  get playerCount() {
    return this.clients.size;
  }

  isFull() {
    return this.clients.size >= this.maxPlayers;
  }

  join(ws, { name, skin }) {
    const snake = this.world.addHuman({ name, skinId: skin });
    this.clients.set(ws, {
      snake,
      input: { angle: snake.angle, boost: false },
      lastMessageAt: Date.now(),
      messageBudget: 0,
      spawned: false,
    });

    // Los bots ceden su sitio: la población total no cambia, así que la arena
    // se siente igual de llena con dos personas que con veinte.
    this.world.balanceBots(this.targetSnakes);

    this._send(ws, {
      t: 'welcome',
      id: snake.id,
      worldRadius: WORLD_RADIUS,
      tickRate: this.tickRate,
      players: this.playerCount,
      maxPlayers: this.maxPlayers,
    });
    this._sendBinary(ws, encodeFoodInit(this.world.food.items));
    this._broadcastRoster(true);
    return snake;
  }

  leave(ws) {
    const client = this.clients.get(ws);
    if (!client) return;
    this.clients.delete(ws);
    this.world.removeSnake(client.snake);
    this.world.balanceBots(this.targetSnakes);
    this._broadcastRoster(true);
  }

  onMessage(ws, data) {
    const client = this.clients.get(ws);
    if (!client) return;

    // Cortafuegos sencillo: un cliente honesto manda unas 30 veces por segundo.
    // Sin este tope, uno malicioso puede saturar el bucle desde una consola.
    const now = Date.now();
    if (now - client.lastMessageAt > 1000) {
      client.lastMessageAt = now;
      client.messageBudget = 0;
    }
    if (++client.messageBudget > 120) return;

    if (!(data instanceof ArrayBuffer)) return;
    this._bytesIn += data.byteLength;
    if (messageType(data) !== MSG.INPUT || data.byteLength < 4) return;

    const input = decodeInput(data);
    if (!Number.isFinite(input.angle)) return;
    client.input.angle = input.angle;
    client.input.boost = input.boost;

    // El primer mando es la señal de que del otro lado ya hay alguien mirando:
    // ahí es cuando la serpiente entra de verdad a la arena.
    if (!client.snake.alive && (!client.spawned || input.wantRespawn)) {
      client.spawned = true;
      this.world.respawnHuman(client.snake);
    }
  }

  step(dt) {
    // 1. Lo que quiere cada persona se escribe en su serpiente. Los bots ya
    //    deciden solos dentro de world.update().
    for (const client of this.clients.values()) {
      const s = client.snake;
      if (!s.alive) continue;
      s.targetAngle = client.input.angle;
      s.wantsBoost = client.input.boost;
    }

    this.world.update(dt);
    this.tick++;

    const snapshot = encodeSnapshot(this.tick, this.world.snakes);
    const { added, removed } = this.world.food.flushChanges();
    const foodDelta =
      added.length || removed.length
        ? encodeFoodDelta(removed, added, this.world.food.items)
        : null;

    for (const ws of this.clients.keys()) {
      this._sendBinary(ws, snapshot);
      if (foodDelta) this._sendBinary(ws, foodDelta);
    }

    const events = this.world.drainEvents();
    if (events) this._broadcast({ t: 'events', list: events });

    this._broadcastRoster(false);
  }

  /**
   * Nombres, aspectos y quién es bot. Va en JSON porque cambia poco: mandarlo en
   * cada instantánea sería gastar ancho de banda en algo que casi nunca varía.
   */
  _broadcastRoster(force) {
    const list = this.world.snakes.map((s) => ({
      id: s.id,
      name: s.name,
      skin: s.skin.id,
      bot: s.isBot,
    }));
    const key = list.map((s) => s.id + ':' + s.skin).join(',');
    if (!force && key === this._rosterKey) return;
    this._rosterKey = key;
    this._broadcast({ t: 'roster', list, players: this.playerCount });
  }

  _broadcast(obj) {
    const text = JSON.stringify(obj);
    for (const ws of this.clients.keys()) this._sendRaw(ws, text);
  }

  _send(ws, obj) {
    this._sendRaw(ws, JSON.stringify(obj));
  }

  _sendRaw(ws, text) {
    if (ws.readyState !== 1) return;
    this._bytesOut += text.length;
    try {
      ws.send(text);
    } catch (_) {
      /* la conexión se está cerrando; el evento close hará la limpieza */
    }
  }

  _sendBinary(ws, buf) {
    if (ws.readyState !== 1) return;
    this._bytesOut += buf.byteLength;
    try {
      ws.send(buf);
    } catch (_) {
      /* ídem */
    }
  }

  /** Para el endpoint de estado: sirve para saber si el aforo es realista. */
  takeStats() {
    const out = this._bytesOut;
    const inc = this._bytesIn;
    this._bytesOut = 0;
    this._bytesIn = 0;
    return {
      players: this.playerCount,
      maxPlayers: this.maxPlayers,
      snakes: this.world.snakes.length,
      bots: this.world.snakes.filter((s) => s.isBot).length,
      food: this.world.food.activeCount,
      bytesOut: out,
      bytesIn: inc,
    };
  }
}
