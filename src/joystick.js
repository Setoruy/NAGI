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
      // Sin capturar el puntero, arrastrar fuera del aro pierde el dedo y el
      // stick se queda clavado donde estaba. Si la captura falla se sigue: es
      // una comodidad, no un requisito, y sin la guarda un fallo aquí dejaría
      // el gesto entero con la geometría sin medir.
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

    this.root.addEventListener('pointerdown', this._onDown, opts);
    this.root.addEventListener('pointermove', this._onMove, opts);
    this.root.addEventListener('pointerup', this._onUp);
    this.root.addEventListener('pointercancel', this._onUp);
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
