import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { reachableRooms } from '../src/shared/orion-navigation.mjs';
import { circleOverlapsRect, PLAYER_COLLISION_RADIUS } from '../src/shared/orion-simulation.mjs';
import { DATA_FILES, PATHS } from '../src/shared/paths.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

export function validateNavigation({ navigation, maps, sectors, items }) {
  const errors = [];
  const mapById = new Map(maps.map(map => [map.id, map]));
  const roomIds = new Set(Object.keys(navigation.rooms || {}));
  const connectionIds = new Set();
  const groupedRooms = Object.values(navigation.corridors || {}).flat();

  if (!roomIds.has(navigation.startRoom)) errors.push(`Sala inicial inexistente: ${navigation.startRoom}`);
  for (const mapId of mapById.keys()) {
    if (!roomIds.has(mapId)) errors.push(`Mapa sem sala na navegacao: ${mapId}`);
  }
  for (const roomId of roomIds) {
    const room = navigation.rooms[roomId];
    const map = mapById.get(roomId);
    if (!map) {
      errors.push(`Sala referencia mapa inexistente: ${roomId}`);
      continue;
    }
    if (!room.corridor || !navigation.corridors?.[room.corridor]?.includes(roomId)) {
      errors.push(`Sala ${roomId} nao pertence ao corredor declarado.`);
    }
    if (!sectors.sectors?.[room.sector]) errors.push(`Setor desconhecido em ${roomId}: ${room.sector}`);
    const spawnEntry = map.spawn?.entry;
    if (!spawnEntry || !Number.isFinite(spawnEntry.x) || !Number.isFinite(spawnEntry.y)) {
      errors.push(`Ponto spawn.entry ausente/invalido em ${roomId}.`);
    } else if (spawnEntry.x < PLAYER_COLLISION_RADIUS || spawnEntry.y < PLAYER_COLLISION_RADIUS
      || spawnEntry.x > map.width - PLAYER_COLLISION_RADIUS || spawnEntry.y > map.height - PLAYER_COLLISION_RADIUS
      || [...(map.collisions || []), ...(map.objects || []).filter(object => object.solid)]
        .some(rect => circleOverlapsRect(spawnEntry.x, spawnEntry.y, PLAYER_COLLISION_RADIUS, rect))) {
      errors.push(`Ponto spawn.entry bloqueado em ${roomId}.`);
    }
    if (roomId === navigation.startRoom) {
      const startPoints = [map.spawn?.start?.player1, map.spawn?.start?.player2];
      if (startPoints.some(point => !point || !Number.isFinite(point.x) || !Number.isFinite(point.y))) {
        errors.push(`A sala inicial ${roomId} precisa de spawn.start para os dois jogadores.`);
      } else if (startPoints.some(point => point.x < PLAYER_COLLISION_RADIUS || point.y < PLAYER_COLLISION_RADIUS
        || point.x > map.width - PLAYER_COLLISION_RADIUS || point.y > map.height - PLAYER_COLLISION_RADIUS
        || [...(map.collisions || []), ...(map.objects || []).filter(object => object.solid)]
          .some(rect => circleOverlapsRect(point.x, point.y, PLAYER_COLLISION_RADIUS, rect)))) {
        errors.push(`Ponto spawn.start bloqueado em ${roomId}.`);
      }
    }
    for (const [label, point] of [['entrada', room.entry], ['conector', room.connector]]) {
      if (!point || !Number.isFinite(point.x) || !Number.isFinite(point.y)) {
        errors.push(`${label} ausente/invalido em ${roomId}.`);
        continue;
      }
      const width = point.w || 0;
      const height = point.h || 0;
      if (point.x < 0 || point.y < 0 || point.x + width > map.width || point.y + height > map.height) {
        errors.push(`${label} fora dos limites do mapa ${roomId}.`);
      }
    }
  }
  if (groupedRooms.length !== roomIds.size || new Set(groupedRooms).size !== roomIds.size
    || groupedRooms.some(roomId => !roomIds.has(roomId))) {
    errors.push('Cada sala deve pertencer a exatamente um dos corredores logicos.');
  }

  for (const connection of navigation.connections || []) {
    if (!connection.id || connectionIds.has(connection.id)) errors.push(`ID de conexao ausente/duplicado: ${connection.id || '(vazio)'}`);
    connectionIds.add(connection.id);
    if (!roomIds.has(connection.from) || !roomIds.has(connection.to) || connection.from === connection.to) {
      errors.push(`Conexao ${connection.id} referencia salas invalidas.`);
    }
    const requirements = connection.requirements || {};
    if (requirements.keyItem && !items.items?.[requirements.keyItem]) {
      errors.push(`Conexao ${connection.id} exige item inexistente: ${requirements.keyItem}`);
    }
    if (requirements.power && (!sectors.sectors?.[requirements.power.sector]
      || !['off', 'emergencia', 'auxiliar', 'principal'].includes(requirements.power.minimum))) {
      errors.push(`Requisito de energia invalido na conexao ${connection.id}.`);
    }
    if (requirements.flag && typeof requirements.flag !== 'string') {
      errors.push(`Flag invalida na conexao ${connection.id}.`);
    }
  }

  const obtainableKeys = Object.entries(items.items || {})
    .filter(([, item]) => item.category === 'key')
    .map(([id]) => id);
  const poweredContext = Object.fromEntries(Object.keys(sectors.sectors || {}).map(id => [id, 'principal']));
  const requiredFlags = Object.fromEntries((navigation.connections || [])
    .map(connection => connection.requirements?.flag)
    .filter(Boolean)
    .map(flag => [flag, true]));
  const allRequirementsSatisfied = reachableRooms(navigation, navigation.startRoom, {
    power: poweredContext,
    keyItems: obtainableKeys,
    flags: requiredFlags,
  });
  if (allRequirementsSatisfied.size !== roomIds.size) {
    errors.push(`Grafo desconexo mesmo com requisitos atendidos: ${[...roomIds].filter(id => !allRequirementsSatisfied.has(id)).join(', ')}`);
  }

  const bridge = navigation.connections?.find(connection => connection.from === 'ponte' || connection.to === 'ponte');
  if (bridge?.requirements?.flag && bridge?.requirements?.power) {
    const initialPower = Object.fromEntries(Object.entries(sectors.mapSectors || {}).map(([mapId, sectorId]) => [
      sectorId,
      sectors.sectors?.[sectorId]?.state || 'off',
    ]));
    const initiallyReachable = reachableRooms(navigation, navigation.startRoom, {
      power: initialPower,
      keyItems: obtainableKeys,
      flags: {},
    });
    if (initiallyReachable.has('ponte')) errors.push('A Ponte deveria continuar bloqueada sem sua flag de liberacao.');
  } else {
    errors.push('A conexao da Ponte precisa exigir flag e energia principal.');
  }
  return errors;
}

function readJson(file) {
  return JSON.parse(fs.readFileSync(path.join(root, file), 'utf8'));
}

function main() {
  const mapsDirectory = path.join(root, PATHS.maps);
  const maps = fs.readdirSync(mapsDirectory)
    .filter(file => /^mapa-(?!corredor-).+\.json$/.test(file))
    .map(file => JSON.parse(fs.readFileSync(path.join(mapsDirectory, file), 'utf8')));
  const errors = validateNavigation({
    navigation: readJson(path.join(PATHS.data, DATA_FILES.navigation)),
    maps,
    sectors: readJson(path.join(PATHS.data, DATA_FILES.sectors)),
    items: readJson(path.join(PATHS.data, DATA_FILES.items)),
  });
  if (errors.length) {
    console.error(`Falhas em nave.json: ${errors.length}`);
    for (const error of errors) console.error(`- ${error}`);
    process.exitCode = 1;
    return;
  }
  const nav = readJson(path.join(PATHS.data, DATA_FILES.navigation));
  console.log(`nave.json valido: ${Object.keys(nav.rooms).length} salas, ${nav.connections.length} conexoes; requisitos e alcance verificados.`);
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) main();
