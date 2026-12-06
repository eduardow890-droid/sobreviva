import {
  DATA_FILES, MAP_ROOMS, PATHS, SPRITE_FILES, dataUrl, mapDataUrl, spriteUrl,
} from './src/shared/paths.mjs';

const CACHE = 'sobreviva-orion-v17';
const CORE = [
  './index.html',
  './styles/prologo.css',
  './styles/orion-interface.css',
  './manifest.webmanifest',
  './favicon.svg',
  './icon-192.png',
  './icon-512.png',
  `./${dataUrl(DATA_FILES.navigation)}`,
  `./${dataUrl(DATA_FILES.events)}`,
  `./${dataUrl(DATA_FILES.sectors)}`,
  `./${dataUrl(DATA_FILES.items)}`,
  `./${dataUrl(DATA_FILES.objectives)}`,
  `./${dataUrl(DATA_FILES.terminals)}`,
  `./${dataUrl(DATA_FILES.enemies)}`,
  `./${dataUrl(DATA_FILES.spawns)}`,
  `./${dataUrl(DATA_FILES.uiMessages)}`,
  `./${dataUrl(DATA_FILES.visualConfig)}`,
  './assets/fonts/Silkscreen-Regular.ttf',
  './assets/fonts/OFL-Silkscreen.txt',
  `./${spriteUrl(SPRITE_FILES.playerMeta)}`,
  `./${spriteUrl(SPRITE_FILES.playerImage)}`,
  `./${spriteUrl(SPRITE_FILES.zombieMeta)}`,
  `./${spriteUrl(SPRITE_FILES.zombieImage)}`,
  `./${spriteUrl(SPRITE_FILES.zombieAlternate)}`,
  `./${spriteUrl(SPRITE_FILES.objectAtlasMeta)}`,
  `./${spriteUrl(SPRITE_FILES.objectAtlasImage)}`,
  `./${PATHS.webStyles}/prologo.css`,
  './src/client/orion-game.js',
  './src/client/lighting.mjs',
  './src/shared/orion-visuals.mjs',
  './src/client/audio-bus.mjs',
  './src/client/network-client.mjs',
  './src/client/orion-interface.mjs',
  './src/client/furniture-sprites.mjs',
  './src/shared/orion-controls.mjs',
  './src/shared/event-runner.mjs',
  './src/shared/companion.mjs',
  './src/shared/orion-simulation.mjs',
  './src/shared/enemy-ai.js',
  './src/shared/orion-combat.mjs',
  './src/shared/orion-survival.mjs',
  './src/shared/pathfinding.js',
  './src/shared/orion-systems.mjs',
  './src/shared/orion-flashlight.mjs',
  './src/shared/orion-navigation.mjs',
  './src/shared/objectives.mjs',
  './src/shared/orion-puzzles.mjs',
  './src/shared/orion-save.mjs',
  './src/shared/paths.mjs',
  './tools/sprite-studio/player-studio/index.html',
  './tools/sprite-studio/player-studio/style.css',
  './tools/sprite-studio/player-studio/player-state.js',
  './tools/sprite-studio/player-studio/player-renderer.js',
  './tools/sprite-studio/player-studio/player-editor.js',
  './tools/sprite-studio/player-studio/player-export.js',
  './tools/sprite-studio/player-studio/script.js',
  './tools/sprite-studio/zumbi-studio/index.html',
  './tools/sprite-studio/zumbi-studio/style.css',
  './tools/sprite-studio/zumbi-studio/character-state.js',
  './tools/sprite-studio/zumbi-studio/zombie-renderer.js',
  './tools/sprite-studio/zumbi-studio/zombie-editor.js',
  './tools/sprite-studio/zumbi-studio/zombie-export.js',
  './tools/sprite-studio/zumbi-studio/script.js',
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
