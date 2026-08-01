import http from 'node:http';
import os from 'node:os';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { WebSocketServer } from 'ws';
import { Room } from './room.js';

/**
 * Un solo proceso: sirve los archivos del juego y hospeda la arena.
 *
 * Podrían separarse, pero para este tamaño sería complicarse: dos despliegues,
 * dos dominios y CORS a cambio de nada. Railway espera exactamente esto — un
 * proceso que escucha en $PORT.
 */

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');

const PORT = Number(process.env.PORT || 8080);

// Aforo. La cifra sale del tamaño de la arena, no de la potencia del servidor:
// el mundo se dimensionó para unas dos docenas de serpientes, y meter más no
// tumbaría la máquina, arruinaría el juego. Se puede subir por variable de
// entorno cuando haya un mundo más grande que lo justifique.
const MAX_PLAYERS = Number(process.env.MAX_PLAYERS || 20);
const TARGET_SNAKES = Number(process.env.TARGET_SNAKES || 24);
const TICK_RATE = Number(process.env.TICK_RATE || 30);

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.ico': 'image/x-icon',
};

const room = new Room({
  maxPlayers: MAX_PLAYERS,
  targetSnakes: TARGET_SNAKES,
  tickRate: TICK_RATE,
});

/* ------------------------------------------------------------------ estáticos */

function serveStatic(req, res) {
  const url = new URL(req.url, 'http://localhost');
  let rel = decodeURIComponent(url.pathname);
  if (rel === '/') rel = '/index.html';

  // Sin esto, una petición a /../../etc/passwd sirve lo que le pidan. Se
  // resuelve la ruta y se comprueba que siga dentro del proyecto.
  const filePath = path.resolve(ROOT, '.' + rel);
  if (filePath !== ROOT && !filePath.startsWith(ROOT + path.sep)) {
    res.writeHead(403).end('Prohibido');
    return;
  }

  fs.readFile(filePath, (err, data) => {
    if (err) {
      res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end('No encontrado');
      return;
    }
    res.writeHead(200, {
      'Content-Type': MIME[path.extname(filePath)] || 'application/octet-stream',
      // Durante el desarrollo importa más ver los cambios que ahorrar una
      // petición. El service worker ya se encarga de la carga instantánea.
      'Cache-Control': 'no-cache',
    });
    res.end(data);
  });
}

const server = http.createServer((req, res) => {
  if (req.url === '/estado' || req.url === '/status') {
    res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' });
    res.end(
      JSON.stringify({
        jugadores: room.playerCount,
        aforo: room.maxPlayers,
        serpientes: room.world.snakes.length,
        tick: room.tick,
        sube: process.uptime(),
        // Cuánto cuesta un tick frente a lo que dura (33 ms a 30 Hz). Es el
        // número que dice si queda margen para subir el aforo.
        msPorTick: +stepMs.toFixed(2),
        presupuestoTick: +((stepMs / (1000 / TICK_RATE)) * 100).toFixed(1),
        ticksLentos: slowTicks,
        saltosGrandes: behind,
      })
    );
    return;
  }
  serveStatic(req, res);
});

/* ----------------------------------------------------------------- websockets */

const wss = new WebSocketServer({ server, maxPayload: 4096 });

wss.on('connection', (ws, req) => {
  ws.binaryType = 'arraybuffer';
  ws.isAlive = true;
  ws.on('pong', () => {
    ws.isAlive = true;
  });

  let joined = false;

  // Nadie entra a la arena hasta identificarse. Mientras tanto la conexión no
  // consume una plaza, así que un cliente que abre el socket y se queda callado
  // no le quita el sitio a nadie.
  const entryTimer = setTimeout(() => {
    if (!joined) ws.close(4000, 'sin identificarse');
  }, 10000);

  // Todo lo que llega de fuera va envuelto. Un mensaje deforme —un cliente con
  // un bug, o alguien probando a romper cosas— no puede tumbar la partida de
  // los otros diecinueve.
  ws.on('message', (data, isBinary) => {
    try {
      handleMessage(data, isBinary);
    } catch (err) {
      console.warn('mensaje descartado:', err.message);
    }
  });

  function handleMessage(data, isBinary) {
    if (!joined) {
      if (isBinary) return;
      const msg = JSON.parse(data.toString());
      if (!msg || msg.t !== 'join') return;

      if (room.isFull()) {
        ws.send(
          JSON.stringify({
            t: 'full',
            players: room.playerCount,
            maxPlayers: room.maxPlayers,
          })
        );
        ws.close(4001, 'sala llena');
        return;
      }

      joined = true;
      clearTimeout(entryTimer);
      room.join(ws, { name: String(msg.name || ''), skin: String(msg.skin || '') });
      return;
    }

    if (isBinary) room.onMessage(ws, toArrayBuffer(data));
  }

  const bye = () => {
    clearTimeout(entryTimer);
    if (joined) room.leave(ws);
  };
  ws.on('close', bye);
  ws.on('error', bye);
});

