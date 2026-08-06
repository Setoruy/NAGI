import { THEME, WORLD_RADIUS } from './config.js';
import { getSegmentSprite, getPelletSprite, SPRITE_SCALE, PELLET_SPRITE_SCALE } from './sprites.js';
import { TAU } from './utils.js';
import { buildBodyColors, colorForSegment, headColorOf } from './skins.js';

const EMPTY_DECOR = {};

/**
 * Dibujo en Canvas 2D.
 *
 * Es el único archivo que sabe que existe un canvas. El resto del juego solo
 * llama a init/resize/draw. Si algún día hace falta WebGL, se reemplaza este
 * módulo y nada más.
 *
 * Las dos reglas que sostienen los 60 fps:
 *   1. Nada se dibuja a mano por cuadro — todo son estampas de sprites cacheados.
 *   2. Nada que esté fuera de cámara llega siquiera a intentarse.
 */
export class Renderer {
  init(canvas) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d', { alpha: false });
    if (!this.ctx) throw new Error('Este navegador no soporta Canvas 2D.');
    this.resize();
  }

  resize() {
    // Se limita a 2 el ratio de píxeles: en una pantalla 3x, renderizar a
    // resolución nativa cuadruplica el trabajo sin que se note la diferencia.
    this.dpr = Math.min(2, window.devicePixelRatio || 1);
    this.width = this.canvas.clientWidth || window.innerWidth;
    this.height = this.canvas.clientHeight || window.innerHeight;
    this.canvas.width = Math.max(1, Math.round(this.width * this.dpr));
    this.canvas.height = Math.max(1, Math.round(this.height * this.dpr));
    this._buildVignette();
  }

  _buildVignette() {
    if (THEME.vignette <= 0) {
      this._vignette = null;
      return;
    }
    const ctx = this.ctx;
    const cx = this.width / 2;
    const cy = this.height / 2;
    const r = Math.hypot(cx, cy);
    const g = ctx.createRadialGradient(cx, cy, r * 0.52, cx, cy, r);
    g.addColorStop(0, 'rgba(0,0,0,0)');
    g.addColorStop(1, `rgba(0,0,0,${THEME.vignette})`);
    this._vignette = g;
  }

  draw(world, camera, aim = null) {
    const ctx = this.ctx;
    const W = this.width;
    const H = this.height;

    ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    ctx.fillStyle = THEME.background;
    ctx.fillRect(0, 0, W, H);

    ctx.save();
    ctx.translate(W / 2 + camera.offsetX, H / 2 + camera.offsetY);
    ctx.scale(camera.scale, camera.scale);
    ctx.translate(-camera.x, -camera.y);

    const halfW = W / (2 * camera.scale);
    const halfH = H / (2 * camera.scale);
    const view = {
      minX: camera.x - halfW,
      maxX: camera.x + halfW,
      minY: camera.y - halfH,
      maxY: camera.y + halfH,
    };

    this._drawGrid(ctx, view);
    this._drawBorder(ctx, camera);
    this._drawFood(ctx, world, view);
    this._drawSnakes(ctx, world, view);
    if (aim !== null) this._drawAim(ctx, aim, camera);
    this._drawNames(ctx, world, camera, view);

    ctx.restore();

    if (this._vignette !== null) {
      ctx.fillStyle = this._vignette;
      ctx.fillRect(0, 0, W, H);
    }

    this._drawMinimap(ctx, world);
  }

  _drawGrid(ctx, view) {
    const step = THEME.gridStep;
    ctx.beginPath();
    const x0 = Math.floor(view.minX / step) * step;
    const y0 = Math.floor(view.minY / step) * step;

    for (let x = x0; x <= view.maxX; x += step) {
      ctx.moveTo(x, view.minY);
      ctx.lineTo(x, view.maxY);
    }
    for (let y = y0; y <= view.maxY; y += step) {
      ctx.moveTo(view.minX, y);
      ctx.lineTo(view.maxX, y);
    }

    ctx.strokeStyle = THEME.gridLine;
    ctx.lineWidth = 1.4;
    ctx.stroke();
  }

  _drawBorder(ctx, camera) {
    // El borde mata, así que tiene que verse llegar. Solo se dibuja cuando la
    // cámara está lo bastante cerca como para que aparezca en pantalla.
    const distToEdge = WORLD_RADIUS - Math.hypot(camera.x, camera.y);
    const visibleRange = Math.max(this.width, this.height) / camera.scale;
    if (distToEdge > visibleRange) return;

    ctx.save();
    ctx.beginPath();
    ctx.arc(0, 0, WORLD_RADIUS, 0, TAU);
    ctx.strokeStyle = THEME.borderGlow;
    ctx.lineWidth = 9 / camera.scale;
    if (THEME.glow > 0) {
      ctx.shadowColor = THEME.borderGlow;
      ctx.shadowBlur = 26;
    }
    ctx.globalAlpha = 0.9;
    ctx.stroke();
    ctx.restore();
  }

  _drawFood(ctx, world, view) {
    const items = world.food.items;
    const t = world.time;

    for (let i = 0; i < items.length; i++) {
      const it = items[i];
      // El hueco es posible y no es un error: en línea el servidor manda solo
      // los pellets activos con su índice original, así que el array llega con
      // agujeros donde había inactivos. Sin esta guarda el dibujo reventaba
      // justo antes de las serpientes, y el juego se veía como una cuadrícula
      // vacía sin dar ni un aviso.
      if (it === undefined || !it.active) continue;
      if (it.x < view.minX - 20 || it.x > view.maxX + 20) continue;
      if (it.y < view.minY - 20 || it.y > view.maxY + 20) continue;

      // Un latido lento para que el mapa no se vea muerto. Cada pellet tiene su
      // propia fase, así que no pulsan todos a la vez como un semáforo.
      const pulse = 1 + Math.sin(t * 2.6 + it.phase) * 0.12;
      const half = it.radius * PELLET_SPRITE_SCALE * pulse;
      const sprite = getPelletSprite(it.color);
      ctx.drawImage(sprite.canvas, it.x - half, it.y - half, half * 2, half * 2);
    }
  }

  _drawSnakes(ctx, world, view) {
    for (const s of world.snakes) {
      if (!s.alive || s.segmentCount === 0) continue;

      const half = s.radius * SPRITE_SCALE;
      const size = half * 2;
      const minX = view.minX - half;
      const maxX = view.maxX + half;
      const minY = view.minY - half;
      const maxY = view.maxY + half;
      const n = s.segmentCount;
      const decor = s.skin.head || EMPTY_DECOR;
      const headVisible =
        s.x >= minX && s.x <= maxX && s.y >= minY && s.y <= maxY;

      if (decor.tailFin && n > 2) this._drawTailFin(ctx, s, decor);

      // De la cola hacia la cabeza, para que la cabeza quede encima del cuerpo.
      // Se para en 1: la cuenta 0 es la cabeza y va después de su decoración.
      for (let i = n - 1; i >= 1; i--) {
        const seg = s.segments[i];
        if (seg.x < minX || seg.x > maxX || seg.y < minY || seg.y > maxY) continue;
        const sprite = getSegmentSprite(s.colorForSegment(i, n));
        ctx.drawImage(sprite.canvas, seg.x - half, seg.y - half, size, size);
      }

      if (!headVisible) continue;

      if (s.boosting) {
        // Acelerar se ve: la cabeza se enciende. Sin señal visual, el jugador no
        // conecta que está gastando masa.
        const bh = half * 1.5;
        ctx.save();
        ctx.globalAlpha = 0.45;
        const sprite = getSegmentSprite(s.headColor);
        ctx.drawImage(sprite.canvas, s.x - bh, s.y - bh, bh * 2, bh * 2);
        ctx.restore();
      }

      // Lo que va DETRÁS de la cabeza: melena, orejas, cuernos, aletas.
      this._drawHeadBehind(ctx, s, decor);

      const headSprite = getSegmentSprite(s.colorForSegment(0, n));
      ctx.drawImage(headSprite.canvas, s.x - half, s.y - half, size, size);

      // Y lo que va delante: hocico, ojos, bigotes.
      this._drawHeadFront(ctx, s, decor);
    }
  }

  /**
   * La flecha del esquema "Flecha". Solo se dibuja la tuya: la de los demás no
   * aporta nada y llenaría la pantalla.
   *
   * Todo va dividido por la escala de la cámara para que se vea del mismo tamaño
   * estés grande o chico — igual que los nombres.
   */
  _drawAim(ctx, aim, camera) {
    const k = 1 / camera.scale;
    const dist = aim.radius + 22 * k;
    const x = aim.x + Math.cos(aim.angle) * dist;
    const y = aim.y + Math.sin(aim.angle) * dist;
    const size = 12 * k;

    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(aim.angle);
    ctx.beginPath();
    ctx.moveTo(size, 0);
    ctx.lineTo(-size * 0.7, size * 0.72);
    ctx.lineTo(-size * 0.3, 0);
    ctx.lineTo(-size * 0.7, -size * 0.72);
    ctx.closePath();
    ctx.fillStyle = THEME.aimFill;
    ctx.fill();
    ctx.lineWidth = 2.2 * k;
    ctx.strokeStyle = THEME.aimEdge;
    ctx.stroke();
    ctx.restore();
  }

  /**
   * Decoración que se dibuja antes que la cabeza, para que asome por detrás.
   * Es lo que da silueta: un león y un gato se distinguen de lejos por el
   * contorno, mucho antes que por el color.
   */
  _drawHeadBehind(ctx, s, decor) {
    const r = s.radius;
    const fx = Math.cos(s.angle);
    const fy = Math.sin(s.angle);
    const sx = -fy;
    const sy = fx;

    if (decor.mane) {
      ctx.fillStyle = decor.mane;
      ctx.beginPath();
      ctx.arc(s.x, s.y, r * 1.62, 0, TAU);
      ctx.fill();
      // Mechones: sin ellos la melena es un disco y parece un error.
      ctx.beginPath();
      for (let i = 0; i < 9; i++) {
        const a = s.angle + (i / 9) * TAU;
        ctx.moveTo(s.x, s.y);
        ctx.arc(s.x + Math.cos(a) * r * 1.62, s.y + Math.sin(a) * r * 1.62, r * 0.42, 0, TAU);
      }
      ctx.fill();
    }

    if (decor.horns) {
      ctx.fillStyle = decor.horns;
      for (let side = -1; side <= 1; side += 2) {
        const bx = s.x + fx * r * 0.15 + sx * r * 1.0 * side;
        const by = s.y + fy * r * 0.15 + sy * r * 1.0 * side;
        ctx.beginPath();
        ctx.ellipse(bx, by, r * 0.5, r * 0.26, Math.atan2(sy * side, sx * side), 0, TAU);
        ctx.fill();
      }
    }

    if (decor.ears) this._drawEars(ctx, s, decor, fx, fy, sx, sy);

    if (decor.fins) {
      ctx.fillStyle = decor.fins;
      for (let side = -1; side <= 1; side += 2) {
        const bx = s.x - fx * r * 1.1 + sx * r * 0.7 * side;
        const by = s.y - fy * r * 1.1 + sy * r * 0.7 * side;
        ctx.beginPath();
        ctx.ellipse(
          bx,
          by,
          r * 0.95,
          r * 0.4,
          Math.atan2(fy, fx) + 0.7 * side,
          0,
          TAU
        );
        ctx.fill();
      }
    }
  }

  _drawEars(ctx, s, decor, fx, fy, sx, sy) {
    const r = s.radius;
    const shape = decor.ears;

    for (let side = -1; side <= 1; side += 2) {
      if (shape === 'pointy') {
        // Triángulos: gato.
        const bx = s.x - fx * r * 0.1 + sx * r * 0.72 * side;
        const by = s.y - fy * r * 0.1 + sy * r * 0.72 * side;
        const tipX = bx + sx * r * 0.55 * side - fx * r * 0.55;
        const tipY = by + sy * r * 0.55 * side - fy * r * 0.55;

        ctx.fillStyle = decor.earColor;
        ctx.beginPath();
        ctx.moveTo(bx - sx * r * 0.42 * side, by - sy * r * 0.42 * side);
        ctx.lineTo(bx + sx * r * 0.42 * side, by + sy * r * 0.42 * side);
        ctx.lineTo(tipX, tipY);
        ctx.closePath();
        ctx.fill();

        ctx.fillStyle = decor.earInner;
        ctx.beginPath();
        ctx.moveTo(bx - sx * r * 0.2 * side, by - sy * r * 0.2 * side);
        ctx.lineTo(bx + sx * r * 0.2 * side, by + sy * r * 0.2 * side);
        ctx.lineTo(tipX * 0.86 + bx * 0.14, tipY * 0.86 + by * 0.14);
        ctx.closePath();
        ctx.fill();
        continue;
      }

      // Redondas (vaca, león, capibara) o caídas (perro).
      const droop = shape === 'floppy' ? 0.85 : 0;
      const cx = s.x - fx * (r * (0.1 + droop * 0.5)) + sx * r * 0.92 * side;
      const cy = s.y - fy * (r * (0.1 + droop * 0.5)) + sy * r * 0.92 * side;
      const rx = shape === 'floppy' ? r * 0.42 : r * 0.5;
      const ry = shape === 'floppy' ? r * 0.72 : r * 0.44;
      const rot = Math.atan2(sy * side, sx * side);

      ctx.fillStyle = decor.earColor;
      ctx.beginPath();
      ctx.ellipse(cx, cy, rx, ry, rot, 0, TAU);
      ctx.fill();

      if (decor.earInner) {
        ctx.fillStyle = decor.earInner;
        ctx.beginPath();
        ctx.ellipse(cx, cy, rx * 0.5, ry * 0.5, rot, 0, TAU);
        ctx.fill();
      }
    }
  }

  /** Hocico, ojos y bigotes: lo que va encima de la cabeza. */
  _drawHeadFront(ctx, s, decor) {
    const r = s.radius;
    const fx = Math.cos(s.angle);
    const fy = Math.sin(s.angle);
    const sx = -fy;
    const sy = fx;

    if (decor.snout) {
      ctx.fillStyle = decor.snout;
      ctx.beginPath();
      ctx.ellipse(
        s.x + fx * r * 0.72,
        s.y + fy * r * 0.72,
        r * 0.46,
        r * 0.36,
        Math.atan2(fy, fx),
        0,
        TAU
      );
      ctx.fill();
    }

    this._drawEyes(ctx, s);

    if (decor.whiskers) {
      ctx.strokeStyle = 'rgba(255,255,255,0.85)';
      ctx.lineWidth = r * 0.09;
      ctx.lineCap = 'round';
      ctx.beginPath();
      for (let side = -1; side <= 1; side += 2) {
        for (let k = -1; k <= 1; k++) {
          const bx = s.x + fx * r * 0.6 + sx * r * 0.28 * side;
          const by = s.y + fy * r * 0.6 + sy * r * 0.28 * side;
          const spread = 0.42 + k * 0.3;
          ctx.moveTo(bx, by);
          ctx.lineTo(
            bx + sx * r * 1.25 * side + fx * r * spread,
            by + sy * r * 1.25 * side + fy * r * spread
          );
        }
      }
      ctx.stroke();
    }
  }

  /** Aleta de cola, al final del cuerpo. Solo el pez. */
  _drawTailFin(ctx, s, decor) {
    const n = s.segmentCount;
    const tail = s.segments[n - 1];
    const prev = s.segments[n - 2];
    const a = Math.atan2(tail.y - prev.y, tail.x - prev.x);
    const r = s.radius;

    ctx.fillStyle = decor.tailFin;
    ctx.beginPath();
    ctx.ellipse(
      tail.x + Math.cos(a) * r * 0.8,
      tail.y + Math.sin(a) * r * 0.8,
      r * 1.15,
      r * 0.85,
      a,
      0,
      TAU
    );
    ctx.fill();
  }

  _drawEyes(ctx, s) {
    const r = s.radius;
    const fx = Math.cos(s.angle);
    const fy = Math.sin(s.angle);
    const sx = -fy;
    const sy = fx;

    const forward = r * 0.36;
    const sideways = r * 0.46;
    const eyeR = r * 0.33;
    const pupilR = eyeR * 0.54;
    const pupilOffset = eyeR * 0.36;

    for (let sign = -1; sign <= 1; sign += 2) {
      const cx = s.x + fx * forward + sx * sideways * sign;
      const cy = s.y + fy * forward + sy * sideways * sign;

      ctx.beginPath();
      ctx.arc(cx, cy, eyeR, 0, TAU);
      ctx.fillStyle = '#ffffff';
      ctx.fill();

      ctx.beginPath();
      ctx.arc(cx + fx * pupilOffset, cy + fy * pupilOffset, pupilR, 0, TAU);
      ctx.fillStyle = '#0a0f24';
      ctx.fill();
    }
  }

  _drawNames(ctx, world, camera, view) {
    // Por debajo de cierto zoom el texto es ilegible y solo ensucia la pantalla.
    if (camera.scale < 0.5) return;

    const fontPx = 13 / camera.scale;
    ctx.font = `600 ${fontPx}px system-ui, -apple-system, sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'bottom';

    for (const s of world.snakes) {
      if (!s.alive || s.isPlayer) continue;
      if (s.x < view.minX || s.x > view.maxX || s.y < view.minY || s.y > view.maxY) continue;

      const y = s.y - s.radius - 8 / camera.scale;
      // Halo alrededor del texto: sin él, un nombre sobre un cuerpo del mismo
      // tono desaparece justo cuando más importa saber de quién es.
      ctx.lineWidth = 3.5 / camera.scale;
      ctx.strokeStyle = THEME.nameHalo;
      ctx.lineJoin = 'round';
      ctx.strokeText(s.name, s.x, y);
      ctx.fillStyle = THEME.nameColor;
      ctx.fillText(s.name, s.x, y);
    }
  }

  _drawMinimap(ctx, world) {
    const size = Math.max(76, Math.min(126, this.width * 0.17));
    const margin = 14;
    const r = size / 2;
    const cx = this.width - margin - r;
    const cy = this.height - margin - r;

    ctx.save();
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, TAU);
    ctx.fillStyle = THEME.minimapFill;
    ctx.fill();
    ctx.strokeStyle = THEME.minimapEdge;
    ctx.lineWidth = 1.5;
    ctx.stroke();
    ctx.clip();

    const k = r / WORLD_RADIUS;
    for (const s of world.snakes) {
      if (!s.alive) continue;
      ctx.beginPath();
      ctx.arc(cx + s.x * k, cy + s.y * k, s.isPlayer ? 4 : 2.2, 0, TAU);
      ctx.fillStyle = s.headColor;
      ctx.fill();
      if (s.isPlayer) {
        // Anillo alrededor del jugador: en un mapa lleno de puntos de colores,
        // el propio tiene que encontrarse sin buscarlo.
        ctx.lineWidth = 1.8;
        ctx.strokeStyle = '#11203a';
        ctx.stroke();
      }
    }

    ctx.restore();
  }
}

/**
 * Miniatura de un skin para el selector del menú.
 *
 * Fabrica una serpiente falsa y la pasa por las MISMAS rutinas de dibujo que usa
 * el juego. Dibujar los animales por segunda vez, aparte, sería garantizar que
 * algún día la vista previa y la realidad dejen de coincidir.
 */
const previewRenderer = new Renderer();

export function drawSkinPreview(canvas, skin) {
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  const w = canvas.clientWidth || 104;
  const h = canvas.clientHeight || 68;
  canvas.width = Math.round(w * dpr);
  canvas.height = Math.round(h * dpr);

  const ctx = canvas.getContext('2d');
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, w, h);

  const colors = buildBodyColors(skin);
  const r = h * 0.15;
  const count = 16;
  const segments = [];

  // Una S suave de izquierda a derecha, con la cabeza en el extremo derecho.
  for (let i = 0; i < count; i++) {
    const t = i / (count - 1);
    segments.push({
      x: w * 0.86 - t * w * 0.66,
      y: h * 0.52 + Math.sin(t * 3.1) * h * 0.16,
    });
  }

  const head = segments[0];
  const next = segments[1];
  const fake = {
    x: head.x,
    y: head.y,
    angle: Math.atan2(head.y - next.y, head.x - next.x),
    radius: r,
    skin,
    segments,
    segmentCount: count,
    headColor: headColorOf(skin, colors),
    colorForSegment: (i, total) => colorForSegment(skin, colors, i, total),
  };

  const decor = skin.head || {};
  const half = r * SPRITE_SCALE;
  const size = half * 2;

  if (decor.tailFin) previewRenderer._drawTailFin(ctx, fake, decor);

  for (let i = count - 1; i >= 1; i--) {
    const seg = segments[i];
    const sprite = getSegmentSprite(fake.colorForSegment(i, count));
    ctx.drawImage(sprite.canvas, seg.x - half, seg.y - half, size, size);
  }

  previewRenderer._drawHeadBehind(ctx, fake, decor);
  const headSprite = getSegmentSprite(fake.colorForSegment(0, count));
  ctx.drawImage(headSprite.canvas, fake.x - half, fake.y - half, size, size);
  previewRenderer._drawHeadFront(ctx, fake, decor);
}
