# Nagi — Esquemas de control táctil

Fecha: 2026-08-02

## Qué se agrega

Tres formas de dirigir la serpiente en celular, elegibles por el jugador desde una
pantalla de configuración:

| Esquema | Cómo se dirige |
|---|---|
| **Seguir** (por defecto) | Tocas cualquier parte de la pantalla y la serpiente gira hacia ese punto. Es lo que ya existe. |
| **Joystick** | Círculo fijo abajo a la izquierda. Lo tocas y arrastras el stick dentro; su desplazamiento respecto al centro marca el ángulo. |
| **Flecha** | Como un mouse: arrastrar el dedo mueve un puntero virtual, y la serpiente apunta hacia él. Lo que manda es el *movimiento* del dedo, no dónde lo apoyaste. Una flecha delante de la cabeza muestra el rumbo. |

Acelerar no cambia: botón del rayo o dedo extra, en los tres esquemas.

## Por qué

El control actual (Seguir) se entiende sin tutorial, y por eso es el que se eligió
para la v1. Pero no le gusta a todo el mundo: obliga a tapar con el dedo la parte
de la pantalla hacia la que vas. Los dos esquemas nuevos resuelven eso de formas
distintas — el joystick concentra el control en una esquina, la flecha desacopla
la posición del dedo del rumbo — y cuál se prefiere es cuestión de gusto, no de
cuál es mejor. De ahí que se elija y se guarde, en vez de reemplazar el actual.

Es la puerta que el diseño original ya dejaba abierta: la capa de entrada traduce
todo a *(ángulo deseado, acelerando)*, así que sumar esquemas no toca el juego.

## Arquitectura

Todo cuelga de fronteras que ya existen. `world.js`, `snake.js` y la simulación no
se enteran de nada.

| Pieza | Qué cambia |
|---|---|
| `storage.js` | Guarda el esquema elegido. Mismo patrón que `skin` y `muted`. |
| `input.js` | Gana un modo. Cambia *cómo* calcula el ángulo, no la plomería de eventos. |
| Widget de joystick | Elemento nuevo sobre el canvas, cableado en `main.js` como ya lo está `boost-btn`. |
| `render.js` | Dibuja la flecha delante de tu cabeza cuando el esquema es Flecha. |
| `screen-controls` | Pantalla nueva, mismo patrón `hidden` que las demás. |

### Componentes

**`storage.js`** — `getControlScheme()` / `setControlScheme()`, por defecto `'seguir'`.

**`input.js`** — `setScheme(scheme)` bifurca el cálculo del ángulo:

- `seguir` — ángulo absoluto hacia el dedo. Sin cambios.
- `flecha` — cada `pointermove` mueve un puntero virtual por su delta; el ángulo es el que
  va de la cabeza a ese puntero. El puntero se queda donde estaba al levantar el dedo y
  sigue desde ahí al volver a tocar, como el cursor de un mouse. Se limita a los bordes de
  la pantalla para que no se pierda fuera de vista.
- `joystick` — el ángulo llega del widget vía `setJoystickVector(dx, dy)`, no del canvas.

La parte pura (delta de dedo → posición del puntero → ángulo, vector del stick → ángulo)
va en funciones aparte, para poder probarla sin DOM.

**Widget de joystick** — círculo fijo abajo a la izquierda; el botón de acelerar ya vive
abajo a la derecha, así que no chocan. El stick se limita al radio del círculo.

**`render.js`** — la flecha se dibuja solo para tu propia serpiente y solo en modo Flecha.
Para los demás jugadores, nada.

**`screen-controls`** — los tres esquemas, desde un botón de engranaje. Visible en el
menú y en la pantalla de fin de partida (cuando no se está jugando), no solo en el
menú — igual que el botón de acelerar se limita a mientras se juega, este se limita
a mientras no se juega. Solo en dispositivos táctiles.

## Flujo de datos

Los tres esquemas desembocan en el mismo `input.sampleAngle(...)`, así que la predicción
local y el envío al servidor no distinguen cuál está activo.

El esquema se guarda y se aplica al elegirlo (`selectScheme()` llama a
`input.setScheme(...)` en el acto, no solo al empezar la próxima partida). Lo que sí
depende del dispositivo es si ese esquema se puede alimentar: en uno que el juego no
clasifica como táctil, el guardado se ignora y manda Seguir.

## Casos borde

**Acelerar con dedo extra, en Joystick.** Hoy acelerar por tacto exige dos dedos en el
canvas, porque el que dirige también está ahí. En Joystick el dedo que dirige está sobre
el widget, fuera del canvas, así que el gesto nunca llegaría a dos. En este esquema basta
**un** dedo sobre el canvas para acelerar. El botón del rayo funciona igual en los tres.

**Primer toque en Flecha.** El `pointerdown` no mueve el puntero virtual — no hay delta
todavía. El giro empieza en el primer `pointermove`. Al empezar la partida el puntero nace
delante de la cabeza, para que la serpiente salga recta y no pegue un volantazo.

**Cambiar de esquema a media partida.** No se contempla. Se elige desde el menú, antes de
jugar.

**Escritorio.** Sin cambios y sin pantalla de configuración: los tres esquemas son un
concepto táctil. El mouse ya se comporta como Seguir y WASD sigue igual.

**`localStorage` caído.** Mismo comportamiento que el resto de `storage.js`: se degrada a
memoria y el esquema por defecto sigue funcionando esa sesión.

## Pruebas

`tests.html` cubre las funciones puras de ángulo — movimiento del puntero virtual en
Flecha, vector del stick en Joystick — como ya cubre `normalizeAngle` y `angleDelta`.

Lo que depende de eventos DOM reales (el widget, el dibujo de la flecha) se verifica a mano
en el navegador. El proyecto no tiene infraestructura de tests con DOM y montarla para esto
no se paga.
