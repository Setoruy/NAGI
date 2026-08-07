// Service worker mínimo: cachea el juego para que abra al instante en la segunda
// visita y funcione sin conexión. Estrategia "primero la red, con respaldo en
// caché" para que un despliegue nuevo se vea sin tener que limpiar nada.

const CACHE = 'nagi-v4';
const ASSETS = [
  './',
  './index.html',
  './styles.css',
  './manifest.json',
  './icon.svg',
  './src/main.js',
  './src/config.js',
  './src/utils.js',
  './src/trail.js',
  './src/grid.js',
  './src/snake.js',
  './src/food.js',
  './src/bots.js',
  './src/world.js',
  './src/camera.js',
  './src/sprites.js',
  './src/render.js',
  './src/input.js',
  './src/controls.js',
  './src/joystick.js',
  './src/hud.js',
  './src/storage.js',
  './src/names.js',
  './src/skins.js',
  './src/audio.js',
  './src/protocol.js',
  './src/net.js',
  './src/remote-world.js',
];

self.addEventListener('install', (e) => {
  e.waitUntil(
    caches.open(CACHE).then((c) => c.addAll(ASSETS)).then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (e) => {
  if (e.request.method !== 'GET') return;

  e.respondWith(
    fetch(e.request)
      .then((res) => {
        const copy = res.clone();
        caches.open(CACHE).then((c) => c.put(e.request, copy)).catch(() => {});
        return res;
      })
      .catch(() =>
        caches.match(e.request).then((hit) => {
          if (hit) return hit;
          // El respaldo a index.html solo tiene sentido para navegación (abrir
          // la página). Devolverlo también para un módulo o script que falló y
          // no está en caché sirve HTML con content-type text/html donde el
          // navegador esperaba JS: revienta el grafo de módulos entero y deja
          // una pantalla en blanco sin ningún aviso. Con conectividad parcial
          // —index.html y main.js nuevos llegan, un módulo nuevo se cae y no
          // estaba en la caché vieja— es exactamente el caso que se cuela.
          if (e.request.mode === 'navigate') return caches.match('./index.html');
          return undefined;
        })
      )
  );
});
