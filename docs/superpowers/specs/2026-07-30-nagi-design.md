# Nagi — Diseño

Fecha: 2026-07-30

## Qué es

Juego de navegador del género `.io` tipo *slither*: serpientes que se mueven libremente
por una arena compartida, crecen comiendo y mueren al chocar de cabeza contra el cuerpo
de otra. Réplica de la mecánica de snake.io con identidad propia.

No es el Snake clásico de cuadrícula. El movimiento es continuo y analógico.

## Objetivos

1. **Jugable de verdad** — que alguien lo abra en su celular y quiera seguir jugando.
2. **Monetizable más adelante** — lo que se monetiza es el tiempo de sesión y el retorno,
   y ambos dependen de que el juego cargue rápido y se sienta bien.

De ahí salen las dos restricciones que mandan sobre todas las decisiones:

- **Carga bajo 100 KB.** Cada segundo de espera pierde jugadores.
- **60 fps en un celular de gama baja.** Si va a tirones, no hay sesión que retener.

## Decisiones tomadas

| Decisión | Elección | Motivo |
|---|---|---|
| Multijugador | Bots en Fase 1, online real en Fase 2 | El online cuesta ~3× el trabajo y renta mensual. snake.io mismo rellena con bots. |
| Alcance v1 | Solo el núcleo, muy pulido | En un `.io` el 90% del valor está en cómo se siente girar y acelerar. |
| Control móvil | Follow (la serpiente persigue el dedo) | Cero curva de aprendizaje. Entrada aislada para sumar Joystick después. |
| Identidad | Propia — "Nagi" | Copiar marca ajena cierra la puerta a monetizar. `Nagi` viene de *nāginī* (sánscrito). |
| Estética | Neón profundo | Máximo contraste = se lee bien en pantalla barata con brillo bajo. |
| Tecnología | Vanilla JS + Canvas 2D, sin dependencias | Carga instantánea, cero build, cero mantenimiento de dependencias. |

## Mecánica

**Movimiento.** La cabeza avanza siempre hacia adelante a velocidad constante. El jugador
solo controla la *dirección deseada*; el giro es gradual, limitado por una tasa de giro que
baja al crecer. Serpiente grande = más lenta y menos ágil. Ese es el equilibrio del juego.

**Crecer.** Se come *pellets* esparcidos por el mapa. La masa determina radio, largo,
velocidad y agilidad — todas con curvas sublineales, así que crecer da ventaja decreciente
y nadie se vuelve imparable.

**Boost.** Mantener presionado acelera ×1.85 y consume masa continuamente, soltando
pellets detrás. Es el trade-off central: la velocidad se paga con tamaño, y lo que gastas
se lo puede comer tu perseguidor.

**Morir.** Solo de una forma: que *tu cabeza* toque el *cuerpo* de otra serpiente, o el
borde del mundo. No mueres por chocar contigo mismo. Matar es cortarle el paso a alguien
para que se estrelle contra ti.

**El botín.** Al morir, la masa se convierte en pellets repartidos a lo largo del cuerpo,
con una pérdida del 25% para que la economía no se infle. Ahí es donde se crece rápido, y
por eso las muertes ajenas son oportunidades.

## Arquitectura

Módulos ES nativos, sin empaquetador. Cada archivo tiene una responsabilidad y se puede
leer entero de una sentada.

```
index.html      Estructura, canvas, capas de UI
styles.css      Menús y HUD (todo lo que no es canvas)
src/
  config.js     TODOS los números ajustables y la paleta. Un solo lugar para el "feel".
  utils.js      Matemática (ángulos, lerp, clamp, ruido)
  trail.js      Buffer circular en Float32Array: el rastro de la cabeza, sin basura para el GC
  snake.js      Entidad serpiente: avanzar, girar, crecer, acelerar, morir
  food.js       Pellets: generación, consumo, botín de muerte
  grid.js       Rejilla espacial (hash) para colisiones — evita comparar todos contra todos
  bots.js       IA por dirección de volante: evaluar rumbos candidatos y elegir el mejor
  world.js      Estado del mundo y orquestación del tick
  camera.js     Seguimiento suave y zoom según tamaño
  sprites.js    Caché de segmentos pre-renderizados con su brillo horneado
  render.js     Dibujo en Canvas 2D. Aislado detrás de una interfaz mínima.
  input.js      Capa de entrada. Traduce mouse/teclado/tacto a (ángulo deseado, boost)
  hud.js        Marcador, tabla de posiciones, minimapa
  storage.js    Récord y nombre en localStorage
  names.js      Nombres de bots
  main.js       Arranque y cableado
```

### Las tres piezas que hacen que funcione

**Rejilla espacial (`grid.js`).** Comparar cada cabeza contra cada segmento de cada
serpiente sería ~60.000 comparaciones por cuadro. La rejilla divide el mundo en celdas y
solo compara contra vecinos inmediatos: baja a unas 40. Es la diferencia entre 60 fps y 8.

