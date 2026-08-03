# Esquemas de control táctil — Plan de implementación

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Que el jugador de celular elija entre tres formas de dirigir la serpiente — Seguir (actual), Joystick y Flecha — y que la elección quede guardada.

**Architecture:** Un módulo nuevo (`controls.js`) concentra la matemática pura de los esquemas; `input.js` gana un modo que cambia solo cómo calcula el ángulo, sin tocar su plomería de eventos; el joystick es un widget DOM aparte (`joystick.js`) encima del canvas; la flecha es un dibujo más en `render.js`. Nada de esto toca `world.js`, `snake.js` ni la simulación.

**Tech Stack:** Vanilla JS (módulos ES), Canvas 2D, sin dependencias ni paso de compilación. Las pruebas viven en `tests.html`, que es a la vez ejecutor y reporte.

## Global Constraints

- **Sin dependencias nuevas.** El cliente no tiene `node_modules` ni build. Todo es JS de navegador.
- **Sin tocar la simulación.** `world.js`, `snake.js`, `food.js`, `grid.js`, `bots.js`, `protocol.js`, `net.js`, `remote-world.js` y `server/` no se modifican. El servidor corre estos mismos archivos.
- **Español en todo lo visible y en los comentarios.** El código del proyecto está comentado en español; los identificadores en inglés.
- **Comentarios que expliquen el porqué, no el qué.** Es el estilo del resto del repo.
- **Los números ajustables van a `config.js`.** Ningún valor "que se siente" queda enterrado en la lógica.
- **Esquema por defecto: `'seguir'`** (`SCHEME.FOLLOW`). El comportamiento actual no cambia para quien no toque nada.
- **Los tres esquemas son táctiles.** El escritorio (mouse/teclado) no cambia y no ve la pantalla de configuración.
- **Cada archivo nuevo en `src/` se agrega a la lista `ASSETS` de `sw.js`.**

## Estructura de archivos

| Archivo | Responsabilidad |
|---|---|
| `src/controls.js` (nuevo) | Registro de esquemas + matemática pura (recorte a pantalla, vector del stick, vector→ángulo). Sin DOM. |
| `src/joystick.js` (nuevo) | El widget del joystick: traduce el dedo a un vector y lo entrega a `Input`. Único dueño de su DOM. |
| `src/config.js` | Bloque `CONTROLS` con los números ajustables + dos colores de la flecha en `THEME`. |
| `src/storage.js` | Persistir el esquema elegido. |
| `src/input.js` | Modo de esquema; el cálculo del ángulo se bifurca. |
| `src/render.js` | Dibuja la flecha delante de tu cabeza. |
| `src/main.js` | Cableado: crea el joystick, construye la pantalla de controles, decide qué widget se ve. |
| `index.html` / `styles.css` | Widget del joystick, botón de engranaje, pantalla de controles. |
| `tests.html` | Pruebas de `controls.js` e `Input`. |
| `sw.js` | Precarga de los dos archivos nuevos + versión de caché. |
| `README.md` | Documentar los esquemas y los archivos nuevos. |

**Cómo verificar en el navegador (vale para todas las tareas):**

```bash
npm start
```

Las pruebas están en <http://localhost:8080/tests.html>. El resumen del final dice `Todas pasaron: N/N` en verde, o `FALLARON x de N` en rojo. `window.__testResults` tiene `{ passed, failed }`.

---

### Task 1: Matemática de los esquemas y persistencia

**Files:**
- Create: `src/controls.js`
- Modify: `src/config.js` (agregar el bloque `CONTROLS` al final, después de `CAMERA`)
- Modify: `src/storage.js`
- Test: `tests.html`

**Interfaces:**
- Produces:
  - `SCHEME = { FOLLOW: 'seguir', JOYSTICK: 'joystick', ARROW: 'flecha' }`
  - `SCHEMES: Array<{ id: string, name: string, hint: string }>`
  - `isScheme(id: string): boolean`
  - `clampToScreen(x: number, y: number, width: number, height: number, margin?: number): { x: number, y: number }`
  - `stickVector(dx: number, dy: number, radius: number): { x: number, y: number, dist: number }`
  - `vectorAngle(x: number, y: number, deadzone: number): number | null`
  - `CONTROLS: { arrowSensitivity, arrowSeedDistance, arrowScreenMargin, joystickDeadzone }`
  - `getControlScheme(): string` / `setControlScheme(id: string): void`

- [ ] **Step 1: Escribir las pruebas que fallan**

En `tests.html`, agregar al bloque de imports (después de la línea `import { FOOD, SNAKE } from './src/config.js';`):

```js
import { SCHEME, SCHEMES, isScheme, clampToScreen, stickVector, vectorAngle } from './src/controls.js';
```

Y antes del bloque `// ---------- resumen` del final, agregar:

