import { SNAKE } from './config.js';
import { Trail } from './trail.js';
import { saturate, turnToward } from './utils.js';
import { buildBodyColors, colorForSegment, headColorOf, getSkin } from './skins.js';

/**
 * Una serpiente. No sabe nada de dibujo ni de colisiones: solo avanza, gira,
 * crece y encoge. Quién la controla (jugador o bot) le escribe `targetAngle`
 * y `boosting`, y nada más.
 */
export class Snake {
  constructor({ id, name, isPlayer, skin }) {
    this.id = id;
    this.name = name;
    this.isPlayer = !!isPlayer;

    this.trail = new Trail(SNAKE.trailCap);
    this.segments = [];
    this.segmentCount = 0;

    this.setSkin(skin);

    this.alive = false;
    this.kills = 0;
    this.mass = 0;
  }

  setSkin(skin) {
    this.skin = typeof skin === 'string' ? getSkin(skin) : skin || getSkin();
    // Los tonos se precalculan una vez: cada tono distinto es un sprite que hay
    // que guardar, así que no conviene recalcularlos por cuadro ni dejarlos sueltos.
    this.bodyColors = buildBodyColors(this.skin);
    this.headColor = headColorOf(this.skin, this.bodyColors);
  }

  spawn(x, y, angle, mass) {
    this.x = x;
    this.y = y;
    this.angle = angle;
    this.targetAngle = angle;
    this.mass = mass;
    this.alive = true;
    this.boosting = false;
    this.wantsBoost = false;
    this.boostBudget = 0;
    this.kills = 0;
    this.spawnGrace = 1.2; // segundos de invulnerabilidad al aparecer

    this._recompute();
    this.trail.resetLine(x, y, angle, this.bodyLength, SNAKE.trailPointSpacing);
    this.resample();
  }

  /** Todo lo que depende de la masa. Se recalcula cada cuadro; es aritmética barata. */
  _recompute() {
    this.radius = saturate(this.mass, SNAKE.baseRadius, SNAKE.maxRadius, SNAKE.radiusK);
    this.bodyLength = Math.min(
      SNAKE.maxLength,
      SNAKE.baseLength + this.mass * SNAKE.lengthPerMass
    );
    this.speed = saturate(this.mass, SNAKE.baseSpeed, SNAKE.minSpeed, SNAKE.speedK);
    this.turnRate = saturate(this.mass, SNAKE.baseTurnRate, SNAKE.minTurnRate, SNAKE.turnK);
    this.segmentSpacing = Math.max(1, this.radius * SNAKE.segmentSpacingRatio);
  }

  /**
   * @param onDropPellet (x, y, mass) — se llama por cada pellet que suelta el boost.
   */
  update(dt, onDropPellet) {
    this._recompute();

    if (this.spawnGrace > 0) this.spawnGrace -= dt;

    // Acelerar cuesta masa, y esa masa cae al suelo detrás tuyo. Es el trade-off
    // central del juego: la velocidad se paga con tamaño, y lo que gastas se lo
    // puede comer quien te persigue.
    this.boosting = this.wantsBoost && this.mass > SNAKE.boostMinMass;
    let speed = this.speed;

    if (this.boosting) {
      speed *= SNAKE.boostMultiplier;
      const drain = Math.min(
        SNAKE.boostDrainPerSec * dt,
        this.mass - SNAKE.boostMinMass
      );
      this.mass -= drain;
      this.boostBudget += drain;

      while (this.boostBudget >= SNAKE.boostMassPerPellet) {
        this.boostBudget -= SNAKE.boostMassPerPellet;
        // Detrás de la COLA, no de la cabeza. Lo que sueltas queda atrás para
        // quien te persigue: por eso huir acelerando alimenta a tu perseguidor.
        const tail = this.segments[this.segmentCount - 1] || this;
        onDropPellet(tail.x, tail.y, SNAKE.boostMassPerPellet * 0.8, this.headColor);
      }
    }

    this.currentSpeed = speed;

    this.angle = turnToward(this.angle, this.targetAngle, this.turnRate * dt);

    const step = speed * dt;
    this.x += Math.cos(this.angle) * step;
    this.y += Math.sin(this.angle) * step;

    this._extendTrail();
    this.resample();
  }

  /** Agrega puntos al rastro cada `trailPointSpacing` unidades recorridas. */
  _extendTrail() {
    let lx = this.trail.xAt(0);
    let ly = this.trail.yAt(0);
    let dx = this.x - lx;
    let dy = this.y - ly;
    let d = Math.sqrt(dx * dx + dy * dy);
    let guard = 0;

    while (d >= SNAKE.trailPointSpacing && guard++ < 64) {
      const t = SNAKE.trailPointSpacing / d;
      lx += dx * t;
      ly += dy * t;
      this.trail.push(lx, ly);
      dx = this.x - lx;
      dy = this.y - ly;
      d = Math.sqrt(dx * dx + dy * dy);
    }
  }

  resample() {
    this.segmentCount = this.trail.sampleInto(
      this.segments,
      this.segmentSpacing,
      this.bodyLength,
      this.x,
      this.y
    );
  }

  grow(mass) {
    this.mass += mass;
  }

  /** Color del segmento `i` de `total`. i = 0 es la cabeza. */
  colorForSegment(i, total) {
    return colorForSegment(this.skin, this.bodyColors, i, total);
  }
}
