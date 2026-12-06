const DEFAULT_THRESHOLDS = Object.freeze({
  investigate: 0.35,
  pursue: 0.8,
  memorySeconds: 7,
  alertDecayPerSecond: 0.08,
});

function distance(a, b) {
  return Math.hypot(a.x - b.x, a.y - b.y);
}

const DIRECTION_VECTORS = Object.freeze({
  up: [0, -1],
  down: [0, 1],
  left: [-1, 0],
  right: [1, 0],
});

function hashSeed(value) {
  let hash = 2166136261;
  for (const character of String(value)) hash = Math.imul(hash ^ character.charCodeAt(0), 16777619);
  return hash >>> 0 || 1;
}

export function createEnemy(spawn, definition, roomId = '') {
  const type = definition.types[spawn.type];
  if (!type) throw new Error(`Tipo de infectado desconhecido: ${spawn.type}`);
  const initialState = spawn.initialState || (spawn.type === 'adormecido' ? 'dormindo' : 'patrulha');
  return {
    id: spawn.id,
    type: spawn.type,
    x: spawn.x,
    y: spawn.y,
    radius: Math.max(8, Math.round(12 * type.scale)),
    scale: type.scale,
    variant: type.variant,
    speed: Number(spawn.speed) || null,
    health: type.health,
    maxHealth: type.health,
    direction: 'down',
    state: initialState,
    initialState,
    alert: 0,
    targetId: null,
    lastKnown: null,
    memory: 0,
    attackTimer: 0,
    attackTime: 0,
    stunTime: 0,
    hitFlash: 0,
    riseTime: 0,
    emergeTime: 0,
    screamTime: 0,
    patrol: Array.isArray(spawn.patrol) ? spawn.patrol.map(point => ({ ...point })) : [],
    patrolIndex: 0,
    path: [],
    pathIndex: 0,
    pathTimer: 0,
    moving: false,
    dead: initialState === 'morto',
    hidden: initialState === 'oculto',
    sleeping: initialState === 'dormindo',
    variantSeed: hashSeed(`${roomId}:${spawn.id}`),
    rng: hashSeed(`${spawn.id}:${roomId}:rng`),
    screamed: false,
    investigateObjectId: null,
  };
}

export function lineOfSight(from, to, obstacles = []) {
  const dx = to.x - from.x;
  const dy = to.y - from.y;
  const steps = Math.ceil(Math.hypot(dx, dy) / 8);
  for (let index = 1; index < steps; index += 1) {
    const x = from.x + dx * index / steps;
    const y = from.y + dy * index / steps;
    if (obstacles.some(rect => x >= rect.x && x <= rect.x + rect.w && y >= rect.y && y <= rect.y + rect.h)) return false;
  }
  return true;
}

function canSee(enemy, player, type, obstacles) {
  if (player.downed || player.hidden) return false;
  const dx = player.x - enemy.x;
  const dy = player.y - enemy.y;
  const length = Math.hypot(dx, dy);
  if (length > type.visionRadius) return false;
  if (length > 0) {
    const [vx, vy] = DIRECTION_VECTORS[enemy.direction] || DIRECTION_VECTORS.down;
    const dot = (dx * vx + dy * vy) / length;
    if (dot < Math.cos(type.visionAngle * Math.PI / 360)) return false;
  }
  return lineOfSight(enemy, player, obstacles);
}

function wake(enemy) {
  if (enemy.state === 'oculto') {
    enemy.state = 'investigar';
    enemy.hidden = false;
    enemy.emergeTime = 0.55;
    enemy.action = 'crawl';
  } else if (enemy.state === 'dormindo') {
    enemy.state = 'investigar';
    enemy.sleeping = false;
    enemy.riseTime = 0.9;
    enemy.action = 'death';
  }
}