```js
// ---------------------------------------------------------------- controles
group('controles · matemática');

check('vectorAngle ignora la zona muerta', vectorAngle(0.05, 0, 0.2) === null);
check('vectorAngle apunta a la derecha', near(vectorAngle(1, 0, 0.2), 0));
check('vectorAngle apunta hacia abajo', near(vectorAngle(0, 1, 0.2), Math.PI / 2));

check('stickVector no supera el radio', (() => {
  const v = stickVector(300, 400, 50);
  return near(Math.hypot(v.x, v.y), 50, 1e-9) && near(v.dist, 50, 1e-9);
})());
check('stickVector deja pasar lo que ya cabe', (() => {
  const v = stickVector(3, 4, 50);
  return near(v.x, 3) && near(v.y, 4) && near(v.dist, 5);
})());
check('stickVector conserva la dirección al recortar', (() => {
  const v = stickVector(300, 400, 50);
  return near(Math.atan2(v.y, v.x), Math.atan2(400, 300), 1e-9);
})());
check('stickVector aguanta el vector cero', (() => {
  const v = stickVector(0, 0, 50);
  return v.x === 0 && v.y === 0 && v.dist === 0;
})());

check('clampToScreen deja quieto lo que está dentro', (() => {
  const p = clampToScreen(100, 100, 800, 600, 20);
  return p.x === 100 && p.y === 100;
})());
check('clampToScreen mete de vuelta lo que se salió', (() => {
  const p = clampToScreen(-500, 5000, 800, 600, 20);
  return p.x === 20 && p.y === 580;
})());

check('isScheme acepta los tres y rechaza basura',
  isScheme(SCHEME.FOLLOW) && isScheme(SCHEME.JOYSTICK) && isScheme(SCHEME.ARROW)
  && !isScheme('cualquiera') && !isScheme(''));
check('SCHEMES trae los tres con nombre y pista',
  SCHEMES.length === 3 && SCHEMES.every((s) => s.id && s.name && s.hint));
```

- [ ] **Step 2: Correr las pruebas y ver que fallan**

Abrir <http://localhost:8080/tests.html>.
Esperado: la página no carga nada y la consola muestra un error de módulo — `Failed to resolve module specifier` o `404` para `./src/controls.js`. El resumen se queda en `corriendo…`.

- [ ] **Step 3: Agregar el bloque `CONTROLS` a `config.js`**

Al final de `src/config.js`, después del bloque `CAMERA` (línea 101) y antes del comentario de `THEME`:

```js
// Esquemas de control táctil. Estos números se sienten, no se calculan: si girar
// cuesta demasiado o se pasa de vueltas, es aquí donde se toca.
export const CONTROLS = {
  // Cuántos píxeles se mueve el puntero de Flecha por píxel de dedo. Por encima
  // de 1 se gira sin arrastrar media pantalla.
  arrowSensitivity: 1.5,
  // Dónde nace el puntero de Flecha: delante de la cabeza, para que la serpiente
  // salga recta en vez de pegar un volantazo en el primer cuadro.
  arrowSeedDistance: 170,
  // El puntero no se sale de la pantalla: si se pierde de vista hay que
  // arrastrar a ciegas para traerlo de vuelta.
  arrowScreenMargin: 24,
  // Fracción del radio del aro por debajo de la cual el joystick no gira. Sin
  // ella, apoyar el pulgar sin moverlo hace temblar la serpiente.
  joystickDeadzone: 0.18,
};
```

- [ ] **Step 4: Crear `src/controls.js`**

```js
import { CONTROLS } from './config.js';

/**
 * Esquemas de control táctil.
 *
 * Aquí vive solo la matemática: convertir lo que hace el dedo en un ángulo.
 * Quién escucha los eventos es cosa de `input.js`, y quién dibuja el widget es
 * cosa de `joystick.js`. Separado así, esto se prueba sin DOM.
 */

export const SCHEME = {
  FOLLOW: 'seguir',
  JOYSTICK: 'joystick',
  ARROW: 'flecha',
};

export const SCHEMES = [
  {
    id: SCHEME.FOLLOW,
    name: 'Seguir',
    hint: 'Tu serpiente va hacia donde tocas.',
  },
  {
    id: SCHEME.JOYSTICK,
    name: 'Joystick',
    hint: 'Mueves el stick del círculo y ella sigue.',
  },
  {
    id: SCHEME.ARROW,
    name: 'Flecha',
    hint: 'Arrastras como un mouse y la flecha marca el rumbo.',
  },
];

export function isScheme(id) {
  return SCHEMES.some((s) => s.id === id);
}

/** Deja un punto dentro de la pantalla. */
export function clampToScreen(x, y, width, height, margin = CONTROLS.arrowScreenMargin) {
  const maxX = Math.max(margin, width - margin);
  const maxY = Math.max(margin, height - margin);
  return {
    x: Math.min(Math.max(x, margin), maxX),
    y: Math.min(Math.max(y, margin), maxY),
  };
}

/** Desplazamiento del stick respecto al centro, limitado al radio del aro. */
export function stickVector(dx, dy, radius) {
  const dist = Math.hypot(dx, dy);
  if (dist <= radius || dist === 0) return { x: dx, y: dy, dist };
  const k = radius / dist;
  return { x: dx * k, y: dy * k, dist: radius };
}

/** Ángulo de un vector, o null si cae dentro de la zona muerta. Devolver null en
 *  vez de un ángulo cualquiera es lo que evita que la serpiente tiemble cuando el
 *  dedo está casi encima del centro. */
export function vectorAngle(x, y, deadzone) {
  if (x * x + y * y <= deadzone * deadzone) return null;
  return Math.atan2(y, x);
}
```

