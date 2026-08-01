import { Snake } from './snake.js';
import { FoodField } from './food.js';
import { SpatialGrid } from './grid.js';
import { makePersonality, thinkBot } from './bots.js';
import { pickNames } from './names.js';
import { WORLD_RADIUS, SNAKE, BOTS } from './config.js';
import { randRange, randomPointInCircle, pick, TAU } from './utils.js';
import { SKINS, getSkin, DEFAULT_SKIN_ID } from './skins.js';

const INITIAL_SEGMENT_CAPACITY = 16384;

/**
 * El estado del mundo y el orden en que ocurren las cosas cada cuadro.
 *
 * No asume que las serpientes se simulan aquí: si mañana llegan desde un servidor,
 * lo que cambia es quién escribe sus posiciones, no el resto del archivo.
 */
export class World {
  constructor() {
    this.food = new FoodField();
    this.bodyGrid = new SpatialGrid(70);
    this.snakes = [];
    this.player = null;
    this.time = 0;
    this.events = []; // cosas que la UI quiere saber: muertes, matanzas
    this.playerAte = 0; // pellets que se comió el jugador en el último tick

    this.segCap = INITIAL_SEGMENT_CAPACITY;
    this.segX = new Float32Array(this.segCap);
    this.segY = new Float32Array(this.segCap);
    this.segR = new Float32Array(this.segCap);
    this.segOwner = new Int32Array(this.segCap);
    this.segCount = 0;

    this._deaths = [];
    this._leaderboard = [];
  }

  reset(playerName, playerSkinId) {
    this.time = 0;
    this.events.length = 0;
    this.snakes.length = 0;
    this.food.reset();

    const player = new Snake({
      id: 0,
      name: playerName || 'tú',
      isPlayer: true,
      skin: getSkin(playerSkinId || DEFAULT_SKIN_ID),
    });
    this.player = player;
    this.snakes.push(player);

    const names = pickNames(BOTS.count);
    for (let i = 0; i < BOTS.count; i++) {
      const bot = new Snake({
        id: i + 1,
        name: names[i],
        isPlayer: false,
        // Skins al azar entre los bots: una arena donde todos son iguales se
        // siente artificial, y los animales son justamente lo que da vida.
        skin: pick(SKINS),
      });
      bot.ai = makePersonality();
      bot.respawnIn = 0;
      this.snakes.push(bot);
    }

    // El jugador queda creado pero sin nacer: así el menú puede mostrar la arena
    // ya en movimiento, que se ve mucho mejor que una pantalla quieta.
    player.alive = false;
    player.mass = SNAKE.startMass;

    for (let i = 1; i < this.snakes.length; i++) {
      this._spawnBot(this.snakes[i], true);
    }

    this._rebuildBodyGrid();
    this.food.rebuildGrid();
    this._updateLeaderboard();
  }

  /** Hace nacer al jugador en un hueco despejado. Se llama al pulsar Jugar. */
  spawnPlayer(name, skinId) {
    if (name) this.player.name = name;
    if (skinId) this.player.setSkin(skinId);
    const spot = this._findSpawnSpot();
    this.player.spawn(spot.x, spot.y, Math.atan2(-spot.y, -spot.x), SNAKE.startMass);
    // Sin esto el puesto sale como "—" hasta el primer tick de simulación.
    this._updateLeaderboard();
    return this.player;
  }

  update(dt) {
    this.time += dt;

    // 1. Los bots deciden. Usan la rejilla del cuadro anterior: un cuadro de
    //    retraso es invisible y evita reconstruirla dos veces.
    for (const s of this.snakes) {
      if (s.alive && !s.isPlayer) thinkBot(s, this, dt);
    }

    // 2. Todos avanzan.
    for (const s of this.snakes) {
      if (!s.alive) continue;
      s.update(dt, (x, y, mass, color) => this.food.add(x, y, mass, color, 'spark'));
    }

    // 3. Rejillas al día antes de resolver choques.
    this._rebuildBodyGrid();
    this.food.rebuildGrid();

    // 4. Choques y muertes.
    this._resolveCollisions();

    // 5. Comer. Se cuenta aparte lo que se traga el jugador: es lo único que
    //    necesita sonar, y contarlo aquí evita tener que emitir un evento por
    //    cada pellet, que con el imán activo son decenas por segundo.
    this.playerAte = 0;
    for (const s of this.snakes) {
      if (!s.alive) continue;
      const isPlayer = s.isPlayer;
      this.food.consume(s, dt, (value) => {
        s.grow(value);
        if (isPlayer) this.playerAte++;
      });
    }

    this.food.replenish();
    this._respawnBots(dt);
    this._updateLeaderboard();
  }

