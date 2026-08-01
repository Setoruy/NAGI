import { Snake } from './snake.js';
import { getSkin } from './skins.js';
import { TAU } from './utils.js';

/**
 * El mundo visto desde un cliente conectado.
 *
 * Presenta exactamente la misma forma que `World` —`snakes`, `food.items`,
 * `leaderboard`, `player`, `time`— para que el renderizador y el HUD no se
 * enteren de si el juego se simula aquí o llega por un cable. Ni una línea de
 * `render.js` cambió al añadir el modo en línea, y esa era la prueba de que la
 * separación original servía para algo.
 *
 * Aquí no se simula nada: no hay colisiones, ni IA, ni comer. Todo eso lo decide
 * el servidor. Esto solo coloca lo que llega y lo dibuja bonito.
 */
export class RemoteWorld {
  constructor() {
    this.snakes = [];
    this.byId = new Map();
    this.food = { items: [], activeCount: 0 };
    this.player = null;
    this.myId = -1;
    this.time = 0;
    this.playerRank = 0;
    this.aliveCount = 0;
    this.playerAte = 0;
    this.events = [];
    this._leaderboard = [];
  }

  reset() {
    this.snakes.length = 0;
    this.byId.clear();
    this.food.items.length = 0;
    this.food.activeCount = 0;
    this.player = null;
    this.myId = -1;
    this.time = 0;
    this.playerRank = 0;
    this.aliveCount = 0;
    this._leaderboard.length = 0;
  }

  setMyId(id) {
    this.myId = id;
    for (const s of this.snakes) s.isPlayer = s.id === id;
    this.player = this.byId.get(id) || null;
  }

  /** Nombres y aspectos. Llega aparte porque casi nunca cambia. */
  applyRoster(roster) {
    for (const [id, info] of roster) {
      let snake = this.byId.get(id);
      if (snake === undefined) {
        snake = new Snake({
          id,
          name: info.name,
          isPlayer: id === this.myId,
          isBot: info.bot,
          skin: getSkin(info.skin),
        });
        snake.alive = false;
        this.byId.set(id, snake);
        this.snakes.push(snake);
      } else {
        snake.name = info.name;
        snake.isBot = info.bot;
        if (snake.skin.id !== info.skin) snake.setSkin(info.skin);
      }
    }

    // Quien ya no está en la lista se fue de la partida.
    for (const snake of [...this.snakes]) {
      if (!roster.has(snake.id)) {
        this.byId.delete(snake.id);
        this.snakes.splice(this.snakes.indexOf(snake), 1);
      }
    }

    this.player = this.byId.get(this.myId) || null;
    if (this.player) this.player.isPlayer = true;
  }

  /**
   * @param sampled posiciones ya interpoladas por `net.sample()`
   * @param skipId  la serpiente propia, que se simula localmente y no debe
   *                sobrescribirse con una posición del pasado
   */
  applySnapshot(sampled, skipId) {
    for (const s of sampled) {
      if (s.id === skipId) continue;
      const snake = this.byId.get(s.id);
      if (snake === undefined) continue; // llegó antes que su ficha del roster
      snake.applyRemote(s.x, s.y, s.angle, s.mass, s.alive, s.boosting);
    }
    this._updateLeaderboard();
  }

  applyFoodInit(list) {
    this.food.items.length = 0;
    for (const f of list) this._putFood(f);
    this._countFood();
  }

  applyFoodDelta(delta) {
    for (const idx of delta.removed) {
      const it = this.food.items[idx];
      if (it !== undefined) it.active = false;
    }
    for (const f of delta.added) this._putFood(f);
    this._countFood();
  }

  _putFood(f) {
    // Se rellenan los índices que se salten con casillas apagadas, para que el
    // array quede denso. El servidor solo manda los pellets activos, así que
    // colocarlos en su índice original abre huecos: quien recorra el array
    // después se encuentra `undefined` donde esperaba un objeto.
    for (let i = this.food.items.length; i < f.index; i++) {
      this.food.items[i] = { x: 0, y: 0, value: 0, radius: 0, kind: 'grain', color: '#000000', active: false, phase: 0 };
    }

    const existing = this.food.items[f.index];
    const radius = radiusFor(f.kind, f.value);
    if (existing === undefined) {
      this.food.items[f.index] = {
        x: f.x,
        y: f.y,
        value: f.value,
        radius,
        kind: f.kind,
        color: f.color,
        active: true,
        phase: Math.random() * TAU,
      };
    } else {
      existing.x = f.x;
      existing.y = f.y;
      existing.value = f.value;
      existing.radius = radius;
      existing.kind = f.kind;
      existing.color = f.color;
      existing.active = true;
    }
  }

  _countFood() {
    let n = 0;
    for (const it of this.food.items) if (it && it.active) n++;
    this.food.activeCount = n;
  }

  update(dt) {
    // Lo único que avanza aquí es el reloj, del que dependen el latido de la
    // comida y poco más. El estado de juego llega hecho.
    this.time += dt;
  }

  _updateLeaderboard() {
    const board = this._leaderboard;
    board.length = 0;
    for (const s of this.snakes) if (s.alive) board.push(s);
    board.sort((a, b) => b.mass - a.mass);

    this.playerRank =
      this.player && this.player.alive ? board.indexOf(this.player) + 1 : 0;
    this.aliveCount = board.length;
  }

  get leaderboard() {
    return this._leaderboard;
  }

  drainEvents() {
    if (this.events.length === 0) return null;
    const out = this.events.slice();
    this.events.length = 0;
    return out;
  }
}

// El radio no viaja: se deduce del tipo y el valor con la misma regla del
// servidor. Mandarlo serían dos bytes más por pellet para no aportar nada.
import { FOOD } from './config.js';

function radiusFor(kind, value) {
  const [rMin, rMax] = FOOD.radius[kind] || FOOD.radius.grain;
  const [vMin, vMax] = FOOD.valueSpan[kind] || FOOD.valueSpan.grain;
  const t = Math.max(0, Math.min(1, (value - vMin) / Math.max(0.001, vMax - vMin)));
  return rMin + t * (rMax - rMin);
}
