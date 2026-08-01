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
| Estética | Día claro, plana | Ver más abajo: el neón oscuro se descartó al jugarlo. |
| Tecnología | Vanilla JS + Canvas 2D, sin dependencias | Carga instantánea, cero build, cero mantenimiento de dependencias. |

## Por qué se cambió la estética

La primera versión fue "Neón profundo": fondo casi negro, cuerpos con halo. Se ve
muy bien en una captura. Al jugarlo unos minutos, cansa la vista — el brillo sobre
negro no se sostiene en sesiones largas, que es exactamente lo que este juego pide.

Se reemplazó por un fondo claro con cuerpos planos, saturados y con borde oscuro.
Mismo contraste, sin deslumbre. Es también lo que usan los juegos del género que
la gente juega durante horas.

Salió más barato de dibujar, y por bastante: los halos obligaban a estampar cada
cuenta con un margen enorme de píxeles casi transparentes. Sacarlos bajó el
render de 1.87 ms a 0.63 ms por cuadro.

El look viejo no se borró. `THEME.glow` en `config.js` lo trae de vuelta: en 0 es
plano, en 1 vuelve el neón. Los sprites leen ese número al construirse.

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

## Criaturas

Trece aspectos elegibles: seis serpientes de colores y siete animales (vaca, pez,
león, perro, gato, gusano, capibara). Los bots toman uno al azar, que es lo que
llena la arena de personajes en vez de tubos de colores.

Cada aspecto es **data**, no código. Describe cómo se pinta el cuerpo —degradado
o bandas repetidas— y qué lleva la cabeza: orejas (redondas, puntiagudas o
caídas), melena, cuernos, hocico, bigotes, aletas. El renderizador interpreta esa
descripción. Agregar un animal es agregar un objeto a `SKINS`.

Lo que da identidad no es el color sino la **silueta**: un león y un gato se
distinguen de lejos por el contorno mucho antes que por el tono. Por eso la
decoración de la cabeza se dibuja en dos pasadas, antes y después del círculo de
la cabeza, para que orejas y melena asomen por detrás.

La miniatura del menú pasa por las mismas rutinas de dibujo que el juego.
Dibujarlas aparte sería garantizar que algún día la vista previa y la realidad
dejen de coincidir.

## Sonido

Todo sintetizado en vivo con osciladores, sin ningún archivo de audio. Un MP3 decente
son cientos de kilobytes —más que todo el juego junto— y este proyecto se sostiene
sobre cargar rápido.

**Música.** Do mayor, 112 BPM, con una melodía escrita nota por nota.

La primera versión era La menor con un arpegio aleatorio, y sonaba triste. El
arreglo no fue solo cambiar de tono: algo aleatorio no se te queda nunca. Lo
pegadizo es un motivo que se reconoce y vuelve, así que ahora hay una frase de
cuatro compases y su respuesta más aguda, con la misma figura transportada a cada
acorde — el truco más viejo para que una melodía se cante sola.

Aun así tiene que poder ignorarse: alguien va a tener esto sonando media hora.
Por eso la melodía va suave frente al colchón, hay silencios en cada compás, y el
contratiempo es un tic apenas audible en vez de una batería.

El volumen vive en una sola constante, `MUSIC_LEVEL`.

Se construye recién con el primer gesto del jugador, porque los navegadores no
dejan sonar nada antes. Se calla sola en segundo plano, y el botón de silencio
—que apaga música y efectos por igual— queda guardado.

**Efectos.** Tres: comer, matar y morir. El de comer es idéntico para una bolita
chica que para el botín de un gigante, a propósito: variar el tono por tamaño
convierte una señal clara en ruido informativo que nadie descifra.

El problema real no es sintetizarlos sino su cadencia. Con el imán activo, una
serpiente grande atravesando un botín se traga decenas de pellets en unos pocos
cuadros: un sonido por pellet sería una ametralladora. Hay un intervalo mínimo de
55 ms entre efectos de comer, así que doscientos intentos simultáneos producen
uno solo. En juego normal la cadencia queda muy por debajo de ese techo y el
limitador ni actúa; solo aparece cuando se amontonan.

Los volúmenes están escalonados por importancia: morir es lo más fuerte, comer lo
más suave, porque es lo que más se repite.

Solo suena lo del jugador. Veintidós bots comiendo sin parar sería inescuchable.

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