  _rebuildBodyGrid() {
    this.bodyGrid.clear();
    let n = 0;

    for (const s of this.snakes) {
      if (!s.alive) continue;

      // Se inserta una cuenta de cada dos: se solapan tanto entre sí que saltarse
      // una no abre huecos por donde colarse, y ahorra la mitad del trabajo.
      for (let i = 0; i < s.segmentCount; i += 2) {
        if (n >= this.segCap) this._growSegmentArrays();
        const seg = s.segments[i];
        this.segX[n] = seg.x;
        this.segY[n] = seg.y;
        this.segR[n] = s.radius;
        this.segOwner[n] = s.id;
        this.bodyGrid.insert(seg.x, seg.y, n);
        n++;
      }
    }

    this.segCount = n;
  }

  _growSegmentArrays() {
    const cap = this.segCap * 2;
    const nx = new Float32Array(cap);
    const ny = new Float32Array(cap);
    const nr = new Float32Array(cap);
    const no = new Int32Array(cap);
    nx.set(this.segX);
    ny.set(this.segY);
    nr.set(this.segR);
    no.set(this.segOwner);
    this.segX = nx;
    this.segY = ny;
    this.segR = nr;
    this.segOwner = no;
    this.segCap = cap;
  }

  /**
   * Solo se muere de una forma: que TU cabeza toque el cuerpo de OTRO, o el borde.
   * Chocar contigo mismo no hace nada.
   *
   * Las muertes se juntan y se aplican después de mirar a todos, para que dos
   * serpientes que chocan de frente mueran las dos y no gane la que se revisó primero.
   */
  _resolveCollisions() {
    this._deaths.length = 0;

    for (const s of this.snakes) {
      if (!s.alive || s.spawnGrace > 0) continue;

      if (Math.hypot(s.x, s.y) > WORLD_RADIUS - s.radius) {
        this._deaths.push({ snake: s, killerId: -1 });
        continue;
      }

      let killerId = -1;
      const headR = s.radius * 0.72;

      this.bodyGrid.query(s.x, s.y, s.radius, (idx) => {
        if (killerId >= 0) return;
        if (this.segOwner[idx] === s.id) return;
        const dx = this.segX[idx] - s.x;
        const dy = this.segY[idx] - s.y;
        const rr = this.segR[idx] + headR;
        if (dx * dx + dy * dy < rr * rr) killerId = this.segOwner[idx];
      });

      if (killerId >= 0) this._deaths.push({ snake: s, killerId });
    }

    for (const death of this._deaths) this._kill(death.snake, death.killerId);
  }

  _kill(snake, killerId) {
    if (!snake.alive) return;
    snake.alive = false;
    this.food.dropLoot(snake);

    const killer = killerId >= 0 ? this.snakes.find((s) => s.id === killerId) : null;
    if (killer && killer !== snake) killer.kills++;

    this.events.push({
      type: 'death',
      name: snake.name,
      isPlayer: snake.isPlayer,
      by: killer ? killer.name : null,
      byPlayer: killer ? killer.isPlayer : false,
      mass: snake.mass,
    });

    if (!snake.isPlayer) {
      snake.respawnIn = randRange(BOTS.respawnDelay[0], BOTS.respawnDelay[1]);
    }
  }

  _respawnBots(dt) {
    for (const s of this.snakes) {
      if (s.alive || s.isPlayer) continue;
      s.respawnIn -= dt;
      if (s.respawnIn <= 0) this._spawnBot(s, false);
    }
  }

  _spawnBot(bot, initial) {
    const spot = this._findSpawnSpot();
    const mass = initial
      ? randRange(SNAKE.startMass, SNAKE.startMass * 6)
      : randRange(SNAKE.startMass, SNAKE.startMass * 2.5);

    bot.spawn(spot.x, spot.y, Math.atan2(-spot.y, -spot.x) + randRange(-1, 1), mass);
    bot.ai = bot.ai || makePersonality();
    bot.ai.retargetIn = 0;
  }

  /** Busca un hueco despejado y lejos del jugador. Nadie debe aparecer encima de ti. */
  _findSpawnSpot() {
    const player = this.player;
    let fallback = null;

    for (let attempt = 0; attempt < 24; attempt++) {
      const p = randomPointInCircle(WORLD_RADIUS * 0.86);
      if (fallback === null) fallback = p;

      if (player && player.alive) {
        const d = Math.hypot(p.x - player.x, p.y - player.y);
        if (d < BOTS.minSpawnDistanceFromPlayer) continue;
      }

      let blocked = false;
      this.bodyGrid.query(p.x, p.y, 130, (idx) => {
        const dx = this.segX[idx] - p.x;
        const dy = this.segY[idx] - p.y;
        if (dx * dx + dy * dy < 130 * 130) blocked = true;
      });

      if (!blocked) return p;
    }

    return fallback || { x: 0, y: 0 };
  }

  _updateLeaderboard() {
    const board = this._leaderboard;
    board.length = 0;
    for (const s of this.snakes) {
      if (s.alive) board.push(s);
    }
    board.sort((a, b) => b.mass - a.mass);

    this.playerRank = this.player && this.player.alive
      ? board.indexOf(this.player) + 1
      : 0;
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