- [ ] **Step 5: Correr las pruebas y ver que pasan**

Recargar <http://localhost:8080/tests.html>.
Esperado: el resumen dice `Todas pasaron: N/N` en verde, con el grupo `controles · matemática` mostrando 11 líneas con ✓.

- [ ] **Step 6: Persistir el esquema en `storage.js`**

En `src/storage.js`, agregar el import al principio del archivo (antes de `const KEY`):

```js
import { SCHEME, isScheme } from './controls.js';
```

Cambiar la línea del estado por defecto (línea 7) para incluir el campo nuevo:

```js
let memory = { best: 0, name: '', bestKills: 0, skin: '', muted: false, scheme: '' };
```

Y agregar al final del archivo, después de `setMuted`:

```js
/** Un esquema desconocido —guardado por una versión vieja, o editado a mano— se
 *  trata como si no hubiera nada guardado. */
export function getControlScheme() {
  const id = read().scheme || '';
  return isScheme(id) ? id : SCHEME.FOLLOW;
}

export function setControlScheme(id) {
  read();
  memory.scheme = isScheme(id) ? id : SCHEME.FOLLOW;
  write();
}
```

- [ ] **Step 7: Verificar que el juego sigue arrancando**

Abrir <http://localhost:8080/> y confirmar que el menú aparece normal (el import nuevo en `storage.js` no rompe la carga). Abrir la consola del navegador: no debe haber errores.

- [ ] **Step 8: Commit**

```bash
git add src/controls.js src/config.js src/storage.js tests.html && git commit -m "Esquemas de control: matemática pura y persistencia"
```

---

### Task 2: `Input` aprende los tres esquemas

**Files:**
- Modify: `src/input.js`
- Test: `tests.html`

**Interfaces:**
- Consumes: `SCHEME`, `clampToScreen`, `vectorAngle` de `src/controls.js`; `CONTROLS` de `src/config.js` (Task 1).
- Produces:
  - `input.setScheme(id: string): void`
  - `input.setJoystickVector(x: number, y: number, radius: number): void`
  - `input.clearJoystick(): void`
  - `input.nudgeAim(dx: number, dy: number): void`
  - `input.scheme: string` (lectura)
  - `input.sampleAngle(headScreenX, headScreenY): number` — misma firma de siempre
  - `input.boosting: boolean` — mismo getter, regla distinta en Joystick

- [ ] **Step 1: Escribir las pruebas que fallan**

En `tests.html`, agregar un import más junto a los otros (la línea de `controls.js` que agregó la Task 1 ya trae `SCHEME`, que estas pruebas también usan):

```js
import { Input } from './src/input.js';
```

Y después del grupo `controles · matemática`, agregar:

```js
group('controles · entrada');

// `Input` solo necesita que su blanco sepa suscribir eventos. Con esto se prueba
// la lógica del ángulo sin fabricar eventos de puntero.
const fakeTarget = { addEventListener() {}, removeEventListener() {} };

check('joystick: el vector manda el ángulo', (() => {
  const i = new Input(fakeTarget);
  i.setScheme(SCHEME.JOYSTICK);
  i.setJoystickVector(0, 40, 40);
  return near(i.sampleAngle(500, 300), Math.PI / 2, 1e-9);
})());

check('joystick: dentro de la zona muerta no gira', (() => {
  const i = new Input(fakeTarget);
  i.setScheme(SCHEME.JOYSTICK);
  i.reset(0);
  i.setJoystickVector(2, 2, 40);
  return near(i.sampleAngle(500, 300), 0);
})());

check('joystick: soltar el stick mantiene el último rumbo', (() => {
  const i = new Input(fakeTarget);
  i.setScheme(SCHEME.JOYSTICK);
  i.setJoystickVector(0, 40, 40);
  const antes = i.sampleAngle(500, 300);
  i.clearJoystick();
  return near(i.sampleAngle(500, 300), antes, 1e-9);
})());

check('flecha: el puntero nace delante de la cabeza', (() => {
  const i = new Input(fakeTarget);
  i.setScheme(SCHEME.ARROW);
  i.reset(0);
  return near(i.sampleAngle(500, 300), 0, 1e-9);
})());

check('flecha: arrastrar el dedo gira el rumbo', (() => {
  const i = new Input(fakeTarget);
  i.setScheme(SCHEME.ARROW);
  i.reset(0);
  const antes = i.sampleAngle(500, 300);   // siembra el puntero a la derecha
  i.nudgeAim(0, 60);                       // el dedo baja
  const despues = i.sampleAngle(500, 300);
  return near(antes, 0, 1e-9) && despues > 0.2;
})());

check('flecha: sin sembrar, el arrastre no mueve nada', (() => {
  const i = new Input(fakeTarget);
  i.setScheme(SCHEME.ARROW);
  i.reset(1.0);
  i.nudgeAim(500, 500);   // se ignora: todavía no hay puntero
  return near(i.sampleAngle(500, 300), 1.0, 1e-9);
})());

check('joystick: un solo dedo en el canvas ya acelera', (() => {
  const i = new Input(fakeTarget);
  i.setScheme(SCHEME.JOYSTICK);
  i.pointers.set(1, { x: 0, y: 0 });
  return i.boosting === true;
})());

check('seguir: un solo dedo NO acelera', (() => {
  const i = new Input(fakeTarget);
  i.pointers.set(1, { x: 0, y: 0 });
  return i.boosting === false;
})());

check('seguir: dos dedos aceleran', (() => {
  const i = new Input(fakeTarget);
  i.pointers.set(1, { x: 0, y: 0 });
  i.pointers.set(2, { x: 0, y: 0 });
  return i.boosting === true;
})());

check('el teclado gana sobre cualquier esquema', (() => {
  const i = new Input(fakeTarget);
  i.setScheme(SCHEME.JOYSTICK);
  i.setJoystickVector(0, 40, 40);
  i.keys.add('KeyD');
  return near(i.sampleAngle(500, 300), 0, 1e-9);
})());
```