export function applyNoise(enemy, noise, definition) {
  if (!enemy || enemy.dead || !noise || !Number.isFinite(noise.x) || !Number.isFinite(noise.y)) return enemy;
  const type = definition.types[enemy.type];
  const baseRadius = Number(noise.radius) || definition.hearing?.[noise.source] || 0;
  const effectiveRadius = baseRadius * (type?.hearingMultiplier || 1);
  const d = distance(enemy, noise);
  if (d > effectiveRadius || effectiveRadius <= 0) return enemy;
  const next = { ...enemy, patrol: enemy.patrol, path: [] };
  const wasHidden = next.state === 'oculto' || next.state === 'dormindo';
  if (wasHidden) wake(next);
  const thresholds = { ...DEFAULT_THRESHOLDS, ...definition.thresholds };
  const strength = Math.max(0, Math.min(1, (1 - d / effectiveRadius) * (noise.intensity || 1)));
  const noiseAlert = Math.min(1, 0.45 + strength * 0.55);
  next.alert = Math.max(next.alert || 0, wasHidden ? Math.min(noiseAlert, thresholds.pursue - 0.01) : noiseAlert);
  next.lastKnown = { x: noise.x, y: noise.y };
  next.memory = thresholds.memorySeconds;
  next.targetId = null;
  next.investigateObjectId = noise.objectId || null;
  if (next.state !== 'atordoado' && next.state !== 'atacar') next.state = next.alert >= thresholds.pursue ? 'perseguir' : 'investigar';
  return next;
}

export function applyLight(enemy, source, definition, dt = 0.1) {
  if (!enemy || enemy.dead || !source || Number(source.intensity) <= 0.3) return enemy;
  const type = definition.types[enemy.type];
  const effectiveRadius = (Number(source.radius) || 0) * Number(source.intensity) * (type?.lightSensitivity || 1);
  if (effectiveRadius <= 0 || distance(enemy, source) > effectiveRadius) return enemy;
  const next = { ...enemy };
  const thresholds = { ...DEFAULT_THRESHOLDS, ...definition.thresholds };
  if (next.state === 'oculto' || next.state === 'dormindo') wake(next);
  const strength = Math.max(0, Math.min(1, 1 - distance(enemy, source) / effectiveRadius));
  next.alert = Math.min(1, (next.alert || 0) + Math.max(0, dt) * (0.55 + strength * 0.25));
  next.lastKnown = { x: source.x, y: source.y };
  next.memory = thresholds.memorySeconds;
  if (next.state === 'patrulha' && next.alert >= thresholds.investigate) next.state = 'investigar';
  return next;
}

function chooseTarget(enemy, players, type, obstacles) {
  const living = players.filter(player => !player.downed && !player.hidden);
  const candidates = living.length ? living : players.filter(player => player.downed && !player.hidden);
  return candidates
    .filter(player => distance(enemy, player) <= type.visionRadius * 1.5)
    .map(player => {
      const d = distance(enemy, player);
      const visible = !player.downed && canSee(enemy, player, type, obstacles);
      const score = (visible ? 0.55 : 0)
        + (player.running ? 0.2 : 0)
        + Math.max(0, 1 - d / (type.visionRadius * 1.5)) * 0.25
        + Math.max(0, Math.min(0.1, Number(player.noiseLevel) || 0));
      return { player, visible, score };
    })
    .sort((a, b) => b.score - a.score)[0] || null;
}

