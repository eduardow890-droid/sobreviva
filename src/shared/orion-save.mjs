export const SAVE_FORMAT_VERSION = 3;

function clone(value) {
  return value == null ? value : JSON.parse(JSON.stringify(value));
}

function emptyWorld() {
  return { rooms: {}, dropCounter: 0 };
}

function normalizePlayer(player = {}) {
  const downed = !!player.downed || Number(player.health) <= 0;
  const bleedRemaining = player.bleedRemaining == null
    ? (downed ? 30 : 0)
    : Math.max(0, Number(player.bleedRemaining) || 0);
  return {
    ...clone(player),
    inventory: Array.from({ length: 4 }, (_, index) => player.inventory?.[index] ?? null),
    keyItems: Array.isArray(player.keyItems) ? [...player.keyItems] : [],
    equippedWeapon: typeof player.equippedWeapon === 'string' ? player.equippedWeapon : 'punho',
    downed,
    bleedRemaining,
    hidden: !!player.hidden,
    hidingObjectId: player.hidingObjectId || null,
  };
}

function normalizeEnemy(enemy, index, roomId) {
  const dead = !!enemy.dead || enemy.health <= 0 || enemy.state === 'morto';
  return {
    ...clone(enemy),
    id: enemy.id || `legacy-${roomId}-${index + 1}`,
    type: enemy.type || 'comum',
    maxHealth: Math.max(1, Number(enemy.maxHealth) || Number(enemy.health) || 100),
    state: dead ? 'morto' : enemy.state || 'patrulha',
    alert: Math.max(0, Math.min(1, Number(enemy.alert) || 0)),
    targetId: enemy.targetId || null,
    lastKnown: enemy.lastKnown && typeof enemy.lastKnown === 'object' ? clone(enemy.lastKnown) : null,
    memory: Math.max(0, Number(enemy.memory) || 0),
    path: Array.isArray(enemy.path) ? clone(enemy.path) : [],
    pathIndex: Math.max(0, Number(enemy.pathIndex) || 0),
    pathTimer: Math.max(0, Number(enemy.pathTimer) || 0),
    dead,
  };
}

function normalizeWorld(source) {
  const rooms = source?.rooms && typeof source.rooms === 'object' ? clone(source.rooms) : {};
  for (const [roomId, snapshot] of Object.entries(rooms)) {
    if (!snapshot || typeof snapshot !== 'object') continue;
    snapshot.zombies = Array.isArray(snapshot.zombies)
      ? snapshot.zombies.map((enemy, index) => normalizeEnemy(enemy, index, roomId))
      : [];
  }
  return {
    rooms,
    dropCounter: Math.max(0, Number(source?.dropCounter) || 0),
  };
}

export function createSaveSnapshot({
  room,
  players = [],
  power = {},
  flags = {},
  objective = '',
  objectiveRoom = null,
  objectiveProgress = {},
  time = 0,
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
    objectiveProgress: clone(objectiveProgress),
    time: Math.max(0, Number(time) || 0),
    readings: clone(readings),
    world: clone(world),
  };
}

export function migrateSave(input, { maxPlayers = 2 } = {}) {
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
    ? source.players.slice(0, Math.max(1, Number(maxPlayers) || 1)).map(normalizePlayer)
    : [];
  const world = source.world && typeof source.world === 'object'
    ? normalizeWorld(source.world)
    : emptyWorld();

  return {
    ok: true,
    migrated: version !== SAVE_FORMAT_VERSION
      || (Array.isArray(source.players) && source.players.length > players.length),
    save: {
      version: SAVE_FORMAT_VERSION,
      room: source.room,
      players,
      power: source.power && typeof source.power === 'object' ? clone(source.power) : {},
      flags: source.flags && typeof source.flags === 'object' ? clone(source.flags) : {},
      objective: typeof source.objective === 'string' ? source.objective : '',
      objectiveRoom: typeof source.objectiveRoom === 'string' ? source.objectiveRoom : null,
      objectiveProgress: source.objectiveProgress && typeof source.objectiveProgress === 'object'
        ? clone(source.objectiveProgress) : {},
      time: Math.max(0, Number(source.time) || 0),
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