- [ ] **Step 2: Correr las pruebas y ver que fallan**

Recargar <http://localhost:8080/tests.html>.
Esperado: el grupo `controles · entrada` muestra ✗ en rojo con errores tipo `i.setScheme is not a function`. El resumen dice `FALLARON x de N`.

- [ ] **Step 3: Implementar los esquemas en `input.js`**

Reemplazar el import del principio de `src/input.js` por:

```js
import { normalizeAngle } from './utils.js';
import { CONTROLS } from './config.js';
import { SCHEME, clampToScreen, vectorAngle } from './controls.js';
```

Actualizar el comentario del encabezado de la clase (reemplaza los párrafos que hoy hablan solo de "Follow"):

```js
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
```

Agregar al final del constructor, después de `this.usedTouch = false;`:

```js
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
    this._dragX = 0;
    this._dragY = 0;
```

Agregar los métodos nuevos, justo antes de `setButtonBoost`:

```js
  setScheme(scheme) {
    if (this.scheme === scheme) return;
    this.scheme = scheme;
    this._aimSeeded = false;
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
```

Reemplazar `sampleAngle` entero por:

```js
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
      const a = vectorAngle(this._aimX - headScreenX, this._aimY - headScreenY, DEADZONE);
      if (a !== null) this.lastAngle = a;
      return this.lastAngle;
    }

    if (this.hasPointer) {
      const a = vectorAngle(this.pointerX - headScreenX, this.pointerY - headScreenY, DEADZONE);
      if (a !== null) this.lastAngle = a;
    }

    return this.lastAngle;
  }
```

Reemplazar el getter `boosting` entero por:

```js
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
```

Agregar la constante de zona muerta al final del archivo, junto a `DIRECTION_KEYS`:

```js
// Con el puntero encima de la cabeza el ángulo salta de un lado a otro y la
// serpiente tiembla. Píxeles de pantalla.
const DEADZONE = 20;
```

Agregar al final de `reset(angle)`, después de `this.hasPointer = false;`:

```js
    this._aimSeeded = false;
    this.clearJoystick();
```

- [ ] **Step 4: Alimentar los deltas desde los eventos de puntero**

En `_onPointerDown`, dentro de la rama de tacto, agregar dos líneas al bloque `if (this.steerId === null)`:

```js
        if (this.steerId === null) {
          this.steerId = e.pointerId;
          this.pointerX = e.clientX;
          this.pointerY = e.clientY;
          this.hasPointer = true;
          this._dragX = e.clientX;
          this._dragY = e.clientY;
        }
```

En la rama de mouse del mismo handler:

```js
      } else {
        if (e.button === 0) this.mouseDown = true;
        this.pointerX = e.clientX;
        this.pointerY = e.clientY;
        this.hasPointer = true;
        this._dragX = e.clientX;
        this._dragY = e.clientY;
      }
```

En `_onPointerMove`, la rama de tacto del dedo que dirige:

```js
        if (e.pointerId === this.steerId) {
          this.nudgeAim(e.clientX - this._dragX, e.clientY - this._dragY);
          this._dragX = e.clientX;
          this._dragY = e.clientY;
          this.pointerX = e.clientX;
          this.pointerY = e.clientY;
          this.hasPointer = true;
        }
```

Y la rama de mouse:

```js
      } else {
        this.nudgeAim(e.clientX - this._dragX, e.clientY - this._dragY);
        this._dragX = e.clientX;
        this._dragY = e.clientY;
        this.pointerX = e.clientX;
        this.pointerY = e.clientY;
        this.hasPointer = true;
        // Volver al mouse cancela la dirección del teclado.
        this.keys.clear();
      }
```

En `_onPointerUp`, al traspasar el mando a otro dedo, mover también el origen del arrastre — si no, el primer movimiento del dedo nuevo se lee como un salto enorme:

```js
          if (!next.done) {
            const p = this.pointers.get(this.steerId);
            this.pointerX = p.x;
            this.pointerY = p.y;
            this._dragX = p.x;
            this._dragY = p.y;
          }
```

- [ ] **Step 5: Correr las pruebas y ver que pasan**

Recargar <http://localhost:8080/tests.html>.
Esperado: `Todas pasaron: N/N` en verde, con las 10 líneas de `controles · entrada` en ✓.

- [ ] **Step 6: Probar los esquemas a mano desde la consola**