export function updateEnemyAI(enemy, dt, context = {}) {
  if (!enemy) return { enemy, screamed: false };
  const type = context.definition?.types?.[enemy.type];
  if (!type) throw new Error(`Definicao ausente para infectado ${enemy.type}`);
  const next = { ...enemy, path: enemy.path || [] };
  const thresholds = { ...DEFAULT_THRESHOLDS, ...context.definition.thresholds };
  const delta = Math.max(0, Number(dt) || 0);
  const previousRiseTime = next.riseTime || 0;
  const previousEmergeTime = next.emergeTime || 0;
  next.hitFlash = Math.max(0, (next.hitFlash || 0) - delta);
  next.attackTimer = Math.max(0, (next.attackTimer || 0) - delta);
  next.attackTime = Math.max(0, (next.attackTime || 0) - delta);
  next.riseTime = Math.max(0, (next.riseTime || 0) - delta);
  next.emergeTime = Math.max(0, (next.emergeTime || 0) - delta);
  next.screamTime = Math.max(0, (next.screamTime || 0) - delta);
  if (previousRiseTime > 0 && next.riseTime === 0 && next.action === 'death') next.action = null;
  if (previousEmergeTime > 0 && next.emergeTime === 0 && next.action === 'crawl') next.action = null;

  if (next.dead || next.state === 'morto' || next.health <= 0) {
    next.dead = true;
    next.state = 'morto';
    next.moving = false;
    next.deathTime = Math.max(0, (next.deathTime || 0) - delta);
    next.deathClock = (next.deathClock || 0) + delta;
    return { enemy: next, screamed: false };
  }
  if (next.state === 'atordoado') {
    next.stunTime = Math.max(0, (next.stunTime || 0) - delta);
    if (next.stunTime <= 0) next.state = next.alert >= thresholds.investigate ? 'investigar' : 'patrulha';
    next.moving = false;
    return { enemy: next, screamed: false };
  }

  const obstacles = context.obstacles || [];
  const players = context.players || [];
  const target = chooseTarget(next, players, type, obstacles);
  let visibleTarget = target?.visible ? target.player : null;
  if (visibleTarget) {
    next.alert = Math.min(1, (next.alert || 0) + delta * 0.75);
    next.lastKnown = { x: visibleTarget.x, y: visibleTarget.y };
    next.targetId = visibleTarget.id || null;
    next.memory = thresholds.memorySeconds;
    next.investigateObjectId = null;
  } else {
    next.alert = Math.max(0, (next.alert || 0) - delta * thresholds.alertDecayPerSecond);
    next.memory = Math.max(0, (next.memory || 0) - delta);
  }

  if ((next.state === 'oculto' || next.state === 'dormindo')
    && players.some(player => !player.hidden && distance(next, player) <= 28)) {
    wake(next);
    const nearby = players.find(player => !player.hidden && distance(next, player) <= 28);
    next.lastKnown = nearby ? { x: nearby.x, y: nearby.y } : null;
    next.memory = thresholds.memorySeconds;
  }
  if (next.state === 'oculto' || next.state === 'dormindo') {
    next.moving = false;
    return { enemy: next, screamed: false };
  }

  let screamed = false;
  if (visibleTarget && next.alert >= thresholds.pursue) {
    next.state = 'perseguir';
    if (type.behaviors.includes('scream') && !next.screamed) {
      next.screamed = true;
      next.screamTime = 0.7;
      screamed = true;
    }
  } else if (next.alert >= thresholds.investigate && next.memory > 0) {
    next.state = next.alert >= thresholds.pursue ? 'perseguir' : 'investigar';
  } else if (next.memory <= 0) {
    next.state = next.patrol?.length ? 'patrulha' : 'patrulha';
    next.alert = Math.min(next.alert, thresholds.investigate - 0.01);
    next.targetId = null;
    next.investigateObjectId = null;
  }

  if (next.state === 'atacar') {
    if (!target || distance(next, target.player) > 36) next.state = visibleTarget ? 'perseguir' : 'investigar';
  }
  if (target && distance(next, target.player) <= 30
    && (visibleTarget || next.state === 'perseguir' || target.player.downed)) {
    next.state = 'atacar';
    next.moving = false;
  } else {
    next.moving = ['investigar', 'perseguir', 'patrulha'].includes(next.state);
  }
  return { enemy: next, screamed };
}

export function damageEnemy(enemy, amount, stunSeconds = 0.35) {
  if (!enemy || enemy.dead) return enemy;
  const health = Math.max(0, enemy.health - Math.max(0, amount));
  if (health === 0) {
    return {
      ...enemy, health, dead: true, state: 'morto', moving: false, stunned: false,
      deathTime: 0.9, deathClock: 0, path: [],
    };
  }
  return {
    ...enemy, health, state: 'atordoado', stunTime: Math.max(0, stunSeconds),
    hitFlash: 0.3, moving: false, path: [],
  };
}

export function enemiesFromSpawns(roomId, spawns, definitions, playerCount = 1) {
  const roomSpawns = spawns.rooms?.[roomId] || [];
  const scaling = definitions.playerScaling || {};
  const additionalPlayers = Math.max(0, Math.floor(playerCount) - (scaling.basePlayers || 1));
  const count = Math.min(
    roomSpawns.length,
    scaling.maximumPerRoom || roomSpawns.length,
    (scaling.basePlayers || 1) + additionalPlayers * (scaling.additionalEnemiesPerPlayer || 0),
  );
  return roomSpawns.slice(0, count).map(spawn => createEnemy(spawn, definitions, roomId));
}
