import {
  DATA_FILES, MAP_ROOMS, PATHS, SPRITE_FILES, dataUrl, mapDataUrl, spriteUrl,
} from '../src/shared/paths.mjs';

const CACHE = 'sobreviva-orion-v8';
const CORE = [
  './index.html',
  './styles/prologo.css',
  './manifest.webmanifest',
  './favicon.svg',
  './icon-192.png',
  './icon-512.png',
  `./${dataUrl(DATA_FILES.navigation)}`,
  `./${dataUrl(DATA_FILES.events)}`,
  `./${dataUrl(DATA_FILES.sectors)}`,
  `./${dataUrl(DATA_FILES.items)}`,
  `./${dataUrl(DATA_FILES.terminals)}`,
  `./${spriteUrl(SPRITE_FILES.playerMeta)}`,
  `./${spriteUrl(SPRITE_FILES.playerImage)}`,
  `./${spriteUrl(SPRITE_FILES.zombieMeta)}`,
  `./${spriteUrl(SPRITE_FILES.zombieImage)}`,
  `./${spriteUrl(SPRITE_FILES.zombieAlternate)}`,
  `./${spriteUrl(SPRITE_FILES.objectAtlasMeta)}`,
  `./${spriteUrl(SPRITE_FILES.objectAtlasImage)}`,
  `./${PATHS.webStyles}/prologo.css`,
  './src/client/orion-game.js',
  './src/client/orion-controls.mjs',
  './src/client/event-runner.mjs',
  './src/client/lighting.mjs',
  './src/client/audio-bus.mjs',
  './src/client/companion.mjs',
  './src/client/network-client.mjs',
  './src/client/furniture-sprites.mjs',
  './src/shared/orion-simulation.mjs',
  './src/shared/orion-systems.mjs',
  './src/shared/orion-flashlight.mjs',
  './src/shared/orion-navigation.mjs',
  './src/shared/orion-save.mjs',
  './src/shared/paths.mjs',
];

for (const room of MAP_ROOMS) CORE.push(`./${mapDataUrl(room)}`, `./${mapDataUrl(room, 'png')}`);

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