**Caché de sprites (`sprites.js`).** Dibujar un círculo con brillo usando `shadowBlur` es
lentísimo, y hay miles por cuadro. En vez de eso, cada segmento se dibuja *una sola vez*
en un canvas oculto con su degradado y su halo ya horneados, y luego se estampa con
`drawImage`. Se cachea por color y radio redondeado.

**Recorte por cámara (`render.js`).** Solo se dibuja lo que entra en pantalla. De ~4000
segmentos existentes, típicamente se ven menos de 1200.

### IA de los bots (`bots.js`)

Un bot no persigue con una fórmula fija; evalúa opciones, como un jugador:

1. Elige un objetivo (comida cercana de buen valor, o interceptar a alguien más chico).
2. Genera rumbos candidatos alrededor del deseado (−60° a +60°).
3. Proyecta cada rumbo hacia adelante y castiga los que llevan a un cuerpo ajeno o al borde.
4. Toma el rumbo seguro más cercano al deseado.

Cada bot tiene personalidad (agresividad, pericia, codicia), así que unos son presa fácil
y otros son amenaza real. Sin eso, la arena se siente artificial.

### Interfaz de render

`render.js` expone solo `init(canvas)`, `resize()`, `draw(world, camera)`. Nada más del
juego sabe que existe Canvas 2D. Si las pruebas en celular no llegan a 60 fps, se
reemplaza ese módulo por uno WebGL sin tocar el resto.

## Flujo

```
main.js arranca
  → menú (nombre, récord)
  → play(): world.reset(), loop arranca
      cada cuadro:
        dt acotado a 1/30 (una pestaña en segundo plano no debe teletransportar a nadie)
        input.sample()      → ángulo deseado + boost
        world.update(dt)    → serpientes, comida, colisiones, respawn de bots
        camera.follow(dt)
        render.draw()
        hud.update()
  → muerte → pantalla de resultado → menú o revancha
```

## Errores y casos límite

- **Pestaña oculta o sin foco** → el juego se pausa. Sin esto, `dt` gigante mata al jugador.
- **Canvas 2D no disponible** → mensaje claro en vez de pantalla negra.
- **localStorage bloqueado** (modo privado) → se degrada a memoria, no revienta.
- **Redimensionar / rotar** → el canvas se reajusta al `devicePixelRatio`, con tope de 2
  para no matar el rendimiento en pantallas 3×.
- **Todos los bots muertos a la vez** → reaparecen escalonados y fuera de cámara, nunca
  encima del jugador.
- **Masa mínima** → no se puede acelerar bajo 30 de masa; evita el suicidio por boost.

## Pruebas

El juego se verifica ejecutándolo, pero la lógica pura se prueba aparte, en
`tests.html` (sin dependencias: la misma página ejecuta y reporta).

- `utils.js` — normalización de ángulos y giro por el camino más corto (fuente clásica de
  bugs: la serpiente girando 350° en vez de −10°).
- `trail.js` — el buffer circular conserva el orden y respeta su tope.
- `grid.js` — consultar una celda devuelve a los vecinos reales y a nadie más.
- `snake.js` — las curvas de radio/velocidad/giro son monótonas y respetan sus topes.
- `food.js` — el botín de muerte conserva el 75% de la masa.

## Resultados de la verificación

Todo lo de abajo se midió, no se estimó.

- **Pruebas de lógica:** 37 de 37 pasan.
- **Rendimiento en el peor caso** (18 serpientes al tamaño máximo, todas en cámara):
  1.87 ms de dibujo + 0.53 ms de simulación = 2.41 ms por cuadro, el 14% del
  presupuesto de 16.7 ms.
- **Simulación de 60 segundos:** sin NaN, sin fugas (el pool de comida se estabiliza),
  0.26 ms por tick.
- **Salud de la arena:** el 98% de las muertes son serpientes comiéndose entre sí, y
  solo el 2% son choques contra el borde.

Ese último número costó un arreglo. La primera versión normalizaba el peligro de
forma que una amenaza lejana casi no puntuaba, así que a los bots les salía más
barato seguir recto hacia la pared que girar: 76 suicidios contra el borde por
minuto. Poniéndole un piso de 0.42 al peligro detectado, bajó a 2.

## Pendiente conocido

El rendimiento se midió en un Mac. Un celular de gama baja es del orden de 5 a 8 veces
más lento, lo que deja el cuadro entre 12 y 19 ms: justo en el límite de los 60 fps.
Falta medirlo en un teléfono real. Si no llega, el diseño ya contempla la salida:
`render.js` está aislado detrás de `init/resize/draw` y se puede reemplazar por WebGL
sin tocar el resto.

## Fuera de alcance (v1)

Multijugador real, skins, monedas, misiones, modos alternativos, cuentas, sonido.
Todo eso es Fase 2, y se decide con datos de jugadores reales — no adivinando ahora.

## Fase 2 (anotado, no comprometido)

Servidor autoritativo en WebSockets sobre Railway, con los bots actuales como relleno de
salas vacías. El diseño ya lo contempla: `world.js` no asume que las serpientes se
simulan localmente.