Abrir <http://localhost:8080/>, empezar una partida ("Jugar solo"), y en la consola:

```js
__nagi.input.setScheme('flecha')
```

Mover el mouse y confirmar que la serpiente gira por movimiento relativo (no salta hacia el cursor). Después:

```js
__nagi.input.setScheme('seguir')
```

y confirmar que vuelve a perseguir el cursor. La flecha visible y el widget todavía no existen — llegan en las tareas 3 y 4.

- [ ] **Step 7: Commit**

```bash
git add src/input.js tests.html && git commit -m "Input: modo de esquema (Seguir, Joystick, Flecha)"
```

---

### Task 3: Widget del joystick

**Files:**
- Create: `src/joystick.js`
- Modify: `index.html` (después del `<button id="boost-btn">`, línea 49-51)
- Modify: `styles.css` (después del bloque `#boost-btn svg`, línea 187)
- Modify: `src/main.js`

**Interfaces:**
- Consumes: `stickVector` de `src/controls.js` (Task 1); `input.setJoystickVector(x, y, radius)` y `input.clearJoystick()` de Task 2.
- Produces: `class Joystick { constructor(root: HTMLElement, knob: HTMLElement, input: Input); setVisible(on: boolean): void }`

- [ ] **Step 1: Crear `src/joystick.js`**

```js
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
      // stick se queda clavado donde estaba.
      this.root.setPointerCapture(e.pointerId);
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
```

- [ ] **Step 2: Agregar el widget a `index.html`**

Justo después del `</button>` de `#boost-btn` (línea 51):

```html
  <div id="joystick" hidden aria-hidden="true">
    <div id="joystick-knob"></div>
  </div>
```

- [ ] **Step 3: Agregar los estilos a `styles.css`**

Después de la línea `#boost-btn svg { width: 27px; height: 27px; fill: currentColor; }`:

```css
/* ============ Joystick (táctil) ============ */

#joystick {
  position: absolute;
  left: calc(16px + env(safe-area-inset-left, 0px));
  /* Por encima del botón de sonido, que vive abajo del todo a la izquierda. */
  bottom: calc(64px + var(--safe-bottom));
  width: 128px;
  height: 128px;
  border-radius: 50%;
  border: 1.5px solid rgba(60, 95, 150, 0.28);
  background: rgba(255, 255, 255, 0.42);
  touch-action: none;
  transition: background 0.12s;
}

#joystick[hidden] { display: none; }
#joystick.is-active { background: rgba(255, 255, 255, 0.66); }

#joystick-knob {
  position: absolute;
  left: 50%;
  top: 50%;
  width: 52px;
  height: 52px;
  border-radius: 50%;
  background: rgba(255, 255, 255, 0.94);
  border: 1.5px solid rgba(14, 148, 136, 0.5);
  box-shadow: 0 3px 12px rgba(30, 60, 110, 0.2);
  transform: translate(-50%, -50%);
  /* El dedo tiene que llegar al aro, no quedarse en el stick. */
  pointer-events: none;
}
```

- [ ] **Step 4: Cablear el joystick en `main.js`**

Agregar el import después de `import { Input } from './input.js';`:

```js
import { Joystick } from './joystick.js';
```

Agregar las dos referencias al objeto `el`, después de `boost: document.getElementById('boost-btn'),`:

```js
  joystick: document.getElementById('joystick'),
  joystickKnob: document.getElementById('joystick-knob'),
```

Declarar la variable junto a las demás de módulo, después de `let onlineSpawned = false;`:

```js
let joystick = null;
```

En `boot()`, crearlo antes de `wireUi();`:

```js
  joystick = new Joystick(el.joystick, el.joystickKnob, input);
```

Agregarlo a `window.__nagi` (después de `input,`):

```js
    joystick,
```

- [ ] **Step 5: Concentrar en una función qué widget se ve**

Agregar esta función a `main.js`, justo antes de `function isTouchDevice()`:

```js
/**
 * Qué controles se ven ahora mismo. Depende de tres cosas a la vez —el
 * dispositivo, el estado del juego y el esquema elegido— y tenerlas en un solo
 * sitio evita que se desincronicen al agregar la cuarta.
 */
function syncControlWidgets() {
  const touch = isTouchDevice();
  const playing = state === PLAYING;
  el.boost.hidden = !(touch && playing);
  joystick.setVisible(touch && playing && controlScheme === SCHEME.JOYSTICK);
}
```

Esa función usa `controlScheme` y `SCHEME`, que llegan en la Task 5. Para que esta tarea funcione sola, declararlos ya:

- Import, junto a los demás: `import { SCHEME } from './controls.js';`
- Variable de módulo, después de `let joystick = null;`: `let controlScheme = SCHEME.FOLLOW;`

Ahora reemplazar los cuatro sitios que hoy tocan `el.boost.hidden` a mano:

- En `enterPlaying()`, cambiar `el.boost.hidden = !isTouchDevice();` por `syncControlWidgets();`
- En `goToMenu()`, cambiar `el.boost.hidden = true;` por `syncControlWidgets();`
- En `endGame()` (línea con `el.boost.hidden = true;` seguida de `input.setButtonBoost(false);`), cambiar `el.boost.hidden = true;` por `syncControlWidgets();`
- En `syncTouchClass()`, cambiar `if (touch && state === PLAYING) el.boost.hidden = false;` por `syncControlWidgets();`

