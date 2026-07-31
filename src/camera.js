import { CAMERA } from './config.js';
import { clamp, lerp } from './utils.js';

export class Camera {
  constructor() {
    this.x = 0;
    this.y = 0;
    this.scale = 1;
    this.shake = 0;
    this.offsetX = 0;
    this.offsetY = 0;
  }

  snapTo(target) {
    this.x = target.x;
    this.y = target.y;
  }

  kick(amount) {
    this.shake = Math.min(1, this.shake + amount);
  }

  /**
   * Sigue a la serpiente y aleja la vista conforme crece: si la cámara no se
   * alejara, una serpiente grande no vería llegar nada y morir se sentiría injusto.
   *
   * El suavizado usa 1-exp(-k·dt) en vez de un lerp con factor fijo para que la
   * cámara se mueva igual a 30 que a 144 fps.
   */
  follow(target, dt, viewHeight, isMobile) {
    const viewWorld = CAMERA.viewBase + target.radius * CAMERA.viewPerRadius;
    let desiredScale = viewHeight / viewWorld;
    if (isMobile) desiredScale *= CAMERA.mobileZoomOut;
    desiredScale = clamp(desiredScale, CAMERA.minScale, CAMERA.maxScale);

    const posK = 1 - Math.exp(-CAMERA.followSmoothing * dt);
    this.x = lerp(this.x, target.x, posK);
    this.y = lerp(this.y, target.y, posK);

    const scaleK = 1 - Math.exp(-2.5 * dt);
    this.scale = lerp(this.scale, desiredScale, scaleK);

    if (this.shake > 0.001) {
      const amp = this.shake * 14;
      this.offsetX = (Math.random() - 0.5) * amp;
      this.offsetY = (Math.random() - 0.5) * amp;
      this.shake *= Math.exp(-7 * dt);
    } else {
      this.shake = 0;
      this.offsetX = 0;
      this.offsetY = 0;
    }
  }

  /** Pasa un punto de pantalla a coordenadas del mundo. */
  screenToWorld(sx, sy, canvasWidth, canvasHeight) {
    return {
      x: (sx - canvasWidth / 2) / this.scale + this.x,
      y: (sy - canvasHeight / 2) / this.scale + this.y,
    };
  }

  /** Pasa un punto del mundo a coordenadas de pantalla. */
  worldToScreen(wx, wy, canvasWidth, canvasHeight) {
    return {
      x: (wx - this.x) * this.scale + canvasWidth / 2,
      y: (wy - this.y) * this.scale + canvasHeight / 2,
    };
  }
}
