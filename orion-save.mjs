export const SAVE_FORMAT_VERSION = 1;

function clone(value) {
  return value == null ? value : JSON.parse(JSON.stringify(value));
}

function emptyWorld() {
  return { rooms: {}, dropCounter: 0 };
}

function normalizePlayer(player = {}) {
  return {
    ...clone(player),
    inventory: Array.from({ length: 4 }, (_, index) => player.inventory?.[index] ?? null),
    keyItems: Array.isArray(player.keyItems) ? [...player.keyItems] : [],
  };
}

export function createSaveSnapshot({
  room,
  players = [],
  power = {},
  flags = {},
  objective = '',
  objectiveRoom = null,
  readings = {},
  world = emptyWorld(),
}) {
  return {
    version: SAVE_FORMAT_VERSION,
    room,
    players: players.map(normalizePlayer),
    power: clone(power),
    flags: clone(flags),
    objective,
    objectiveRoom,
    readings: clone(readings),
    world: clone(world),
  };
}

export function migrateSave(input) {
  let source = input;
  if (typeof input === 'string') {
    try {
      source = JSON.parse(input);
    } catch {
      return { ok: false, reason: 'invalid-json', message: 'Save corrompido; inicie uma nova partida.' };
    }
  }
  if (!source || typeof source !== 'object' || Array.isArray(source)) {
    return { ok: false, reason: 'invalid-shape', message: 'Formato de save invalido; inicie uma nova partida.' };
  }

  const version = Number(source.version) || 0;
  if (version > SAVE_FORMAT_VERSION) {
    return { ok: false, reason: 'newer-version', message: 'Save criado por uma versao mais nova do jogo.' };
  }
  if (version < 0) {
    return { ok: false, reason: 'invalid-version', message: 'Versao do save invalida.' };
  }
  if (typeof source.room !== 'string' || !source.room) {
    return { ok: false, reason: 'missing-room', message: 'Save sem sala atual; inicie uma nova partida.' };
  }

  const players = Array.isArray(source.players)
    ? source.players.slice(0, 2).map(normalizePlayer)
    : [];
  const world = source.world && typeof source.world === 'object'
    ? {
      rooms: source.world.rooms && typeof source.world.rooms === 'object' ? clone(source.world.rooms) : {},
      dropCounter: Math.max(0, Number(source.world.dropCounter) || 0),
    }
    : emptyWorld();

  return {
    ok: true,
    migrated: version !== SAVE_FORMAT_VERSION,
    save: {
      version: SAVE_FORMAT_VERSION,
      room: source.room,
      players,
      power: source.power && typeof source.power === 'object' ? clone(source.power) : {},
      flags: source.flags && typeof source.flags === 'object' ? clone(source.flags) : {},
      objective: typeof source.objective === 'string' ? source.objective : '',
      objectiveRoom: typeof source.objectiveRoom === 'string' ? source.objectiveRoom : null,
      readings: source.readings && typeof source.readings === 'object' ? clone(source.readings) : {},
      world,
    },
  };
}

export function snapshotRoomWorld(map, zombies = [], dropCounter = 0) {
  return {
    objects: clone(map.objects || []),
    zombies: clone(zombies),
    dropCounter: Math.max(0, Number(dropCounter) || 0),
  };
}

export function restoreRoomWorld(map, snapshot) {
  if (!snapshot || !Array.isArray(snapshot.objects)) {
    return { ...map, objects: clone(map.objects || []) };
  }
  return {
    ...map,
    objects: clone(snapshot.objects),
  };
}
