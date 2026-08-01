import { BOTS, WORLD_RADIUS, SNAKE } from './config.js';
import { randRange, angleDelta, normalizeAngle, TAU } from './utils.js';

/**
 * IA por dirección de volante.
 *
 * Un bot no sigue una fórmula fija: evalúa rumbos, como un jugador. Cada cuadro
 * genera candidatos, mide cuánto espacio libre tiene cada uno, y elige el que
 * mejor combina supervivencia con llegar a donde quiere ir.
 *
 * La medida es *distancia libre*, no "choca / no choca". Esa diferencia es la
 * que hace que se vean inteligentes: un callejón sin salida de 200 unidades no
 * es un choque, pero es una trampa, y con una señal binaria el bot se mete
 * igual. Midiendo distancia, prefiere el hueco ancho antes de quedar encerrado.
 */

/** Cuánto tira cada tipo de comida por encima de su valor nominal. */
const KIND_APPETITE = {
  loot: 1.9, // donde murió alguien: es la oportunidad de crecer de golpe
  spark: 1.3, // rastro de alguien acelerando
  grain: 1,
};

export function makePersonality() {
  return {
    // Qué tanto busca pelea en vez de solo comer. Tope moderado a propósito:
    // una arena donde todos cazan se aniquila sola y nadie llega a ser grande.
    aggression: randRange(0.05, 0.5),
    // Qué tan lejos mira y qué tan bien reacciona. Los malos son presa; los buenos, amenaza.
    skill: randRange(0.4, 1.0),
    // Qué tanto se arriesga por comida lejana.
    greed: randRange(0.3, 1.0),
    retargetIn: 0,
    target: null,
    targetKind: 'food',
    wanderAngle: Math.random() * TAU,
    panic: 0,
  };
}

export function thinkBot(bot, world, dt) {
  const p = bot.ai;
  p.retargetIn -= dt;

  if (p.retargetIn <= 0) {
    p.retargetIn = randRange(BOTS.retargetInterval[0], BOTS.retargetInterval[1]);
    chooseTarget(bot, world);
  }

  const desired = desiredAngle(bot, world);
  const chosen = steer(bot, world, desired);

  bot.targetAngle = chosen.angle;

  // El pánico decae solo. Sin esto, un bot que se asustó una vez acelera para
  // siempre y se consume a sí mismo.
  p.panic = Math.max(0, p.panic - dt * 1.6);
  if (chosen.room < 0.4) p.panic = Math.min(1, p.panic + dt * 3);

  bot.wantsBoost = shouldBoost(bot, world, chosen);
}

/* ------------------------------------------------------------------ objetivos */

function chooseTarget(bot, world) {
  const p = bot.ai;

  // Cerca del borde nada más importa: volver al centro o morir.
  if (Math.hypot(bot.x, bot.y) > WORLD_RADIUS - BOTS.borderMargin) {
    p.targetKind = 'center';
    p.target = { x: 0, y: 0 };
    return;
  }

  // Cazar: si hay alguien más chico y suficientemente cerca, cortarle el paso.
  if (Math.random() < p.aggression) {
    const prey = findPrey(bot, world);
    if (prey) {
      p.targetKind = 'prey';
      p.target = prey;
      return;
    }
  }

  const food = findFoodCluster(bot, world);
  if (food) {
    p.targetKind = 'food';
    p.target = food;
    return;
  }

  p.targetKind = 'wander';
  p.wanderAngle = normalizeAngle(p.wanderAngle + randRange(-0.8, 0.8));
  p.target = null;
}

/**
 * Busca un *montón* de comida, no la bolita más cercana.
 *
 * Perseguir el pellet más cercano hace que los bots zigzagueen entre migajas y
 * se vean tontos. Agrupando por celdas, el bot va hacia donde murió alguien —
 * que es exactamente adonde iría un jugador.
 */
function findFoodCluster(bot, world) {
  const range = 340 + bot.ai.greed * 560;
  const cell = 150;
  const buckets = new Map();

  world.food.grid.query(bot.x, bot.y, range, (i) => {
    const it = world.food.items[i];
    if (it === undefined || !it.active) return;

    // Una bolita de botín pesa mucho más que su valor nominal: además de valer
    // más, viene en montón, así que llegar ahí rinde más por segundo que picotear
    // granos sueltos. Los bots van al botín igual que iría un jugador.
    const weight = it.value * (KIND_APPETITE[it.kind] || 1);

    const key = Math.floor(it.x / cell) * 10007 + Math.floor(it.y / cell);
    let b = buckets.get(key);
    if (b === undefined) {
      b = { x: 0, y: 0, value: 0 };
      buckets.set(key, b);
    }
    b.x += it.x * weight;
    b.y += it.y * weight;
    b.value += weight;
  });

  let best = null;
  let bestScore = -Infinity;

  for (const b of buckets.values()) {
    const cx = b.x / b.value;
    const cy = b.y / b.value;
    const dx = cx - bot.x;
    const dy = cy - bot.y;
    const d = Math.hypot(dx, dy) || 1;

    // Vale lo que hay, dividido por lo que cuesta llegar. Girar 180 grados cuesta.
    const alignment = (Math.cos(bot.angle) * dx + Math.sin(bot.angle) * dy) / d;
    const score = (b.value * 45) / d + alignment * 0.7;

    if (score > bestScore) {
      bestScore = score;
      best = { x: cx, y: cy };
    }
  }

  return best;
}

