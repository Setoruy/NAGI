import { FOOD, WORLD_RADIUS } from './config.js';
import { SpatialGrid } from './grid.js';
import { randRange, randomPointInCircle, pick, TAU } from './utils.js';

const PELLET_COLORS = [
  '#ff4fa3',
  '#ffd166',
  '#2ee6d6',
  '#8b5cf6',
  '#5df7a4',
  '#4cc9f0',
  '#ff9f1c',
];

/**
 * Los pellets del mapa. Se guardan en un pool con lista de libres: comer y soltar
 * comida pasa cientos de veces por segundo y crear objetos nuevos cada vez sería
 * regalarle trabajo al recolector de basura.
 */
export class FoodField {
  constructor() {
    this.items = [];
    this.free = [];
    this.grid = new SpatialGrid(90);

    // El servidor lo enciende para poder mandar solo diferencias por la red.
    // En modo solo queda apagado y no cuesta nada.
    this.trackChanges = false;
    this.dirty = new Set();
  }

  /**
   * Devuelve qué cambió desde la última llamada y limpia el registro.
   *
   * Se guarda una lista de índices "tocados" y no dos listas de altas y bajas
   * porque un mismo pellet puede nacer y morir dentro del mismo tick —alguien
   * suelta masa acelerando y otro se la come en el acto—, y ahí el orden en que
   * se apliquen decide si el cliente termina con basura. Mirando el estado
   * actual de cada índice tocado, la respuesta es siempre la correcta.
   */
  flushChanges() {
    const added = [];
    const removed = [];
    for (const idx of this.dirty) {
      const it = this.items[idx];
      if (it !== undefined && it.active) added.push(idx);
      else removed.push(idx);
    }
    this.dirty.clear();
    return { added, removed };
  }

  reset() {
    this.items.length = 0;
    this.free.length = 0;
    for (let i = 0; i < FOOD.count; i++) {
      const p = randomPointInCircle(WORLD_RADIUS * 0.97);
      this.add(p.x, p.y, randRange(FOOD.minValue, FOOD.maxValue), pick(PELLET_COLORS), 'grain');
    }
  }

  /**
   * @param kind 'grain' (comida del mapa) | 'spark' (soltado al acelerar) | 'loot' (de una muerte)
   *
   * El tamaño lo decide el tipo, no el valor. Que el botín se vea distinto es
   * información de juego: le dice al jugador dónde murió alguien, y eso vale más
   * que la precisión de representar cuánta masa tiene cada bolita.
   */
  add(x, y, value, color, kind) {
    const k = kind || 'grain';
    const [rMin, rMax] = FOOD.radius[k] || FOOD.radius.grain;
    const [vMin, vMax] = FOOD.valueSpan[k] || FOOD.valueSpan.grain;

    // Dentro de su rango, sí se ordena por valor.
    const t = Math.max(0, Math.min(1, (value - vMin) / Math.max(0.001, vMax - vMin)));
    const radius = rMin + t * (rMax - rMin);

    const idx = this.free.length > 0 ? this.free.pop() : this.items.length;
    const existing = this.items[idx];
    const color2 = color || pick(PELLET_COLORS);

    if (existing === undefined) {
      this.items[idx] = {
        x, y, value, radius, kind: k,
        color: color2,
        active: true,
        phase: Math.random() * TAU,
      };
    } else {
      existing.x = x;
      existing.y = y;
      existing.value = value;
      existing.radius = radius;
      existing.kind = k;
      existing.color = color2;
      existing.active = true;
      existing.phase = Math.random() * TAU;
    }
    if (this.trackChanges) this.dirty.add(idx);
    return idx;
  }

  remove(idx) {
    const it = this.items[idx];
    if (it === undefined || !it.active) return;
    it.active = false;
    this.free.push(idx);
    if (this.trackChanges) this.dirty.add(idx);
  }

  get activeCount() {
    return this.items.length - this.free.length;
  }

  rebuildGrid() {
    this.grid.clear();
    for (let i = 0; i < this.items.length; i++) {
      const it = this.items[i];
      if (it !== undefined && it.active) this.grid.insert(it.x, it.y, i);
    }
  }

  /** Repone lo comido para que el mapa nunca se vacíe. */
  replenish() {
    let missing = FOOD.count - this.activeCount;
    while (missing-- > 0) {
      const p = randomPointInCircle(WORLD_RADIUS * 0.97);
      this.add(p.x, p.y, randRange(FOOD.minValue, FOOD.maxValue), pick(PELLET_COLORS), 'grain');
    }
  }

  /**
   * Atrae hacia la cabeza los pellets cercanos y se come los que la tocan.
   * El imán no es adorno: sin él, comer a alta velocidad se siente impreciso.
   */
  consume(snake, dt, onEat) {
    const reach = snake.radius * FOOD.magnetRatio;
    const eatDist = snake.radius * FOOD.eatRatio;

    this.grid.query(snake.x, snake.y, reach, (i) => {
      const it = this.items[i];
      if (it === undefined || !it.active) return;

      const dx = snake.x - it.x;
      const dy = snake.y - it.y;
      const d2 = dx * dx + dy * dy;
      const hit = eatDist + it.radius;

      if (d2 <= hit * hit) {
        this.remove(i);
        onEat(it.value);
        return;
      }

      if (d2 <= reach * reach) {
        const d = Math.sqrt(d2) || 1;
        const pull = Math.min(d, FOOD.magnetSpeed * dt);
        it.x += (dx / d) * pull;
        it.y += (dy / d) * pull;
      }
    });
  }

  /**
   * Convierte a una serpiente muerta en pellets repartidos por donde estaba su cuerpo.
   * Se pierde una fracción para que la masa total del mundo no se infle sin control.
   */
  dropLoot(snake) {
    const total = snake.mass * (1 - FOOD.dropLossRatio);

    // El tope es lo que hace que matar a un grande se sienta distinto: pasado
    // cierto tamaño no salen MÁS bolitas, salen bolitas más gordas. Sin él, la
    // masa se repartía siempre en porciones de nueve y la muerte de un gigante
    // se veía igual que la de un recién nacido, solo que más larga.
    const count = Math.min(
      FOOD.dropMaxPellets,
      Math.max(3, Math.round(total / FOOD.dropPelletMass))
    );
    const perPellet = total / count;
    const segs = snake.segmentCount;

    for (let i = 0; i < count; i++) {
      let x, y;
      if (segs > 0) {
        const s = snake.segments[Math.floor((i / count) * segs)];
        const jitter = snake.radius * 0.9;
        x = s.x + randRange(-jitter, jitter);
        y = s.y + randRange(-jitter, jitter);
      } else {
        x = snake.x + randRange(-20, 20);
        y = snake.y + randRange(-20, 20);
      }
      // Sin tope al valor: cualquier recorte aquí destruye masa en silencio, y
      // el reparto en `count` ya la mantiene en un rango razonable.
      this.add(x, y, perPellet, snake.bodyColors[i % snake.bodyColors.length], 'loot');
    }
  }
}
