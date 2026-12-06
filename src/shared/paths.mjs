export const PATHS = Object.freeze({
  public: 'public',
  data: 'public/data',
  maps: 'public/assets/maps',
  sprites: 'public/assets/sprites',
  styles: 'public/styles',
  legacyApartment: 'legacy/apartamento',
  legacyApartmentAssets: 'legacy/apartamento/assets',
  webData: 'data',
  webMaps: 'assets/maps',
  webSprites: 'assets/sprites',
  webStyles: 'styles',
});

export const DATA_FILES = Object.freeze({
  events: 'events.json',
  enemies: 'enemies.json',
  items: 'items.json',
  navigation: 'nave.json',
  objectives: 'objectives.json',
  sectors: 'sectors.json',
  spawns: 'spawns.json',
  terminals: 'terminais.json',
  uiMessages: 'ui-messages.json',
  visualConfig: 'visual-config.json',
});

export const MAP_ROOMS = Object.freeze([
  'ala-medica',
  'alojamentos',
  'convivencia',
  'engenharia',
  'hangar',
  'laboratorio',
  'observatorio',
  'ponte',
  'quarentena',
  'reator',
  'suporte-vida',
]);

export const SPRITE_FILES = Object.freeze({
  playerMeta: 'player.json',
  playerImage: 'player.png',
  zombieMeta: 'zombie.json',
  zombieImage: 'zombie.png',
  zombieAlternate: 'zombie1.png',
  objectAtlasMeta: 'orion-objetos.json',
  objectAtlasImage: 'orion-objetos.png',
});

export function dataUrl(file) {
  return `${PATHS.webData}/${file}`;
}

export function mapDataUrl(roomId, extension = 'json') {
  return `${PATHS.webMaps}/mapa-${roomId}.${extension}`;
}

export function mapImageUrl(filename) {
  return `${PATHS.webMaps}/${filename}`;
}

export function spriteUrl(filename) {
  return `${PATHS.webSprites}/${filename}`;
}

export function styleUrl(filename) {
  return `${PATHS.webStyles}/${filename}`;
}