function findPrey(bot, world) {
  let best = null;
  let bestD = Infinity;

  for (const other of world.snakes) {
    if (other === bot || !other.alive) continue;
    // Solo presas claramente más chicas: perseguir a un igual es apostar a un
    // choque de frente donde mueren los dos.
    if (other.mass > bot.mass * 0.6) continue;

    const d = Math.hypot(other.x - bot.x, other.y - bot.y);
    if (d > 560 || d > bestD) continue;

    bestD = d;
    best = other;
  }

  if (!best) return null;

  // Apuntar a donde va a estar, no a donde está. Matar es cortarle el paso.
  const lead = Math.min(bestD * 0.9, 300);
  return {
    x: best.x + Math.cos(best.angle) * lead,
    y: best.y + Math.sin(best.angle) * lead,
  };
}

function desiredAngle(bot, world) {
  const p = bot.ai;
  if (p.targetKind === 'wander' || !p.target) return p.wanderAngle;
  return Math.atan2(p.target.y - bot.y, p.target.x - bot.x);
}

/* -------------------------------------------------------------------- volante */

function steer(bot, world, desired) {
  const p = bot.ai;
  const reach =
    (BOTS.lookaheadBase + bot.radius * BOTS.lookaheadPerRadius) * (0.7 + p.skill * 1.1);

  const threat = nearestThreat(bot, world);

  let bestAngle = desired;
  let bestScore = -Infinity;
  let bestRoom = 0;

  for (const offset of BOTS.candidateAngles) {
    const angle = normalizeAngle(desired + offset);

    // Fracción del alcance que puede recorrer sin chocar. 1 = despejado.
    const room = freeRoom(bot, world, angle, reach);

    // Un giro que no alcanza a completar a tiempo no es una salida real.
    const turnCost = Math.abs(angleDelta(bot.angle, angle));

    // La pericia decide cuánto pesa la seguridad: un bot torpe se mete donde
    // uno bueno no, y eso es lo que lo vuelve presa en vez de amenaza.
    let score =
      room * (3.4 + p.skill * 8.5) - Math.abs(offset) * 0.85 - turnCost * 0.4;

    // Alejarse de una cabeza más grande que viene hacia ti.
    if (threat !== null) {
      const away = -Math.cos(angle - threat.bearing);
      score += away * threat.pressure * (1.2 + p.skill * 2.2);
    }

    if (score > bestScore) {
      bestScore = score;
      bestAngle = angle;
      bestRoom = room;
    }
  }

  return { angle: bestAngle, room: bestRoom, threat };
}

/**
 * Cuánto camino libre hay en este rumbo, como fracción de `reach`.
 * Devuelve 1 si está completamente despejado.
 */
function freeRoom(bot, world, angle, reach) {
  const steps = 6;
  const cos = Math.cos(angle);
  const sin = Math.sin(angle);
  const probeR = bot.radius * 1.4;
  const edge = WORLD_RADIUS - bot.radius * 2;

  for (let s = 1; s <= steps; s++) {
    const t = s / steps;
    const px = bot.x + cos * reach * t;
    const py = bot.y + sin * reach * t;

    if (px * px + py * py > edge * edge) return (s - 1) / steps;

    let hit = false;
    world.bodyGrid.query(px, py, probeR, (idx) => {
      if (hit) return;
      if (world.segOwner[idx] === bot.id) return;
      const dx = world.segX[idx] - px;
      const dy = world.segY[idx] - py;
      const rr = world.segR[idx] + probeR;
      if (dx * dx + dy * dy < rr * rr) hit = true;
    });

    if (hit) return (s - 1) / steps;
  }

  return 1;
}

/**
 * La cabeza enemiga más peligrosa: grande, cerca, y viniendo hacia aquí.
 *
 * Sin esto los bots solo esquivan cuerpos ya colocados y se dejan interceptar
 * de frente, que es justo la jugada con la que un jugador humano los mata.
 */
function nearestThreat(bot, world) {
  let best = null;
  let bestPressure = 0;

  for (const other of world.snakes) {
    if (other === bot || !other.alive) continue;

    // Cualquiera de tamaño parecido o mayor, no solo los más grandes. De frente
    // mueren las dos, así que un empate también es una amenaza: ignorarlo era
    // lo que hacía que los bots se aniquilaran entre sí de a pares.
    if (other.mass < bot.mass * 0.8) continue;

    const dx = other.x - bot.x;
    const dy = other.y - bot.y;
    const d = Math.hypot(dx, dy);
    if (d > 460 || d < 1) continue;

    // ¿Viene hacia mí? 1 = de frente, 0 o menos = se aleja.
    const closing = (Math.cos(other.angle) * -dx + Math.sin(other.angle) * -dy) / d;
    if (closing < 0.2) continue;

    // Pesa más quien es más grande: perder contra alguien enorme cuesta más.
    const sizeRatio = Math.min(2, other.mass / Math.max(1, bot.mass));
    const pressure = closing * (1 - d / 460) * (0.6 + sizeRatio * 0.5);
    if (pressure > bestPressure) {
      bestPressure = pressure;
      best = { bearing: Math.atan2(dy, dx), pressure };
    }
  }

  return best;
}

function shouldBoost(bot, world, chosen) {
  const p = bot.ai;

  // Nunca gastarse hasta desaparecer.
  if (bot.mass < SNAKE.boostMinMass + 40) return false;

  // Escapar: sin salida, o con una cabeza grande encima.
  if (p.panic > 0.35) return true;
  if (chosen.threat !== null && chosen.threat.pressure > 0.45 && p.skill > 0.45) return true;

  // Rematar una cacería, pero solo si el camino está despejado: acelerar hacia
  // un cuerpo es la forma más rápida de morir.
  if (p.targetKind === 'prey' && p.target && chosen.room > 0.85) {
    const d = Math.hypot(p.target.x - bot.x, p.target.y - bot.y);
    if (d < 360) return true;
  }

  return false;
}
