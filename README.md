# Nagi

Juego `.io` de serpientes para navegador y celular. Creces comiendo, mueres si tu
cabeza toca el cuerpo de otro, y matas cortándole el paso a alguien.

Vanilla JS y Canvas 2D. Sin dependencias, sin paso de compilación, sin `node_modules`.

## Jugar

```bash
python3 -m http.server 5180
```

Y abre <http://localhost:5180>. Cualquier servidor estático sirve: son archivos
sueltos. Abrir `index.html` con doble clic **no** funciona — los módulos ES
necesitan `http://`, no `file://`.

## Controles

|            | Girar              | Acelerar                        |
|------------|--------------------|---------------------------------|
| Escritorio | mouse o WASD/flechas | clic izquierdo o barra espaciadora |
| Celular    | arrastra el dedo   | segundo dedo, o el botón del rayo |

En el menú se elige criatura: seis serpientes de colores y siete animales (vaca,
pez, león, perro, gato, gusano y capibara). La elección queda guardada. Los bots
toman una al azar.

El botón de abajo a la izquierda silencia música y efectos.

Acelerar consume masa y la va soltando detrás tuyo. Esa es la decisión central
del juego: la velocidad se paga con tamaño, y lo que gastas se lo puede comer
quien te persigue.

## Pruebas

Abre <http://localhost:5180/tests.html>. Cubre la matemática de ángulos, el
buffer circular del rastro, la rejilla espacial, las curvas de crecimiento y la
conservación de masa del botín. Sin dependencias: es la misma página el
ejecutor y el reporte.

## Estructura

```
index.html    Estructura, canvas y capas de UI
styles.css    Menús y HUD (todo lo que no es canvas)
tests.html    Pruebas de la lógica pura
sw.js         Service worker: carga instantánea en la segunda visita y modo sin conexión
src/
  config.js   TODOS los números ajustables y la paleta. Si algo se siente mal, se toca aquí.
  utils.js    Matemática: ángulos, curvas de saturación, mezcla de colores
  trail.js    Buffer circular en Float32Array — el rastro que deja la cabeza
  snake.js    Entidad serpiente: avanzar, girar, crecer, acelerar
  food.js     Pellets, imán de comida y botín de muerte
  grid.js     Rejilla espacial para colisiones
  bots.js     IA por dirección de volante
  world.js    Estado del mundo y orden del tick
  camera.js   Seguimiento suave y zoom según tamaño
  sprites.js  Caché de cuentas pre-renderizadas con su brillo horneado
  render.js   Canvas 2D. El único archivo que sabe que existe un canvas.
  input.js    Traduce mouse/teclado/tacto a (ángulo deseado, acelerando)
  hud.js      Marcador, tabla de posiciones y avisos
  skins.js    Los aspectos disponibles: cómo se pinta el cuerpo y qué lleva la cabeza
  audio.js    Música y efectos, sintetizados en vivo; sin archivos de audio
  storage.js  Récord, nombre, criatura elegida y si la música está silenciada
  names.js    Nombres de los bots
  main.js     Arranque y cableado
```

## Las tres decisiones que sostienen el rendimiento

**Rejilla espacial.** Comparar cada cabeza contra cada segmento serían decenas de
miles de comparaciones por cuadro. La rejilla las baja a unas decenas.

**Sprites cacheados.** Dibujar un círculo con halo usando `shadowBlur` es lentísimo
y hay miles por cuadro. Cada color se dibuja una vez en un canvas oculto con el
brillo ya horneado, y después solo se estampa con `drawImage`.

**Recorte por cámara.** Nada fuera de pantalla llega siquiera a intentarse.

Medido en el peor caso (todas las serpientes al tamaño máximo): 0.6 ms de dibujo
y 0.6 ms de simulación por cuadro, sobre un presupuesto de 16.7 ms.

## Notas

- El multijugador es de bots. `world.js` no asume que las serpientes se simulan
  localmente, así que un servidor autoritativo entraría sin rehacer el juego.
- `THEME.glow` en `config.js` cambia el aspecto: 0 es plano, 1 devuelve el look neón oscuro.
- Agregar un animal es agregar un objeto a `SKINS` en `skins.js`. El dibujo lo
  interpreta solo, y la miniatura del menú sale de las mismas rutinas que el juego.
- No hay archivos de audio: `audio.js` sintetiza música y efectos con osciladores.
  Un MP3 decente pesaría más que todo el juego junto.
- La melodía está escrita nota por nota en `BARS`, y el volumen en `MUSIC_LEVEL`.
- `window.__nagi` expone el mundo, el render y la cámara para depurar desde la consola.
- El service worker cachea agresivamente. Durante el desarrollo, sírvelo con
  `Cache-Control: no-store` o desregístralo, o no verás tus cambios.

## Diseño

`docs/superpowers/specs/2026-07-30-nagi-design.md` explica qué se construyó y por qué.
