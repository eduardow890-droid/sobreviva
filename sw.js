const CACHE = 'sobreviva-orion-v7';
const CORE = ['./prologo.html','./prologo.css','./orion-game.js','./orion-controls.mjs','./orion-simulation.mjs','./orion-systems.mjs','./orion-flashlight.mjs','./orion-navigation.mjs','./orion-save.mjs','./nave.json','./event-runner.js','./lighting.js','./audio-bus.js','./companion.js','./network-client.js','./furniture-sprites.js','./events.json','./sectors.json','./items.json','./terminais.json','./manifest.webmanifest','./favicon.svg','./icon-192.png','./icon-512.png','./assets/player.json','./assets/player.png','./assets/zombie.json','./assets/zombie.png','./assets/zombie1.png','./assets/orion-mapas/orion-objetos.json','./assets/orion-mapas/orion-objetos.png'];
for (const room of ['ala-medica','alojamentos','convivencia','engenharia','hangar','laboratorio','observatorio','ponte','quarentena','reator','suporte-vida']) CORE.push(`./assets/orion-mapas/mapa-${room}.json`, `./assets/orion-mapas/mapa-${room}.png`);
self.addEventListener('install', event => event.waitUntil(
  caches.open(CACHE).then(cache => cache.addAll(CORE)).then(() => self.skipWaiting()),
));
self.addEventListener('activate', event => event.waitUntil(
  caches.keys()
    .then(keys => Promise.all(keys
      .filter(key => key.startsWith('sobreviva-orion-') && key !== CACHE)
      .map(key => caches.delete(key))))
    .then(() => self.clients.claim()),
));
self.addEventListener('fetch', event => event.respondWith(
  caches.open(CACHE).then(cache => cache.match(event.request).then(hit => hit || fetch(event.request))),
));
