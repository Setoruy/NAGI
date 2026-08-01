import { THEME, WORLD_RADIUS } from './config.js';
import { getSegmentSprite, getPelletSprite, SPRITE_SCALE, PELLET_SPRITE_SCALE } from './sprites.js';
import { TAU } from './utils.js';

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

  draw(world, camera) {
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
      if (!it.active) continue;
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

      // De la cola hacia la cabeza, para que la cabeza quede encima del cuerpo.
      for (let i = n - 1; i >= 0; i--) {
        const seg = s.segments[i];
        if (seg.x < minX || seg.x > maxX || seg.y < minY || seg.y > maxY) continue;
        const sprite = getSegmentSprite(s.colorForSegment(i, n));
        ctx.drawImage(sprite.canvas, seg.x - half, seg.y - half, size, size);
      }

      if (s.x < minX || s.x > maxX || s.y < minY || s.y > maxY) continue;

      if (s.boosting) {
        // Acelerar se ve: la cabeza se enciende. Sin señal visual, el jugador no
        // conecta que está gastando masa.
        const bh = half * 1.5;
        ctx.save();
        ctx.globalAlpha = 0.5;
        const sprite = getSegmentSprite(s.headColor);
        ctx.drawImage(sprite.canvas, s.x - bh, s.y - bh, bh * 2, bh * 2);
        ctx.restore();
      }

      this._drawEyes(ctx, s);
    }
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
