import { normalizeAngle } from './utils.js';
import { CONTROLS } from './config.js';
import { SCHEME, clampToScreen, vectorAngle } from './controls.js';

/**
 * Capa de entrada.
 *
 * Traduce mouse, teclado y tacto a exactamente dos cosas: un ángulo deseado y si
 * está acelerando. El juego no sabe de qué dispositivo vinieron.
 *
 * Hay tres esquemas táctiles, y lo único que cambia entre ellos es de dónde sale
 * el ángulo. La plomería de eventos es la misma para los tres:
 *
 *   Seguir    → posición absoluta del dedo. Cero curva de aprendizaje.
 *   Joystick  → lo alimenta el widget, no el canvas.
 *   Flecha    → un puntero virtual que se mueve con el dedo, como un mouse.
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

    this.scheme = SCHEME.FOLLOW;

    // Flecha: un puntero virtual, como el cursor de un mouse. `_aimSeeded` en
    // false quiere decir "todavía no sé dónde ponerlo": se coloca delante de la
    // cabeza en el primer sampleAngle, que es el único momento en que se sabe
    // dónde está la cabeza en pantalla.
    this._aimX = 0;
    this._aimY = 0;
    this._aimSeeded = false;

    // Joystick: lo alimenta el widget.
    this._stickX = 0;
    this._stickY = 0;
    this._stickActive = false;

    // Última posición del dedo que dirige, para sacar deltas en modo Flecha.
    // `_dragSeeded` en false quiere decir "todavía no hay un origen real": si el
    // primer pointermove que llega (por ejemplo el mouse entrando en hover, sin
    // que haya pasado un pointerdown) se leyera como delta contra (0,0), la
    // posición absoluta del cursor se restaría de la nada y el puntero de Flecha
    // saltaría a cualquier lado. Ese primer evento se usa para sembrar, no para
    // mover.
    //
    // `_dragPointerType` recuerda de QUÉ dispositivo es ese origen. En un equipo
    // híbrido (laptop con pantalla táctil, tablet con trackpad) el dedo puede
    // sembrar el origen y luego el mouse moverse sin botón (así dirige siempre
    // el mouse acá, porque el botón está reservado para acelerar): sin esta
    // marca, ese primer movimiento del mouse se leería como delta contra la
    // última posición del dedo y el puntero de Flecha pegaría el mismo salto
    // que este archivo ya corrigió una vez para el caso de un solo dispositivo.
    // Un pointermove de un tipo distinto al que sembró se trata como una nueva
    // siembra, no como delta.
    this._dragX = 0;
    this._dragY = 0;
    this._dragSeeded = false;
    this._dragPointerType = null;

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
          this._dragX = e.clientX;
          this._dragY = e.clientY;
          this._dragSeeded = true;
          this._dragPointerType = e.pointerType;
        }
      } else {
        if (e.button === 0) this.mouseDown = true;
        this.pointerX = e.clientX;
        this.pointerY = e.clientY;
        this.hasPointer = true;
        this._dragX = e.clientX;
        this._dragY = e.clientY;
        this._dragSeeded = true;
        this._dragPointerType = e.pointerType;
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
          // Mismo guardia que la rama de mouse: un mouse puede meterse a mitad
          // de gesto (equipo híbrido) y re-sembrar el origen desde SU posición
          // sin que el dedo se entere. Si el dedo calculara su próximo delta
          // contra esa posición ajena, pegaría el mismo salto que este archivo
          // ya corrigió para el caso mouse-tras-dedo, solo que al revés.
          this._seedOrNudge(e);
          this.pointerX = e.clientX;
          this.pointerY = e.clientY;
          this.hasPointer = true;
        }
      } else {
        // El mouse no pasa por pointerdown antes de moverse: acá el botón está
        // reservado para acelerar, así que el hover normal es la forma en que
        // siempre se dirige. Si no hay un origen sembrado todavía (por ejemplo
        // si el esquema Flecha ya estaba activo al empezar la ronda, antes de
        // cualquier pointerdown), este evento siembra el origen en vez de
        // convertirse en delta contra un (0,0) que nunca fue una posición real.
        //
        // Lo mismo si el origen sembrado es de OTRO tipo de puntero: en un
        // equipo híbrido, el dedo puede haber sembrado el origen y dejarlo ahí;
        // leer el primer movimiento del mouse como delta contra la última
        // posición del dedo sería el mismo salto, solo que entre dispositivos
        // en vez de entre eventos del mismo dispositivo.
        this._seedOrNudge(e);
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
            this._dragX = p.x;
            this._dragY = p.y;
            this._dragSeeded = true;
            this._dragPointerType = e.pointerType;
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
    this._aimSeeded = false;
    this._dragSeeded = false;
    this._dragPointerType = null;
    this.clearJoystick();
  }

  setScheme(scheme) {
    if (this.scheme === scheme) return;
    this.scheme = scheme;
    this._aimSeeded = false;
    // Igual que `_aimSeeded`: si el jugador ya tenía Flecha elegida desde antes
    // y solo la reactiva, el `_dragX/_dragY` de la vez anterior ya no describe
    // dónde está el dedo o el mouse ahora.
    this._dragSeeded = false;
    this._dragPointerType = null;
    this.clearJoystick();
  }

  /** Lo llama el widget con el desplazamiento del stick, en píxeles. */
  setJoystickVector(x, y, radius) {
    this._stickX = x;
    this._stickY = y;
    this._stickActive =
      radius > 0 && vectorAngle(x, y, radius * CONTROLS.joystickDeadzone) !== null;
  }

  clearJoystick() {
    this._stickX = 0;
    this._stickY = 0;
    this._stickActive = false;
  }

  /**
   * Mueve el puntero virtual de Flecha. Está separado de los eventos a propósito:
   * así se puede probar sin fabricar un `pointermove`.
   */
  nudgeAim(dx, dy) {
    if (!this._aimSeeded) return;
    const k = CONTROLS.arrowSensitivity;
    const p = clampToScreen(
      this._aimX + dx * k,
      this._aimY + dy * k,
      window.innerWidth,
      window.innerHeight
    );
    this._aimX = p.x;
    this._aimY = p.y;
  }

  /**
   * Siembra el origen de arrastre (`_dragX/_dragY`) o, si ya había uno del
   * mismo tipo de puntero, lo usa para mandar el delta a `nudgeAim` y avanza
   * el origen a la posición actual.
   *
   * Sin origen sembrado, o con uno de OTRO tipo de puntero (equipo híbrido:
   * mouse y dedo turnándose sin que el que entra haya pasado por
   * `pointerdown`), el primer evento sería delta contra una posición que
   * nunca fue real y el puntero de Flecha pegaría un salto. Este método es el
   * mismo para la rama táctil y la de mouse a propósito: las dos llamantes
   * tienen su propio comentario explicando POR QUÉ hace falta el guardia en
   * su caso; esto es el CÓMO, una sola vez.
   */
  _seedOrNudge(e) {
    if (!this._dragSeeded || this._dragPointerType !== e.pointerType) {
      this._dragX = e.clientX;
      this._dragY = e.clientY;
      this._dragSeeded = true;
      this._dragPointerType = e.pointerType;
    } else {
      this.nudgeAim(e.clientX - this._dragX, e.clientY - this._dragY);
      this._dragX = e.clientX;
      this._dragY = e.clientY;
    }
  }

  setButtonBoost(down) {
    this.buttonBoost = down;
  }

  get boosting() {
    // Segundo dedo apoyado = acelerar. Es más cómodo que estirar el pulgar hasta
    // un botón fijo, pero el botón también existe para que la mecánica se descubra.
    //
    // Con joystick basta UNO: el dedo que dirige está sobre el widget, que es un
    // elemento aparte, así que nunca llegarían a contarse dos aquí.
    const need = this.scheme === SCHEME.JOYSTICK ? 1 : 2;
    return (
      this.mouseDown || this.spaceDown || this.buttonBoost || this.pointers.size >= need
    );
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

    if (this.scheme === SCHEME.JOYSTICK) {
      // Soltar el stick no endereza la serpiente: se mantiene el último rumbo,
      // igual que al levantar el dedo en los otros esquemas.
      if (this._stickActive) this.lastAngle = Math.atan2(this._stickY, this._stickX);
      return this.lastAngle;
    }

    if (this.scheme === SCHEME.ARROW) {
      if (!this._aimSeeded) {
        this._aimX = headScreenX + Math.cos(this.lastAngle) * CONTROLS.arrowSeedDistance;
        this._aimY = headScreenY + Math.sin(this.lastAngle) * CONTROLS.arrowSeedDistance;
        this._aimSeeded = true;
      }
      const a = vectorAngle(
        this._aimX - headScreenX,
        this._aimY - headScreenY,
        CONTROLS.pointerDeadzone
      );
      if (a !== null) this.lastAngle = a;
      return this.lastAngle;
    }

    if (this.hasPointer) {
      const a = vectorAngle(
        this.pointerX - headScreenX,
        this.pointerY - headScreenY,
        CONTROLS.pointerDeadzone
      );
      if (a !== null) this.lastAngle = a;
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