- **Pruebas de lógica:** 64 de 64 pasan.
- **Rendimiento en el peor caso** (todas al tamaño máximo, todas con decoración de
  cabeza, todas en cámara): 0.48 ms de dibujo + 0.55 ms de simulación = 1.03 ms
  por cuadro, el 6% del presupuesto de 16.7 ms.
- **Simulación de 90 segundos:** sin NaN, sin fugas (el pool de comida se estabiliza).
- **Salud de la arena**, promediada sobre 5 corridas de 90 s porque una sola
  muestra varía demasiado para concluir nada: vida media de un bot 31.8 s
  (27–35), masa pico 774 (632–994), y cero muertes contra el borde en las cinco.
- **Prioridad por el botín:** en 40 ensayos con botín a un lado y *más* granos al
  otro a la misma distancia, el bot eligió el botín 40 veces.
- **Efectos:** medidos con un analizador intercalado en el bus, no dando por
  hecho que crear nodos equivale a sonar. Silencio 0.0000; comer 0.1002; matar
  0.1896; morir 0.2719. El limitador colapsa 200 intentos simultáneos de comer en
  1 sonido. Los tres se dispararon por el bucle real del juego, no a mano.
- **Música:** renderizada a un contexto offline y analizada por contenido, para
  comprobar *qué* suena y no solo que suene. El 83.9% de la energía cae en la
  escala de Do mayor, y sus siete grados ocupan los siete primeros puestos: es
  objetivamente una pieza mayor. El intervalo mediano entre ataques es de 0.54 s,
  que es exactamente el tiempo a 112 BPM, así que tiene pulso y no es un colchón
  plano. En tiempo real: pico −18 dBFS, sin saturar.

## Cómo se llegó a esos bots

La IA pasó por tres versiones, y las dos primeras se descartaron con mediciones,
no con opiniones.

**Peligro binario.** "¿Choca o no choca?", normalizado de forma que una amenaza
lejana casi no puntuaba. A los bots les salía más barato seguir recto hacia la
pared que girar: 76 suicidios contra el borde por minuto.

**Peligro con piso.** Cualquier amenaza detectada puntúa al menos 0.42. Los
choques contra el borde cayeron a casi cero, pero los bots seguían muriendo cada
15 segundos y nadie pasaba de masa 374.

**Distancia libre.** En vez de "choca / no choca", cada rumbo candidato mide
*cuánto camino despejado* tiene. Un callejón sin salida de 200 unidades no es un
choque, pero es una trampa, y con una señal binaria el bot se metía igual. A eso
se sumaron tres cosas: objetivos por *montón* de comida en vez de la bolita más
cercana, evitar cabezas de tamaño parecido —de frente mueren las dos, y
ignorarlo hacía que se aniquilaran de a pares— y un tope a la agresividad,
porque una arena donde todos cazan se consume sola y nadie llega a ser grande.

Resultado: vida media de 15 s a 37 s, muertes por minuto de 131 a 53, masa
máxima de 374 a 723.

## Pendiente conocido

El rendimiento se midió en un Mac. Un celular de gama baja es del orden de 5 a 8
veces más lento, lo que con el tema plano deja el cuadro entre 6 y 10 ms: ya con
margen cómodo sobre los 16.7 ms. Sigue faltando medirlo en un teléfono real. Si
no llegara, `render.js` está aislado detrás de `init/resize/draw` y se puede
reemplazar por WebGL sin tocar el resto.

## Fuera de alcance (v1)

Multijugador real, skins, monedas, misiones, modos alternativos, cuentas, sonido.
Todo eso es Fase 2, y se decide con datos de jugadores reales — no adivinando ahora.

## Fase 2: multijugador real (hecha)

Servidor autoritativo sobre WebSockets, con los bots como relleno. La apuesta del
diseño original se cobró: `world.js` resultó no tocar el DOM, así que **el
servidor importa y ejecuta exactamente los mismos archivos de simulación que el
modo solo**. No hay dos versiones del juego que mantener en sincronía, que es de
donde salen los bugs más caros de este tipo de proyectos. Ni una línea de
`render.js` cambió.

**Reparto de autoridad.** El servidor decide quién come, choca y muere. El
cliente dibuja y opina sobre su propio rumbo. Tocar variables en la consola no da
ventaja.

**Las dos mitades del problema de latencia**, que se resuelven al revés una de
otra:

