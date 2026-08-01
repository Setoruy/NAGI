import { normalizeAngle } from './utils.js';

/**
 * Capa de entrada.
 *
 * Traduce mouse, teclado y tacto a exactamente dos cosas: un ángulo deseado y si
 * está acelerando. El juego no sabe de qué dispositivo vinieron.
 *
 * Esa frontera es la que permite añadir un joystick virtual más adelante
 * agregando un archivo, sin tocar nada del juego.
 *
 * Esquema táctil: "Follow" — la serpiente gira hacia donde tengas el dedo.
 * Cero curva de aprendizaje: se entiende sin tutorial.
 */
export class Input {
  constructor(target) {
    this.target = target;
    this.pointers = new Map();
    this.steerId = null;
    this.pointerX = 0;
    this.pointerY = 0;
    this.hasPointer = false;

    this.mouseDown = false;
    this.spaceDown = false;
    this.buttonBoost = false;

    this.keys = new Set();
    this.lastAngle = 0;
    this.usedTouch = false;

    this._bind();
  }

  _bind() {
    const t = this.target;
    const opts = { passive: false };

    this._onPointerDown = (e) => {
      if (e.pointerType === 'touch') {
        this.usedTouch = true;
        this.pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
        if (this.steerId === null) {
          this.steerId = e.pointerId;
          this.pointerX = e.clientX;
          this.pointerY = e.clientY;
          this.hasPointer = true;
        }
      } else {
        if (e.button === 0) this.mouseDown = true;
        this.pointerX = e.clientX;
        this.pointerY = e.clientY;
        this.hasPointer = true;
      }
      e.preventDefault();
    };

    this._onPointerMove = (e) => {
      if (e.pointerType === 'touch') {
        const p = this.pointers.get(e.pointerId);
        if (p) {
          p.x = e.clientX;
          p.y = e.clientY;
        }
        if (e.pointerId === this.steerId) {
          this.pointerX = e.clientX;
          this.pointerY = e.clientY;
          this.hasPointer = true;
        }
      } else {
        this.pointerX = e.clientX;
        this.pointerY = e.clientY;
        this.hasPointer = true;
        // Volver al mouse cancela la dirección del teclado.
        this.keys.clear();
      }
    };

    this._onPointerUp = (e) => {
      if (e.pointerType === 'touch') {
        this.pointers.delete(e.pointerId);
        if (e.pointerId === this.steerId) {
          // Si quedaba otro dedo apoyado, ese toma el mando; si no, se mantiene
          // el último rumbo en vez de congelar el control.
          const next = this.pointers.keys().next();
          this.steerId = next.done ? null : next.value;
          if (!next.done) {
            const p = this.pointers.get(this.steerId);
            this.pointerX = p.x;
            this.pointerY = p.y;
          }
        }
      } else if (e.button === 0) {
        this.mouseDown = false;
      }
    };

    this._onKeyDown = (e) => {
      // Si el jugador está escribiendo su nombre, las teclas son letras y no
      // controles. Sin esto, WASD y la barra espaciadora nunca llegan al campo.
      if (isTyping(e.target)) return;

      if (e.code === 'Space') {
        this.spaceDown = true;
        e.preventDefault();
        return;
      }
      if (DIRECTION_KEYS[e.code] !== undefined) {
        this.keys.add(e.code);
        e.preventDefault();
      }
    };

    this._onKeyUp = (e) => {
      if (isTyping(e.target)) return;
      if (e.code === 'Space') this.spaceDown = false;
      this.keys.delete(e.code);
    };

    this._onContextMenu = (e) => e.preventDefault();

    t.addEventListener('pointerdown', this._onPointerDown, opts);
    window.addEventListener('pointermove', this._onPointerMove, opts);
    window.addEventListener('pointerup', this._onPointerUp);
    window.addEventListener('pointercancel', this._onPointerUp);
    window.addEventListener('keydown', this._onKeyDown);
    window.addEventListener('keyup', this._onKeyUp);
    t.addEventListener('contextmenu', this._onContextMenu);
  }

  destroy() {
    const t = this.target;
    t.removeEventListener('pointerdown', this._onPointerDown);
    window.removeEventListener('pointermove', this._onPointerMove);
    window.removeEventListener('pointerup', this._onPointerUp);
    window.removeEventListener('pointercancel', this._onPointerUp);
    window.removeEventListener('keydown', this._onKeyDown);
    window.removeEventListener('keyup', this._onKeyUp);
    t.removeEventListener('contextmenu', this._onContextMenu);
  }

  /** Se llama al empezar una partida para no arrastrar teclas o dedos pegados. */
  reset(angle) {
    this.lastAngle = angle;
    this.keys.clear();
    this.pointers.clear();
    this.steerId = null;
    this.mouseDown = false;
    this.spaceDown = false;
    this.buttonBoost = false;
    this.hasPointer = false;
  }

  setButtonBoost(down) {
    this.buttonBoost = down;
  }

  get boosting() {
    // Segundo dedo apoyado = acelerar. Es más cómodo que estirar el pulgar hasta
    // un botón fijo, pero el botón también existe para que la mecánica se descubra.
    const twoFingers = this.pointers.size >= 2;
    return this.mouseDown || this.spaceDown || this.buttonBoost || twoFingers;
  }

  /**
   * @param headScreenX,headScreenY  dónde está la cabeza en pantalla
   * @returns el ángulo hacia el que debe girar la serpiente
   */
  sampleAngle(headScreenX, headScreenY) {
    const keyAngle = this._keyboardAngle();
    if (keyAngle !== null) {
      this.lastAngle = keyAngle;
      return keyAngle;
    }

    if (this.hasPointer) {
      const dx = this.pointerX - headScreenX;
      const dy = this.pointerY - headScreenY;
      // Zona muerta: con el puntero encima de la cabeza el ángulo salta de un
      // lado a otro y la serpiente tiembla.
      if (dx * dx + dy * dy > 20 * 20) {
        this.lastAngle = Math.atan2(dy, dx);
      }
    }

    return this.lastAngle;
  }

  _keyboardAngle() {
    if (this.keys.size === 0) return null;
    let x = 0;
    let y = 0;
    for (const code of this.keys) {
      const d = DIRECTION_KEYS[code];
      if (d) {
        x += d[0];
        y += d[1];
      }
    }
    if (x === 0 && y === 0) return null;
    return normalizeAngle(Math.atan2(y, x));
  }
}

function isTyping(target) {
  if (!target) return false;
  const tag = target.tagName;
  return tag === 'INPUT' || tag === 'TEXTAREA' || target.isContentEditable === true;
}

const DIRECTION_KEYS = {
  ArrowUp: [0, -1],
  ArrowDown: [0, 1],
  ArrowLeft: [-1, 0],
  ArrowRight: [1, 0],
  KeyW: [0, -1],
  KeyS: [0, 1],
  KeyA: [-1, 0],
  KeyD: [1, 0],
};
