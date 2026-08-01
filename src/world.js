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
    this._nextId = 1;
    this._usedNames = new Set();
  }

  reset(playerName, playerSkinId) {
    this.time = 0;
    this.events.length = 0;
    this.snakes.length = 0;
    this._nextId = 1;
    this._usedNames.clear();
    this.food.reset();

    const player = new Snake({
      id: 0,
      name: playerName || 'tú',
      isPlayer: true,
      skin: getSkin(playerSkinId || DEFAULT_SKIN_ID),
    });
    this.player = player;
    this.snakes.push(player);

    for (let i = 0; i < BOTS.count; i++) this._createBot();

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

  /**
   * Arena de servidor: solo bots, sin jugador local.
   *
   * Los humanos entran después con addHuman(). Todo lo demás —comida, choques,
   * botín, IA— es exactamente el mismo código que corre en el modo solo, y esa
   * es la razón de que el servidor no sea un segundo juego que mantener.
   */
  resetArena(targetSnakes) {
    this.time = 0;
    this.events.length = 0;
    this.snakes.length = 0;
    this.player = null;
    this._nextId = 1;
    this._usedNames.clear();
    this.food.reset();

    for (let i = 0; i < targetSnakes; i++) {
      const bot = this._createBot();
      this._spawnBot(bot, true);
    }

    this._rebuildBodyGrid();
    this.food.rebuildGrid();
    this._updateLeaderboard();
  }

  _createBot() {
    const bot = new Snake({
      id: this._nextId++,
      name: this._takeName(),
      isBot: true,
      // Skins al azar entre los bots: una arena donde todos son iguales se
      // siente artificial, y los animales son justamente lo que da vida.
      skin: pick(SKINS),
    });
    bot.ai = makePersonality();
    bot.respawnIn = 0;
    this.snakes.push(bot);
    return bot;
  }

  /** Un nombre sin repetir mientras queden libres. Dos "Kraken" en la misma
   *  tabla delatan al instante que del otro lado no hay nadie. */
  _takeName() {
    for (let i = 0; i < 12; i++) {
      const n = pickNames(1)[0];
      if (!this._usedNames.has(n)) {
        this._usedNames.add(n);
        return n;
      }
    }
    return 'jugador' + Math.floor(Math.random() * 900 + 100);
  }

  /**
   * Suma una serpiente controlada por una persona a través de la red.
   *
   * Nace MUERTA a propósito. Entre que el socket conecta y que el navegador
   * empieza a dibujar y a mandar rumbo pasan unas décimas; si la serpiente
   * entrara ya viva, saldría recta hacia donde mirase y se estrellaría antes de
   * que su dueño llegue a tocar nada. Reaparece con el primer mando que llegue.
   */
  addHuman({ name, skinId }) {
    const snake = new Snake({
      id: this._nextId++,
      name: (name || 'jugador').slice(0, 14),
      isBot: false,
      skin: getSkin(skinId || DEFAULT_SKIN_ID),
    });
    snake.alive = false;
    snake.mass = SNAKE.startMass;
    this.snakes.push(snake);
    return snake;
  }

  /** Devuelve a la vida a una persona que pidió revancha. */
  respawnHuman(snake) {
    const spot = this._findSpawnSpot();
    snake.spawn(spot.x, spot.y, Math.atan2(-spot.y, -spot.x), SNAKE.startMass);
    return snake;
  }

  removeSnake(snake) {
    const i = this.snakes.indexOf(snake);
    if (i >= 0) this.snakes.splice(i, 1);
  }

  /**
   * Mantiene constante la población total quitando o poniendo bots según cuánta
   * gente real haya.
   *
   * La densidad es lo que decide si la arena se siente viva o vacía —se calculó
   * al elegir el radio del mundo— y no puede depender de cuántos humanos hubo la
   * suerte de tener conectados en ese momento.
   */
  balanceBots(targetTotal) {
    const bots = this.snakes.filter((s) => s.isBot);
    const humans = this.snakes.length - bots.length;
    let want = Math.max(0, targetTotal - humans);

    while (bots.length > want) {
      const victim = bots.pop();
      // Se va sin dejar botín: no es una muerte, es que nunca estuvo.
      this.removeSnake(victim);
    }

    while (bots.length < want) {
      const bot = this._createBot();
      this._spawnBot(bot, false);
      bots.push(bot);
    }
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
    //
    //    La condición mira `isBot` y no "no es el jugador" porque en el servidor
    //    hay muchos humanos: a todos ellos les escribe el rumbo la red, no la IA.
    for (const s of this.snakes) {
      if (s.alive && s.isBot) thinkBot(s, this, dt);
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
      id: snake.id,
      name: snake.name,
      isPlayer: snake.isPlayer,
      by: killer ? killer.name : null,
      byId: killer ? killer.id : -1,
      byPlayer: killer ? killer.isPlayer : false,
      mass: snake.mass,
    });

    // Solo los bots vuelven solos. Una persona decide cuándo revivir.
    if (snake.isBot) {
      snake.respawnIn = randRange(BOTS.respawnDelay[0], BOTS.respawnDelay[1]);
    }
  }

  _respawnBots(dt) {
    for (const s of this.snakes) {
      if (s.alive || !s.isBot) continue;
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

  /**
   * Busca un hueco despejado y lejos de la gente. Nadie debe aparecer encima de ti.
   *
   * Mira a TODOS los humanos, no solo al jugador local: en el servidor hay
   * muchos, y aparecer pegado a cualquiera de ellos es igual de injusto.
   */
  _findSpawnSpot() {
    let fallback = null;

    for (let attempt = 0; attempt < 24; attempt++) {
      const p = randomPointInCircle(WORLD_RADIUS * 0.86);
      if (fallback === null) fallback = p;

      let tooClose = false;
      for (const s of this.snakes) {
        if (s.isBot || !s.alive) continue;
        if (Math.hypot(p.x - s.x, p.y - s.y) < BOTS.minSpawnDistanceFromPlayer) {
          tooClose = true;
          break;
        }
      }
      if (tooClose) continue;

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