/**
 * `ws` entrega el binario en tres formas distintas según cómo esté configurado
 * el socket: ArrayBuffer, Buffer, o una lista de Buffer si el mensaje llegó
 * fragmentado. El protocolo solo entiende ArrayBuffer.
 */
function toArrayBuffer(data) {
  if (data instanceof ArrayBuffer) return data;
  if (Array.isArray(data)) data = Buffer.concat(data);
  return data.buffer.slice(data.byteOffset, data.byteOffset + data.byteLength);
}

// Una conexión puede morir sin avisar (túnel caído, móvil que pierde señal).
// Sin este latido, su serpiente se queda flotando en la arena para siempre.
const heartbeat = setInterval(() => {
  for (const ws of wss.clients) {
    if (ws.isAlive === false) {
      ws.terminate();
      continue;
    }
    ws.isAlive = false;
    try {
      ws.ping();
    } catch (_) {
      /* la cerrará el próximo ciclo */
    }
  }
}, 15000);

/* ---------------------------------------------------------------- bucle de juego */

const STEP_MS = 1000 / TICK_RATE;
let last = Date.now();
let behind = 0;
let stepMs = 0;
let slowTicks = 0;

const loop = setInterval(() => {
  const now = Date.now();
  let dt = (now - last) / 1000;
  last = now;

  // Igual que en el cliente: un salto grande —el proceso se quedó sin CPU, o la
  // máquina hibernó— no debe teletransportar a nadie dentro de otro.
  if (dt > 0.25) {
    behind++;
    dt = 0.25;
  }

  // Si un tick revienta, se registra y se sigue. Un servidor de juego que se
  // muere echa a todo el mundo; uno que pierde un cuadro no lo nota nadie.
  try {
    const t0 = process.hrtime.bigint();
    room.step(dt);
    const ms = Number(process.hrtime.bigint() - t0) / 1e6;
    // Media móvil: interesa la tendencia, no el pico de un tick suelto.
    stepMs += (ms - stepMs) * 0.05;
    if (ms > stepMs * 6 && ms > 5) slowTicks++;
  } catch (err) {
    console.error('fallo en el tick:', err);
  }
}, STEP_MS);

function shutdown() {
  clearInterval(loop);
  clearInterval(heartbeat);
  for (const ws of wss.clients) ws.close(1001, 'servidor cerrando');
  server.close(() => process.exit(0));
  setTimeout(() => process.exit(0), 3000);
}
process.on('SIGTERM', shutdown);
process.on('SIGINT', shutdown);

/**
 * La IP de la Mac en la WiFi cambia sola cada pocos días (la asigna el router),
 * así que anotarla en un README garantiza que algún día no funcione. Se imprime
 * al arrancar y siempre está al día.
 */
function lanUrls() {
  const out = [];
  for (const list of Object.values(os.networkInterfaces())) {
    for (const net of list || []) {
      if (net.family === 'IPv4' && !net.internal) out.push(`http://${net.address}:${PORT}`);
    }
  }
  return out;
}

server.listen(PORT, () => {
  console.log(
    `\nNagi listo — aforo=${MAX_PLAYERS} serpientes=${TARGET_SNAKES} tick=${TICK_RATE}Hz\n`
  );
  console.log(`  En esta Mac:  http://localhost:${PORT}`);
  for (const url of lanUrls()) {
    console.log(`  Desde el móvil (misma WiFi):  ${url}`);
  }
  console.log('');
});