Las cuatro llamadas quedan después de que su función asigne `state` — `syncControlWidgets()` lo lee. En las tres primeras ya es así por dónde está la línea que se reemplaza; verificarlo antes de mover nada.

- [ ] **Step 6: Verificar el widget a mano**

Abrir <http://localhost:8080/> en el navegador, activar la emulación táctil (DevTools → toggle device toolbar → un iPhone), y en la consola:

```js
__nagi.input.setScheme('joystick')
```

Empezar una partida ("Jugar solo"). El aro no aparece todavía porque `controlScheme` sigue en `'seguir'` — es lo esperado; la pantalla que lo cambia llega en la Task 5. Para probarlo ahora, en la consola durante la partida:

```js
__nagi.joystick.setVisible(true); __nagi.input.setScheme('joystick')
```

Confirmar:
1. El aro aparece abajo a la izquierda, por encima del botón de sonido, sin taparlo.
2. Arrastrar dentro del aro mueve el stick y la serpiente gira hacia esa dirección.
3. El stick no se sale del aro por más lejos que se arrastre el dedo.
4. Soltar devuelve el stick al centro y la serpiente sigue recta con el último rumbo.
5. Tocar el canvas con **un** dedo acelera (la serpiente suelta masa).

- [ ] **Step 7: Commit**

```bash
git add src/joystick.js src/main.js index.html styles.css && git commit -m "Joystick: widget táctil y visibilidad de controles"
```

---

### Task 4: La flecha en pantalla

**Files:**
- Modify: `src/config.js` (bloque `THEME`)
- Modify: `src/render.js`
- Modify: `src/main.js`

**Interfaces:**
- Consumes: `SCHEME` y `controlScheme` de `main.js` (Task 3).
- Produces: `renderer.draw(world, camera, aim?)` — `aim` es `null` o `{ x, y, radius, angle }` en coordenadas del mundo.

- [ ] **Step 1: Agregar los dos colores a `THEME`**

En `src/config.js`, dentro del objeto `THEME`, después de la línea `nameHalo: ...`:

```js
  aimFill: 'rgba(255, 255, 255, 0.94)',
  aimEdge: 'rgba(26, 40, 68, 0.55)',
```

- [ ] **Step 2: Dibujar la flecha en `render.js`**

Cambiar la firma de `draw` (línea 53) por:

```js
  draw(world, camera, aim = null) {
```

Y dentro, entre `this._drawSnakes(...)` y `this._drawNames(...)`:

```js
    this._drawSnakes(ctx, world, view);
    if (aim !== null) this._drawAim(ctx, aim, camera);
    this._drawNames(ctx, world, camera, view);
```

Agregar el método nuevo justo después de `_drawSnakes` (antes de `_drawNames`):

```js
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
```

- [ ] **Step 3: Pasarle la flecha desde `main.js`**

Cambiar la línea `renderer.draw(world, camera);` (dentro de `frame`) por:

```js
  renderer.draw(world, camera, aimMarker(player));
```

Y agregar la función justo después de `function aimPlayer(player) { ... }`:

```js
/** La flecha solo tiene sentido en su esquema, con tu serpiente viva y jugando. */
function aimMarker(player) {
  if (controlScheme !== SCHEME.ARROW) return null;
  if (state !== PLAYING || !player || !player.alive) return null;
  return { x: player.x, y: player.y, radius: player.radius, angle: player.targetAngle };
}
```

- [ ] **Step 4: Verificar que las pruebas siguen pasando**

Recargar <http://localhost:8080/tests.html>.
Esperado: `Todas pasaron: N/N`. `tests.html` construye un `Renderer` (línea ~427); el parámetro nuevo tiene valor por defecto, así que nada se rompe.

- [ ] **Step 5: Verificar la flecha a mano**

Abrir <http://localhost:8080/>, empezar una partida, y en la consola:

```js
__nagi.input.setScheme('flecha')
```

La flecha todavía no se ve porque `controlScheme` sigue en `'seguir'` — el `main.js` decide por esa variable, no por la de `Input`. Para verla ahora, la Task 5 conecta las dos. Verificación provisional: en la consola, comprobar que el dibujo funciona forzando el marcador:

```js
__nagi.renderer.draw(__nagi.world, __nagi.camera, { x: __nagi.world.player.x, y: __nagi.world.player.y, radius: __nagi.world.player.radius, angle: 0 })
```

Esperado: aparece una flecha blanca con borde oscuro a la derecha de tu cabeza durante un cuadro (el siguiente `requestAnimationFrame` la borra).

- [ ] **Step 6: Commit**

```bash
git add src/config.js src/render.js src/main.js && git commit -m "Flecha: marcador de rumbo delante de la cabeza"
```

---

### Task 5: Pantalla de controles

**Files:**
- Modify: `index.html` (botón de engranaje junto a `#sound-btn`; pantalla nueva después de `#screen-pause`)
- Modify: `styles.css` (después del bloque `#sound-btn`)
- Modify: `src/main.js`
- Modify: `sw.js`
- Modify: `README.md`

