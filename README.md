# Nagi

Juego `.io` de serpientes para navegador y celular. Creces comiendo, mueres si tu
cabeza toca el cuerpo de otro, y matas cortándole el paso a alguien.

Vanilla JS y Canvas 2D. El cliente no tiene ninguna dependencia ni paso de
compilación; el servidor solo usa `ws`.

## Jugar

```bash
npm install && npm start
```

Al arrancar imprime la dirección para esta Mac y la de tu WiFi, para jugar desde
el celular. **Esa IP la cambia el router cada pocos días**, así que hay que mirar
lo que imprime y no fiarse de una apuntada antes. Ese mismo proceso sirve el
juego y hospeda la arena en línea. Abrir `index.html` con doble clic **no** funciona — los módulos
ES necesitan `http://`, no `file://`.

Hay dos modos:

- **En línea** — todos comparten una arena que simula el servidor. El botón
  muestra cuánta gente hay antes de entrar.
- **Solo** — la partida corre entera en tu navegador, sin servidor. Sirve
  también de respaldo si el servidor está caído.

Para jugar solo basta con cualquier servidor estático (`python3 -m http.server`);
el modo en línea necesita el de Node.

## Controles

|            | Girar              | Acelerar                        |
|------------|--------------------|---------------------------------|
| Escritorio | mouse o WASD/flechas | clic izquierdo o barra espaciadora |
| Celular    | arrastra el dedo   | segundo dedo, o el botón del rayo |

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

El botón de abajo a la izquierda silencia música y efectos.

Acelerar consume masa y la va soltando detrás tuyo. Esa es la decisión central
del juego: la velocidad se paga con tamaño, y lo que gastas se lo puede comer
quien te persigue.

## Pruebas

Abre <http://localhost:8080/tests.html>. Cubre la matemática de ángulos, el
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
  controls.js Esquemas de control táctil: registro y matemática pura
  joystick.js El aro del esquema Joystick. Traduce el dedo a un vector.
  hud.js      Marcador, tabla de posiciones y avisos
  protocol.js Formato binario cliente↔servidor. Lo importan los dos lados.
  net.js      Cliente de red: interpolación de los demás, predicción de la tuya
  remote-world.js  El mundo cuando lo simula el servidor. Misma forma que World.
  skins.js    Los aspectos disponibles: cómo se pinta el cuerpo y qué lleva la cabeza
  audio.js    Música y efectos, sintetizados en vivo; sin archivos de audio
  storage.js  Récord, nombre, criatura elegida y si la música está silenciada
  names.js    Nombres de los bots
  main.js     Arranque y cableado
server/
  server.js   HTTP + WebSockets + bucle de juego. Un solo proceso.
  room.js     La arena autoritativa y su aforo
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

## Desplegar

Railway (o cualquier sitio que sepa correr Node) necesita solo esto:

- `npm start` como comando de arranque — ya está en `package.json`.
- Escucha en `$PORT`, que Railway inyecta.

Variables opcionales:

| Variable | Por defecto | Para qué |
|---|---|---|
| `MAX_PLAYERS` | 20 | Aforo de la arena |
| `TARGET_SNAKES` | 24 | Población total; los bots rellenan lo que falte |
| `TICK_RATE` | 30 | Simulaciones por segundo |

`GET /estado` devuelve jugadores, aforo y coste por tick. Sirve para vigilar si
el aforo elegido aguanta.

## Notas

- El servidor ejecuta los MISMOS archivos de simulación que el modo solo
  (`world.js` y compañía no tocan el DOM). No hay dos versiones que sincronizar.
- `THEME.glow` en `config.js` cambia el aspecto: 0 es plano, 1 devuelve el look neón oscuro.
- Agregar un animal es agregar un objeto a `SKINS` en `skins.js`. El dibujo lo
  interpreta solo, y la miniatura del menú sale de las mismas rutinas que el juego.
- No hay archivos de audio: `audio.js` sintetiza música y efectos con osciladores.
  Un MP3 decente pesaría más que todo el juego junto.
- La melodía está escrita nota por nota en `BARS`, y el volumen en `MUSIC_LEVEL`.
- `window.__nagi` expone el mundo, la red, el render y la cámara para depurar
  desde la consola.
- El servidor manda: come, choca y muere quien él diga. El cliente solo dibuja y
  opina sobre su propio rumbo, así que tocar variables en la consola no da ventaja.
- `?servidor=ws://otra-maquina:8080` apunta el cliente a otro servidor.
- El service worker cachea agresivamente. Durante el desarrollo, sírvelo con
  `Cache-Control: no-store` o desregístralo, o no verás tus cambios.

## Diseño

`docs/superpowers/specs/2026-07-30-nagi-design.md` explica qué se construyó y por qué.
