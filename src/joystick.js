import { stickVector } from './controls.js';

/**
 * Widget del joystick.
 *
 * Vive en el DOM, encima del canvas, y su único trabajo es traducir el dedo a un
 * vector. El ángulo lo saca `input.js`; aquí no se sabe nada del juego.
 */
export class Joystick {
  constructor(root, knob, input) {
    this.root = root;
    this.knob = knob;
    this.input = input;
    this.pointerId = null;
    this.cx = 0;
    this.cy = 0;
    this.radius = 1;
    this._bind();
  }

  _bind() {
    const opts = { passive: false };

    this._onDown = (e) => {
      if (this.pointerId !== null) return;
      e.preventDefault();
      this.pointerId = e.pointerId;
      // Sin capturar el puntero, arrastrar fuera del aro deja de mandarle
      // `pointermove` a este elemento (el dedo pasa a estar sobre otra cosa) y
      // el stick deja de seguirlo hasta soltar. El release no depende de esto:
      // `pointerup`/`pointercancel` están colgados de `window`, no del aro, así
      // que un fallo aquí no puede dejar el gesto atascado, solo deja de seguir
      // el arrastre una vez que sale del aro.
      try {
        this.root.setPointerCapture(e.pointerId);
      } catch (_) {
        /* se arrastra sin captura */
      }
      this.root.classList.add('is-active');
      this._measure();
      this._move(e);
    };

    this._onMove = (e) => {
      if (e.pointerId !== this.pointerId) return;
      e.preventDefault();
      this._move(e);
    };

    this._onUp = (e) => {
      if (e.pointerId !== this.pointerId) return;
      this._release();
    };

    // El gesto normal arrastra el dedo fuera del aro antes de soltar. Sin
    // captura de puntero (ver el try/catch de arriba) ese `pointerup` no
    // llegaría nunca a `this.root`: el dedo ya está sobre otro elemento. Colgar
    // el release de `window` en cambio hace que suelte pase lo que pase con la
    // captura; el guardia de `pointerId` de arriba ya filtra los punteros que
    // no son este.
    // Rotar el celular con el stick apretado mueve el aro cientos de píxeles,
    // y la geometría solo se mide al empezar el arrastre: el siguiente
    // `pointermove` leería el dedo como si estuviera en el extremo del aro.
    // Soltar es más honesto que seguir con medidas viejas.
    this._onLayoutChange = () => {
      if (this.pointerId !== null) this._release();
    };

    this.root.addEventListener('pointerdown', this._onDown, opts);
    this.root.addEventListener('pointermove', this._onMove, opts);
    window.addEventListener('pointerup', this._onUp);
    window.addEventListener('pointercancel', this._onUp);
    window.addEventListener('resize', this._onLayoutChange);
    window.addEventListener('orientationchange', this._onLayoutChange);
  }

  /** Nadie la llama todavía —el widget vive tanto como la partida—, pero está
   *  para cuando algo necesite desmontarlo sin dejar listeners de `window`
   *  colgados para siempre. */
  destroy() {
    this.root.removeEventListener('pointerdown', this._onDown);
    this.root.removeEventListener('pointermove', this._onMove);
    window.removeEventListener('pointerup', this._onUp);
    window.removeEventListener('pointercancel', this._onUp);
    window.removeEventListener('resize', this._onLayoutChange);
    window.removeEventListener('orientationchange', this._onLayoutChange);
  }

  /**
   * El aro cambia de sitio y de tamaño al rotar el celular, así que se mide al
   * empezar cada arrastre en vez de una sola vez al construirlo.
   */
  _measure() {
    const rect = this.root.getBoundingClientRect();
    this.cx = rect.left + rect.width / 2;
    this.cy = rect.top + rect.height / 2;
    // Recorrido máximo: hasta que el borde del stick toque el del aro.
    this.radius = Math.max(1, (rect.width - this.knob.offsetWidth) / 2);
  }

  _move(e) {
    const v = stickVector(e.clientX - this.cx, e.clientY - this.cy, this.radius);
    this.knob.style.transform = `translate(calc(-50% + ${v.x}px), calc(-50% + ${v.y}px))`;
    this.input.setJoystickVector(v.x, v.y, this.radius);
  }

  _release() {
    this.pointerId = null;
    this.root.classList.remove('is-active');
    this.knob.style.transform = 'translate(-50%, -50%)';
    this.input.clearJoystick();
  }

  setVisible(on) {
    this.root.hidden = !on;
    // Esconderlo con el dedo encima dejaría el stick desviado y la serpiente
    // girando sola en la próxima partida.
    if (!on) this._release();
  }
}
