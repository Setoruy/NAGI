import { BOTS, WORLD_RADIUS, SNAKE } from './config.js';
import { randRange, angleDelta, normalizeAngle, TAU } from './utils.js';

/**
 * IA por dirección de volante.
 *
 * Un bot no sigue una fórmula fija: evalúa rumbos, como un jugador. Cada cuadro
 * genera candidatos alrededor de la dirección que quiere tomar, proyecta cada uno
 * hacia adelante, castiga los que llevan a un cuerpo ajeno o al borde, y se queda
 * con el rumbo seguro más parecido al que quería.
 *
 * Ese único mecanismo produce esquivar, rodear, perseguir y huir sin escribir un
 * caso para cada uno.
 */

export function makePersonality() {
  return {
    // Qué tanto busca pelea en vez de solo comer.
    aggression: randRange(0.05, 0.75),
    // Qué tan lejos mira y qué tan bien reacciona. Los malos son presa; los buenos, amenaza.
    skill: randRange(0.35, 1.0),
    // Qué tanto se arriesga por comida lejana.
    greed: randRange(0.3, 1.0),
    retargetIn: 0,
    target: null,
    targetKind: 'food',
    wanderAngle: Math.random() * TAU,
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
  const chosen = steerSafely(bot, world, desired);

  bot.targetAngle = chosen.angle;
  bot.wantsBoost = shouldBoost(bot, world, chosen);
}

function chooseTarget(bot, world) {
  const p = bot.ai;

  // Cerca del borde nada más importa: volver al centro o morir.
  const distFromCenter = Math.hypot(bot.x, bot.y);
  if (distFromCenter > WORLD_RADIUS - BOTS.borderMargin) {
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

  const food = findFood(bot, world);
  if (food) {
    p.targetKind = 'food';
    p.target = food;
    return;
  }

  p.targetKind = 'wander';
  p.wanderAngle = normalizeAngle(p.wanderAngle + randRange(-0.8, 0.8));
  p.target = null;
}

function findFood(bot, world) {
  const range = 320 + bot.ai.greed * 520;
  let best = null;
  let bestScore = -Infinity;

  world.food.grid.query(bot.x, bot.y, range, (i) => {
    const it = world.food.items[i];
    if (it === undefined || !it.active) return;
    const dx = it.x - bot.x;
    const dy = it.y - bot.y;
    const d = Math.hypot(dx, dy) || 1;

    // Prefiere lo valioso y lo que ya tiene por delante: girar 180 grados cuesta caro.
    const alignment = (Math.cos(bot.angle) * dx + Math.sin(bot.angle) * dy) / d;
    const score = (it.value * 60) / d + alignment * 0.55;

    if (score > bestScore) {
      bestScore = score;
      best = it;
    }
  });

  return best;
}

function findPrey(bot, world) {
  let best = null;
  let bestD = Infinity;

  for (const other of world.snakes) {
    if (other === bot || !other.alive) continue;
    if (other.mass > bot.mass * 0.75) continue;

    const d = Math.hypot(other.x - bot.x, other.y - bot.y);
    if (d > 520 || d > bestD) continue;

    bestD = d;
    best = other;
  }

  if (!best) return null;

  // Apuntar a donde va a estar, no a donde está. Matar es cortarle el paso.
  const lead = Math.min(bestD * 0.85, 260);
  return {
    x: best.x + Math.cos(best.angle) * lead,
    y: best.y + Math.sin(best.angle) * lead,
  };
}

function desiredAngle(bot, world) {
  const p = bot.ai;

  if (p.targetKind === 'wander' || !p.target) {
    return p.wanderAngle;
  }
  return Math.atan2(p.target.y - bot.y, p.target.x - bot.x);
}

/**
 * Prueba rumbos candidatos y devuelve el mejor: el más cercano al deseado que no
 * termine en un choque.
 */
function steerSafely(bot, world, desired) {
  const p = bot.ai;
  const lookahead =
    (BOTS.lookaheadBase + bot.radius * BOTS.lookaheadPerRadius) * (0.55 + p.skill * 0.85);

  let bestAngle = desired;
  let bestScore = -Infinity;
  let bestDanger = 1;

  for (const offset of BOTS.candidateAngles) {
    const angle = normalizeAngle(desired + offset);

    // Descartar lo que ni siquiera puede alcanzar a girar a tiempo.
    const turnCost = Math.abs(angleDelta(bot.angle, angle));
    const danger = dangerAlong(bot, world, angle, lookahead);

    // Un rumbo despejado y parecido al deseado gana. La pericia decide cuánto
    // pesa el peligro: un bot torpe se mete donde uno bueno no.
    const score = -danger * (2.2 + p.skill * 5.5) - Math.abs(offset) * 0.9 - turnCost * 0.35;

    if (score > bestScore) {
      bestScore = score;
      bestAngle = angle;
      bestDanger = danger;
    }
  }

  return { angle: bestAngle, danger: bestDanger };
}

/**
 * Devuelve 0 si el rumbo está despejado, y entre 0.42 y 1 si lleva a un choque.
 *
 * El piso de 0.42 importa: una amenaza detectada al final del alcance sigue
 * siendo una amenaza. Con un peligro que crecía solo al estar encima, a los bots
 * les salía más barato seguir recto hacia la pared que girar, y se suicidaban
 * contra el borde en masa.
 */
function dangerAlong(bot, world, angle, lookahead) {
  const steps = 5;
  const cos = Math.cos(angle);
  const sin = Math.sin(angle);
  const probeR = bot.radius * 1.5;
  const edge = WORLD_RADIUS - bot.radius * 2;

  for (let s = 1; s <= steps; s++) {
    const t = s / steps;
    const px = bot.x + cos * lookahead * t;
    const py = bot.y + sin * lookahead * t;

    // El borde del mundo mata igual que un cuerpo.
    if (px * px + py * py > edge * edge) return proximityDanger(t);

    let hit = false;
    world.bodyGrid.query(px, py, probeR, (idx) => {
      if (hit) return;
      if (world.segOwner[idx] === bot.id) return;
      const dx = world.segX[idx] - px;
      const dy = world.segY[idx] - py;
      const rr = world.segR[idx] + probeR;
      if (dx * dx + dy * dy < rr * rr) hit = true;
    });

    if (hit) return proximityDanger(t);
  }

  return 0;
}

/** Lo cercano asusta más, pero lo lejano nunca deja de asustar. */
function proximityDanger(t) {
  return 0.42 + (1 - t) * 0.58;
}

function shouldBoost(bot, world, chosen) {
  if (bot.mass < SNAKE.boostMinMass + 25) return false;
  const p = bot.ai;

  // Huir de un peligro cercano.
  if (chosen.danger > 0.35 && p.skill > 0.5) return true;

  // Rematar una cacería.
  if (p.targetKind === 'prey' && p.target) {
    const d = Math.hypot(p.target.x - bot.x, p.target.y - bot.y);
    if (d < 340) return true;
  }

  return false;
}