**Interfaces:**
- Consumes: `SCHEMES`, `SCHEME` de `controls.js` (Task 1); `getControlScheme`, `setControlScheme` de `storage.js` (Task 1); `input.setScheme` de Task 2; `syncControlWidgets()` y `controlScheme` de Task 3.
- Produces: nada que consuman otras tareas — es la última.

- [ ] **Step 1: Agregar el botón de engranaje a `index.html`**

Justo antes del `<button id="sound-btn" ...>`:

```html
  <button id="controls-btn" aria-label="Configurar controles">
    <svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor">
      <circle cx="12" cy="12" r="3.4" stroke-width="2"/>
      <path d="M19.4 13.5a7.6 7.6 0 0 0 0-3l2-1.6-2-3.4-2.4 1a7.6 7.6 0 0 0-2.6-1.5L14 2h-4l-.4 2.6a7.6 7.6 0 0 0-2.6 1.5l-2.4-1-2 3.4 2 1.6a7.6 7.6 0 0 0 0 3l-2 1.6 2 3.4 2.4-1a7.6 7.6 0 0 0 2.6 1.5L10 22h4l.4-2.6a7.6 7.6 0 0 0 2.6-1.5l2.4 1 2-3.4z" stroke-width="1.7" stroke-linejoin="round"/>
    </svg>
  </button>
```

- [ ] **Step 2: Agregar la pantalla de controles a `index.html`**

Después del bloque `<!-- ====== Pausa ====== -->` y antes de `<!-- ====== Navegador incompatible ====== -->`:

```html
  <!-- ====== Controles (solo táctil) ====== -->
  <div id="screen-controls" class="screen" hidden>
    <div class="panel">
      <h2>Controles</h2>
      <p class="tagline">Cómo diriges tu serpiente</p>
      <div id="scheme-list" class="scheme-list" role="radiogroup" aria-label="Esquema de control"></div>
      <button id="controls-back-btn" class="primary">Listo</button>
    </div>
  </div>
```

- [ ] **Step 3: Agregar los estilos a `styles.css`**

Después del bloque de `#sound-btn` (y sus reglas `:active` / `svg` / `.is-muted`), agregar:

```css
/* ============ Controles ============ */

#controls-btn {
  position: absolute;
  /* Mismo motivo que el botón de sonido: las pantallas son capas a pantalla
     completa que vienen después en el DOM y si no, se comen el clic. */
  z-index: 10;
  left: calc(60px + env(safe-area-inset-left, 0px));
  bottom: calc(12px + var(--safe-bottom));
  width: 40px;
  height: 40px;
  border-radius: 50%;
  border: 1px solid var(--edge);
  background: rgba(255, 255, 255, 0.86);
  color: var(--muted);
  /* Los tres esquemas son un concepto táctil: en escritorio no hay nada que
     elegir, el mouse ya se comporta como Seguir. */
  display: none;
  place-items: center;
  cursor: pointer;
  transition: transform 0.08s, color 0.12s;
}

.is-touch #controls-btn { display: grid; }
#controls-btn[hidden] { display: none; }
#controls-btn:active { transform: scale(0.92); color: var(--accent-deep); }
#controls-btn svg { width: 21px; height: 21px; }

.scheme-list {
  display: grid;
  gap: 8px;
  margin: 4px 0 14px;
}

.scheme-option {
  display: block;
  width: 100%;
  text-align: left;
  padding: 10px 12px;
  background: #f4f7fb;
  border: 1.5px solid transparent;
  border-radius: 10px;
  cursor: pointer;
  font-family: inherit;
  transition: border-color 0.12s, background 0.12s;
}

.scheme-option:active { transform: scale(0.98); }
.scheme-option.is-selected { border-color: var(--accent); background: #e6f6f4; }

.scheme-option strong {
  display: block;
  font-size: 14px;
  color: var(--ink);
}

.scheme-option span {
  font-size: 11.5px;
  color: var(--muted);
}

.scheme-option.is-selected strong { color: var(--accent-deep); }
```

La regla `#controls-btn[hidden]` tiene que ir **después** de `.is-touch #controls-btn`: tienen la misma especificidad y gana la última.

- [ ] **Step 4: Cablear la pantalla en `main.js`**

Ampliar el import de `controls.js` (que en la Task 3 quedó como `import { SCHEME } from './controls.js';`):

```js
import { SCHEME, SCHEMES } from './controls.js';
```

Agregar al import de `storage.js` las dos funciones nuevas:

```js
import {
  getSave,
  setName,
  submitScore,
  getSkinId,
  setSkinId,
  isMuted,
  setMuted,
  getControlScheme,
  setControlScheme,
} from './storage.js';
```

Agregar las referencias al objeto `el`, después de `sound: document.getElementById('sound-btn'),`:

```js
  controlsBtn: document.getElementById('controls-btn'),
  controls: document.getElementById('screen-controls'),
  controlsBack: document.getElementById('controls-back-btn'),
  schemeList: document.getElementById('scheme-list'),
```

En `boot()`, después de `buildSkinGrid();`, leer lo guardado y aplicarlo:

```js
  controlScheme = getControlScheme();
  input.setScheme(controlScheme);
  buildSchemeList();
```