- *Los demás* se dibujan con 110 ms de retraso deliberado, interpolando entre dos
  instantáneas ya recibidas. Se les ve un pelo tarde, pero fluido.
- *Tu serpiente* se dibuja adelantada: se simula localmente con tu mando sin
  esperar respuesta, y se acerca al estado del servidor una fracción por cuadro.
  Sin esto, girar respondería con el retraso del viaje de ida y vuelta.

**Solo viaja la cabeza.** Cada cliente reconstruye los cuerpos con el mismo
muestreo del rastro que usa el modo solo. Un cuerpo de 150 cuentas serían 1.2 KB
por serpiente y por envío: no cabría. Así son 10 bytes.

**Nadie entra a la arena hasta mandar su primer rumbo.** Entre que el socket
conecta y que el navegador empieza a dibujar pasan décimas; con la serpiente ya
viva, salía recta y se estrellaba antes de que su dueño tocara nada.

**Los bots ceden el sitio.** La población total se mantiene constante, así que la
arena se siente igual de llena con dos personas que con veinte — la densidad era
justamente lo que se calculó al elegir el radio del mundo.

### De dónde sale el aforo de 20

No de la potencia del servidor. Medido con clientes reales:

| Aforo | Bajada por jugador | Salida total | Coste por tick |
|---|---|---|---|
| 20 | 7.4 KB/s | 1.2 Mbps | 4.5% |
| 40 | 13.4 KB/s | 4.3 Mbps | 5.5% |
| 80 | 25.6 KB/s | 16.4 Mbps | 7.7% |

La CPU no es el límite: con 80 jugadores sigue en el 8% del presupuesto. El
límite es el **ancho de banda, y crece al cuadrado** — cada jugador recibe datos
de todos los demás, así que doblar la gente dobla también lo que recibe cada uno.
A 80 jugadores serían ~16 Mbps sostenidos, que en una plataforma que cobra por
tráfico se nota en la factura mucho antes que en el procesador.

Veinte es además el aforo que la arena aguanta *como juego*: el mundo se
dimensionó para unas dos docenas de serpientes.

Para subirlo hay una palanca clara: mandar a cada cliente solo lo que tiene cerca
en vez de el mundo entero. Eso aplana la curva de cuadrática a lineal. No está
hecho porque a esta escala no hace falta, y complica el código sin ganar nada.

### Verificación

- 55 de 55 pruebas, incluidas 9 de ida y vuelta del protocolo. Un fallo de
  formato binario no lanza ningún error: el juego solo se ve raro en el otro
  extremo, así que se comprueba donde sí falla ruidosamente.
- 20 clientes reales conectados a la vez; el 21 rechazado correctamente.
- Ciclo completo de dos personas: entrar, nacer, verse, moverse, morir y volver.
- Al desconectarse todos, los bots vuelven a llenar la arena.

### Dos fallos que solo aparecieron jugando

**No se veían las serpientes.** El servidor manda solo los pellets activos con su
índice original, así que el array del cliente llegaba con huecos. El dibujo de la
comida tropezaba con el primer `undefined` y lanzaba *antes* de llegar a las
serpientes: se veía la cuadrícula y nada más, sin ningún aviso. En modo solo era
imposible —allí el array siempre es denso—, y por eso uno funcionaba y el otro no.

**Parpadeaban.** Cada instantánea se fechaba por *cuándo llegó*. La red agrupa
mensajes y el navegador los entrega a rachas, así que dos que salieron separados
llegaban juntos; el objetivo de interpolación saltaba adelante y atrás y las
serpientes con él. Ahora la marca de tiempo sale del **número de tick del
servidor**, que está perfectamente espaciado por construcción. Medido en vivo:
40 instantáneas seguidas con cero saltos irregulares, y una sola vez sin par para
interpolar (el primer cuadro).

### Pendiente conocido

- **Una sola arena.** Cuando se llene de verdad hará falta partir en salas.
- **Si se pierde el foco de la pestaña, mueres.** El navegador frena el bucle de
  dibujo y deja de mandar rumbo, pero el servidor sigue. Es el comportamiento
  correcto de un juego en línea, no un fallo, pero conviene saberlo.
- **Latencia real sin medir.** Todo esto se probó en la misma máquina. Falta ver
  cómo se siente con 150 ms de por medio, que es lo que habrá contra un servidor
  fuera del país.