Agregar las tres funciones nuevas justo después de `buildSkinGrid()` y su `selectSkin`:

```js
/** Arma la lista de esquemas a partir del registro, para que agregar uno sea
 *  agregar un objeto en `controls.js` y nada más. */
function buildSchemeList() {
  el.schemeList.innerHTML = '';

  for (const s of SCHEMES) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'scheme-option';
    btn.dataset.scheme = s.id;
    btn.setAttribute('role', 'radio');

    const name = document.createElement('strong');
    name.textContent = s.name;
    const hint = document.createElement('span');
    hint.textContent = s.hint;

    btn.append(name, hint);
    btn.addEventListener('click', () => selectScheme(s.id));
    el.schemeList.appendChild(btn);
  }

  markScheme();
}

function markScheme() {
  for (const btn of el.schemeList.children) {
    const on = btn.dataset.scheme === controlScheme;
    btn.classList.toggle('is-selected', on);
    btn.setAttribute('aria-checked', String(on));
  }
}

function selectScheme(id) {
  controlScheme = id;
  setControlScheme(id);
  input.setScheme(id);
  markScheme();
  syncControlWidgets();
}
```

En `wireUi()`, después de `el.sound.addEventListener('click', toggleSound);`:

```js
  el.controlsBtn.addEventListener('click', () => {
    el.controls.hidden = false;
  });
  el.controlsBack.addEventListener('click', () => {
    el.controls.hidden = true;
  });
```

- [ ] **Step 5: Esconder el engranaje durante la partida**

Un modal abierto a media partida en línea es una muerte segura: el mundo sigue corriendo en el servidor. En `syncControlWidgets()`, agregar la línea:

```js
function syncControlWidgets() {
  const touch = isTouchDevice();
  const playing = state === PLAYING;
  el.boost.hidden = !(touch && playing);
  el.controlsBtn.hidden = !(touch && !playing);
  joystick.setVisible(touch && playing && controlScheme === SCHEME.JOYSTICK);
}
```

- [ ] **Step 6: Agregar los archivos nuevos al service worker**

En `sw.js`, subir la versión de caché (línea 5) para que el despliegue nuevo no sirva los archivos viejos:

```js
const CACHE = 'nagi-v4';
```

Y agregar las dos rutas a `ASSETS`, después de `'./src/input.js',`:

```js
  './src/controls.js',
  './src/joystick.js',
```

- [ ] **Step 7: Verificar el flujo completo a mano**

Abrir <http://localhost:8080/> con la emulación táctil activa (DevTools → device toolbar → iPhone) y **recargar con caché deshabilitado** (DevTools → Network → Disable cache), para que el service worker viejo no sirva la versión anterior.

Confirmar, uno por uno:

1. En el menú aparece el engranaje a la derecha del botón de sonido.
2. Tocarlo abre la pantalla "Controles" con los tres esquemas; "Seguir" sale marcado.
3. Elegir "Joystick" → "Listo" → "Jugar solo": el aro aparece abajo a la izquierda y dirige la serpiente. Un dedo en el canvas acelera.
4. Volver al menú (morir → "Menú"), elegir "Flecha" → jugar: aparece la flecha delante de la cabeza y arrastrar el dedo por cualquier parte la mueve, sin saltar al punto donde tocaste. El aro **no** aparece.
5. Volver al menú, elegir "Seguir" → jugar: ni aro ni flecha; la serpiente va hacia donde tocas, como siempre.
6. Durante cualquier partida, el engranaje **no** se ve.
7. Recargar la página entera: la pantalla de controles recuerda el último esquema elegido.
8. En escritorio (device toolbar apagado, recargar): el engranaje no se ve y el mouse dirige como siempre.

- [ ] **Step 8: Actualizar el README**

En la sección `## Controles`, después de la tabla, reemplazar el párrafo que empieza "En el menú se elige criatura" por:

```markdown
En celular hay tres formas de dirigir, elegibles desde el engranaje del menú:

- **Seguir** (por defecto) — la serpiente va hacia donde tocas.
- **Joystick** — un aro fijo abajo a la izquierda; arrastras el stick dentro.
- **Flecha** — como un mouse: arrastrar mueve un puntero y la flecha delante de
  la cabeza marca el rumbo. No importa dónde apoyes el dedo, sino cuánto lo mueves.

Con Joystick basta **un** dedo en la pantalla para acelerar, porque el que dirige
está sobre el aro. En los otros dos hacen falta dos.

En el menú se elige criatura: seis serpientes de colores y siete animales (vaca,
pez, león, perro, gato, gusano y capibara). La elección queda guardada. Los bots
toman una al azar.
```

En la sección `## Estructura`, agregar dos líneas al listado de `src/`, después de la de `input.js`:

```
  controls.js Esquemas de control táctil: registro y matemática pura
  joystick.js El aro del esquema Joystick. Traduce el dedo a un vector.
```

- [ ] **Step 9: Correr las pruebas por última vez**

Recargar <http://localhost:8080/tests.html>.
Esperado: `Todas pasaron: N/N` en verde.

- [ ] **Step 10: Commit**

```bash
git add index.html styles.css src/main.js sw.js README.md && git commit -m "Pantalla de controles: elegir y guardar el esquema"
```
