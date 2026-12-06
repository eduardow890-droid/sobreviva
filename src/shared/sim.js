import {
  addInventoryItem, advanceManualDoor, checkDoorAccess, createNoise,
  createPowerGrid, powerState, readTerminal, removeInventoryItem,
  hasRequiredPower, sectorForMap, setPowerState, useInventoryItem,
  transferInventoryItem, transferKeyItem,
} from './orion-systems.mjs';
import { createFlashlightState, toggleFlashlight, updateFlashlight } from './orion-flashlight.mjs';
import { connectedDestinations } from './orion-navigation.mjs';
import { PLAYER_COLLISION_RADIUS, circleOverlapsRect, pushSpeed } from './orion-simulation.mjs';
import { advanceObjectives, createObjectiveState, recordObjectiveRoom } from './objectives.mjs';
import { activateTimedPuzzle } from './orion-puzzles.mjs';

const clone = value => JSON.parse(JSON.stringify(value));
const clamp = (value, min, max) => Math.max(min, Math.min(max, value));
const center = object => ({ x: object.x + object.w / 2, y: object.y + object.h / 2 });
const inRange = (actor, object, range = 52) => {
  const point = center(object);
  return Math.hypot(actor.x - point.x, actor.y - point.y) <= range;
};

function seedFor(id) {
  let seed = 2166136261;
  for (const char of String(id)) seed = Math.imul(seed ^ char.charCodeAt(0), 16777619);
  return seed >>> 0 || 1;
}

export function createState(maps, jogadores, {
  items = {}, sectors = {}, navigation = {}, events = {}, terminals = {}, objectives = {}, seed = 1,
} = {}) {
  const mapTable = Array.isArray(maps)
    ? Object.fromEntries(maps.map(map => [map.id, map]))
    : maps;
  const startRoom = navigation.startRoom || Object.keys(mapTable)[0];
  const players = {};
  for (const [index, player] of jogadores.entries()) {
    const id = String(player.id || `player${index + 1}`);
    const spawn = mapTable[startRoom]?.spawn?.start?.[`player${index + 1}`]
      || mapTable[startRoom]?.spawn?.start?.player
      || mapTable[startRoom]?.spawn?.player
      || { x: 100 + index * 32, y: 100 };
    players[id] = {
      id, name: String(player.name || `Jogador ${index + 1}`), connected: false,
      room: player.room || startRoom, x: Number(player.x ?? spawn.x), y: Number(player.y ?? spawn.y),
      radius: PLAYER_COLLISION_RADIUS, direction: 'down', health: 100, maxHealth: 100,
      inventory: [null, null, null, null], keyItems: [], equippedWeapon: 'punho',
      flashlight: createFlashlightState({ seed: seedFor(`${seed}:${id}`) }),
      hidden: false, downed: false, actionLatch: {}, manualDoor: null, command: {},
      noiseCooldowns: {}, lastEventOutputSequence: 0, lastMessageSequence: 0,
    };
  }
  const grid = createPowerGrid(sectors);
  const objectiveProgress = createObjectiveState(objectives);
  recordObjectiveRoom(objectiveProgress, startRoom);
  return {
    version: 1, time: 0, sequence: 0, startRoom, players,
    maps: clone(mapTable),
    world: Object.fromEntries(Object.entries(mapTable).map(([id, map]) => [
      id, { objects: clone(map.objects || []), readings: [] },
    ])),
    power: grid, flags: {}, objective: '', objectiveRoom: null, objectiveTarget: null,
    objectiveDescription: '', objectiveProgress, objectives: clone(objectives),
    events: clone(events), eventState: { elapsed: 0, queue: null, index: 0, wait: 0 },
    pendingTriggers: [],
    eventOutput: [], eventOutputSequence: 0, noise: [], items: clone(items), terminals: clone(terminals),
    navigation: clone(navigation), seed: Number(seed) >>> 0,
    messages: [], messageSequence: 0, inputLocked: false,
  };
}

function currentMap(state, player) {
  return state.maps[player.room];
}

function objectiveFacts(state) {
  const rooms = Object.fromEntries(Object.entries(state.world).map(([id, room]) => [
    id, room.objects || [],
  ]));
  for (const [id, map] of Object.entries(state.maps)) {
    rooms[id] ||= map.objects || [];
  }
  const readTerminals = Object.values(state.world)
    .flatMap(room => room.readings || []);
  const openDoors = Object.values(rooms).flat()
    .filter(object => object.state === 'open' || object.open)
    .map(object => object.id);
  return {
    items: [...new Set(Object.values(state.players).flatMap(player =>
      [...(player.inventory || []), ...(player.keyItems || [])].filter(Boolean)))],
    openDoors,
    readTerminals,
    power: state.power.states,
    visitedRooms: state.objectiveProgress.visitedRooms,
    flags: state.flags,
  };
}

function updateObjectives(state, dt = 0) {
  const result = advanceObjectives(state.objectives, state.objectiveProgress, objectiveFacts(state), dt);
  state.objective = result.current?.title || '';
  state.objectiveDescription = result.current?.description || '';
  state.objectiveRoom = result.current?.target?.room || null;
  state.objectiveTarget = result.current?.target?.object || null;
  if (result.chapter1Complete) state.flags.chapter1Complete = true;
}

function emitEventOutput(state, output) {
  state.eventOutputSequence += 1;
  state.eventOutput.push({ ...output, sequence: state.eventOutputSequence });
  if (state.eventOutput.length > 128) state.eventOutput.shift();
}

function emitMessage(state, message) {
  state.messageSequence += 1;
  state.messages.push({ ...message, sequence: state.messageSequence });
  if (state.messages.length > 128) state.messages.shift();
}

function applyPuzzleEffects(state, effects, playerId) {
  for (const [sector, nextState] of Object.entries(effects.power || {})) {
    const result = setPowerState(state.power, sector, nextState);
    state.power = result.grid;
    if (!result.ok) emitMessage(state, { playerId, text: result.message });
  }
  Object.assign(state.flags, effects.flags || {});
}

function solidRects(state, player, except = null) {
  return [
    ...(currentMap(state, player)?.collisions || []),
    ...(state.world[player.room]?.objects || [])
      .filter(object => object.solid && object.id !== except
        && !(object.type === 'door' && object.state === 'open')
        && !(object.open && object.interaction === 'open'))
      .map(object => ({ x: object.x, y: object.y, w: object.w, h: object.h })),
    ...Object.values(state.players)
      .filter(other => other.connected && other.id !== player.id && other.room === player.room)
      .map(other => ({ x: other.x - other.radius, y: other.y - other.radius, w: other.radius * 2, h: other.radius * 2 })),
  ];
}

function blocked(state, player, x, y, except = null) {
  return solidRects(state, player, except)
    .some(rect => circleOverlapsRect(x, y, player.radius, rect));
}

function push(state, player, object, command, dt) {
  const map = currentMap(state, player);
  const weight = Math.max(0, Number(object.weight) || 1);
  const speed = pushSpeed(weight);
  const dx = clamp(Number(command.x) || 0, -1, 1) * speed * dt;
  const dy = clamp(Number(command.y) || 0, -1, 1) * speed * dt;
  const nx = object.x + dx;
  const ny = object.y + dy;
  const collision = [...(map.collisions || []), ...(state.world[player.room]?.objects || [])
    .filter(other => other !== object && other.solid && other.state !== 'open')
    .map(other => ({ x: other.x, y: other.y, w: other.w, h: other.h }))];
  if (collision.some(rect => nx < rect.x + rect.w && nx + object.w > rect.x
    && ny < rect.y + rect.h && ny + object.h > rect.y)) return false;
  object.x = nx;
  object.y = ny;
  player.x += dx;
  player.y += dy;
  return true;
}

function emitNoise(state, player, source, intensity = 1, details = {}) {
  const cooldown = player.noiseCooldowns[source] || 0;
  if (source === 'run' && cooldown > 0) return;
  const noise = createNoise(source, player, intensity);
  if (noise) state.noise.push({ ...noise, room: player.room, ...details });
  if (source === 'run') player.noiseCooldowns[source] = 0.65;
}

function interact(state, player, command) {
  const objects = state.world[player.room]?.objects || [];
  const target = objects
    .filter(object => inRange(player, object))
    .sort((a, b) => Math.hypot(player.x - center(a).x, player.y - center(a).y)
      - Math.hypot(player.x - center(b).x, player.y - center(b).y))[0];
  if (!target) return;
  const puzzle = activateTimedPuzzle(objects, player, target, state.time, 'cooperative');
  if (puzzle.handled) {
    if (puzzle.message) emitMessage(state, { playerId: player.id, text: puzzle.message });
    if (puzzle.complete) applyPuzzleEffects(state, puzzle.effects, player.id);
    return;
  }
  if (target.powerAction) {
    const action = target.powerAction;
    if (action.keyItem && !player.keyItems.includes(action.keyItem)) {
      emitMessage(state, { playerId: player.id, text: `${action.keyItem} necessário.` });
      return;
    }
    const changes = action.states || { [action.sector]: action.state };
    for (const [sector, nextState] of Object.entries(changes)) {
      const result = setPowerState(state.power, sector, nextState);
      state.power = result.grid;
      if (!result.ok) emitMessage(state, { playerId: player.id, text: result.message });
    }
    Object.assign(state.flags, action.flags || {});
    return;
  }
  if (target.itemPickup && target.loot?.length) {
    const item = target.loot[0];
    const definition = state.items.items?.[item] || {};
    const result = definition.category === 'key'
      ? { ok: true, inventory: player.inventory, message: '' }
      : addInventoryItem(player.inventory, item);
    if (!result.ok) {
      emitMessage(state, { playerId: player.id, text: result.message });
      return;
    }
    if (definition.category === 'key') player.keyItems.push(item);
    else player.inventory = result.inventory;
    target.loot.shift();
    target.itemPickup = target.loot.length > 0;
    emitNoise(state, player, 'pickup', 1);
    return;
  }
  if (target.interaction === 'push' && target.movable) {
    player.pushing = target.id;
    return;
  }
  if (target.interaction === 'open') {
    target.open = !target.open;
    target.sprite = target.open
      ? (target.spriteOpen || target.sprite)
      : (target.spriteClosed || target.sprite);
    if (target.loot?.length) {
      const item = target.loot[0];
      const definition = state.items.items?.[item] || {};
      let collected = false;
      if (definition.category === 'key') {
        if (!player.keyItems.includes(item)) player.keyItems.push(item);
        collected = true;
      } else {
        const result = addInventoryItem(player.inventory, item);
        if (!result.ok) emitMessage(state, { playerId: player.id, text: result.message });
        else {
          player.inventory = result.inventory;
          collected = true;
        }
      }
      if (collected) target.loot.shift();
    }
    emitNoise(state, player, 'door', 1);
    return;
  }
  if (target.interaction === 'door' || target.type === 'door') {
  const door = target.door?.cooperative
    ? { ...target.door, ...target.door.cooperative }
    : target.door;
  const sector = door?.powerSector || sectorForMap(state.power, player.room);
  const nearbyPlayers = Object.values(state.players).filter(candidate =>
    candidate.connected && candidate.room === player.room
    && Math.hypot(candidate.x - center(target).x, candidate.y - center(target).y) <= 72).length;
  const access = checkDoorAccess(door, {
      keyItems: player.keyItems,
      code: command.code || '',
      power: powerState(state.power, sector),
    nearbyPlayers,
      buttonActivated: !!target.buttonActivated,
      manualComplete: !!command.manualComplete,
    });
    if (!access.allowed) {
      emitMessage(state, { playerId: player.id, text: access.message });
      return;
    }
    target.state = target.state === 'open' ? 'closed' : 'open';
    target.sprite = target.state === 'open'
      ? (target.spriteOpen || 'porta-aberta')
      : (target.spriteClosed || target.sprite || 'porta-fechada');
    emitNoise(state, player, 'door', 1);
    return;
  }
  if (target.interaction === 'button') {
    const linked = objects.find(object => object.id === target.target);
    if (!linked) {
      emitMessage(state, { playerId: player.id, text: 'Painel sem resposta.' });
      return;
    }
    const door = linked.door?.cooperative
      ? { ...linked.door, ...linked.door.cooperative }
      : linked.door;
    const sector = door?.powerSector || sectorForMap(state.power, player.room);
    const nearbyPlayers = Object.values(state.players).filter(candidate =>
      candidate.connected && candidate.room === player.room
      && Math.hypot(candidate.x - center(linked).x, candidate.y - center(linked).y) <= 72).length;
    const access = checkDoorAccess(door, {
      keyItems: player.keyItems,
      code: command.code || '',
      power: powerState(state.power, sector),
      nearbyPlayers,
      buttonActivated: true,
    });
    if (!access.allowed) {
      emitMessage(state, { playerId: player.id, text: access.message });
      return;
    }
    target.buttonActivated = true;
    linked.state = 'open';
    linked.sprite = linked.spriteOpen || 'porta-aberta';
    return;
  }
  if (target.interaction === 'use') {
    const result = readTerminal(state.terminals, target.id, target.sprite,
      state.world[player.room].readings);
    if (result.ok) {
      const sector = result.record.powerSector || sectorForMap(state.power, player.room);
      const currentPower = powerState(state.power, sector);
      if (!hasRequiredPower(currentPower, result.record.minimumPower || 'auxiliar')) {
        emitMessage(state, {
          playerId: player.id,
          text: `Terminal sem energia suficiente (necessária: ${result.record.minimumPower || 'auxiliar'}).`,
        });
        return;
      }
      state.world[player.room].readings = result.readIds;
      emitMessage(state, { playerId: player.id, terminal: result.record });
      if (result.record.radio && !result.alreadyRead) {
        emitEventOutput(state, {
          type: 'radio',
          speaker: result.record.radio.speaker || 'ORION-IA',
          text: result.record.radio.text || '',
        });
      }
    } else if (target.loot?.length) {
      const item = target.loot.shift();
      player.keyItems.push(item);
    } else {
      emitMessage(state, { playerId: player.id, text: result.message });
    }
  }
}

function applyIntent(state, player, intent) {
  if (!intent || typeof intent !== 'object') return;
  if (intent.type === 'drop' && Number.isInteger(intent.slot)) {
    const result = removeInventoryItem(player.inventory, intent.slot);
    if (!result.ok) return;
    player.inventory = result.inventory;
    const id = `drop-${state.sequence}-${player.id}`;
    state.world[player.room].objects.push({
      id, x: player.x, y: player.y, w: 18, h: 18, solid: false,
      itemPickup: true, loot: [result.item], sprite: 'item',
    });
  } else if (intent.type === 'use' && Number.isInteger(intent.slot)) {
    const result = useInventoryItem(player.inventory, intent.slot, player, state.items.items || {});
    if (result.ok) {
      player.inventory = result.inventory;
      Object.assign(player, result.actor);
    } else emitMessage(state, { playerId: player.id, text: result.message });
  } else if (intent.type === 'power') {
    const result = setPowerState(state.power, intent.sector, intent.state);
    state.power = result.grid;
    if (!result.ok) emitMessage(state, { playerId: player.id, text: result.message });
  } else if (intent.type === 'transfer' || intent.type === 'transfer-key') {
    const partner = Object.values(state.players).find(candidate =>
      candidate.connected && candidate.id !== player.id && candidate.room === player.room
      && Math.hypot(candidate.x - player.x, candidate.y - player.y) <= 72);
    if (!partner) {
      emitMessage(state, { playerId: player.id, text: 'Parceiro precisa estar próximo.' });
      return;
    }
    if (intent.type === 'transfer') {
      const result = transferInventoryItem(player.inventory, partner.inventory, Number(intent.slot));
      if (result.ok) {
        player.inventory = result.from;
        partner.inventory = result.to;
      } else emitMessage(state, { playerId: player.id, text: result.message });
    } else {
      const result = transferKeyItem(player.keyItems, partner.keyItems, String(intent.itemId || ''));
      if (result.ok) {
        player.keyItems = result.from;
        partner.keyItems = result.to;
      } else emitMessage(state, { playerId: player.id, text: 'Item-chave indisponível.' });
    }
  }
}

function advanceEvents(state, dt) {
  const runtime = state.eventState;
  runtime.elapsed += dt;
  if (!runtime.queue) {
    const pending = state.pendingTriggers.shift();
    const event = pending
      ? state.events.events?.find(candidate => {
        const trigger = candidate.trigger || {};
        return (trigger.type === pending.type || (pending.type === 'ruido' && trigger.type === 'onNoise'))
          && (!trigger.room || trigger.room === pending.payload.room)
          && (!trigger.source || trigger.source === pending.payload.source)
          && Number(pending.payload.radius || 0) >= Number(trigger.minimumRadius || 0)
          && (!candidate.once || !state.flags[`event:${candidate.id}`]);
      })
      : state.events.events?.find(candidate => candidate.trigger?.type === 'onStart'
        && !state.flags[`event:${candidate.id}`]);
    if (event) {
      runtime.queue = event;
      runtime.index = 0;
      if (event.once) state.flags[`event:${event.id}`] = true;
    }
  }
  if (runtime.wait > 0) {
    runtime.wait = Math.max(0, runtime.wait - dt);
    if (runtime.wait === 0 && runtime.queue?.steps?.[runtime.index - 1]?.type === 'pa'
      && runtime.queue.steps[runtime.index]?.type !== 'pa') state.inputLocked = false;
    return;
  }
  const step = runtime.queue?.steps?.[runtime.index];
  if (!step) {
    runtime.queue = null;
    runtime.index = 0;
    return;
  }
  switch (step.type) {
    case 'wait': runtime.wait = Math.max(0, Number(step.seconds) || 0); break;
    case 'pa':
    case 'dialog':
      emitEventOutput(state, { type: step.type, speaker: step.speaker || '', text: step.text || '' });
      if (step.type === 'pa') state.inputLocked = true;
      runtime.wait = Math.max(0, Number(step.duration) || Math.max(1.5, (step.text || '').length / 15));
      break;
    case 'thought':
      emitEventOutput(state, { type: 'thought', text: step.text || '' });
      runtime.wait = Math.max(0, Number(step.duration) || Math.max(1, (step.text || '').length / 22));
      break;
    case 'lockInput': state.inputLocked = true; break;
    case 'unlockInput': state.inputLocked = false; break;
    case 'power': {
      const result = setPowerState(state.power, step.sector, step.state);
      state.power = result.grid;
      break;
    }
    case 'flag': state.flags[step.name] = step.value ?? true; break;
    case 'objective': state.objective = step.text || ''; state.objectiveRoom = step.targetRoom || null; break;
    case 'flashlight':
      for (const player of Object.values(state.players)) {
        player.flashlight.instability = clamp(Number(step.instability) || 0, 0, 1);
        player.flashlight.forceFailurePending = !!step.forceFailure;
      }
      break;
    case 'doorState': {
      const object = Object.values(state.world).flatMap(room => room.objects)
        .find(candidate => candidate.id === step.id);
      if (object) object.state = step.state;
      break;
    }
    default: emitEventOutput(state, { type: 'event', step: clone(step) });
  }
  runtime.index += 1;
  if (runtime.wait === 0 && runtime.queue && runtime.index >= runtime.queue.steps.length) {
    runtime.queue = null;
    runtime.index = 0;
  }
}

export function step(state, commands, dt) {
  const delta = clamp(Number(dt) || 0, 0, 1 / 15);
  state.time += delta;
  state.sequence += 1;
  state.noise = [];
  const playerValues = Object.values(state.players);
  for (const player of playerValues) {
    const received = commands[player.id] || {};
    const command = state.inputLocked ? {
      ...received, x: 0, y: 0, interact: false, attack: false,
      flashlight: false, hide: false, throw: false, travel: null, intents: [],
    } : received;
    for (const [source, remaining] of Object.entries(player.noiseCooldowns || {})) {
      player.noiseCooldowns[source] = Math.max(0, remaining - delta);
    }
    player.command = command;
    if (!player.connected) continue;
    const map = currentMap(state, player);
    if (!map || state.paused) continue;
    const x = state.inputLocked ? 0 : clamp(Number(command.x) || 0, -1, 1);
    const y = state.inputLocked ? 0 : clamp(Number(command.y) || 0, -1, 1);
    const length = Math.hypot(x, y) || 1;
    const speed = command.run ? 112 : command.crouch ? 42 : 72;
    const dx = x / length * speed * delta;
    const dy = y / length * speed * delta;
    player.moving = !!(x || y);
    player.running = !!command.run && player.moving;
    if (player.moving) {
      player.direction = Math.abs(x) > Math.abs(y)
        ? (x < 0 ? 'left' : 'right')
        : (y < 0 ? 'up' : 'down');
      if (!blocked(state, player, player.x + dx, player.y)) player.x += dx;
      if (!blocked(state, player, player.x, player.y + dy)) player.y += dy;
      player.x = clamp(player.x, player.radius + 8, map.width - player.radius - 8);
      player.y = clamp(player.y, player.radius + 8, map.height - player.radius - 8);
      if (command.run) emitNoise(state, player, 'run', 1);
    }
    if (command.flashlight && !player.actionLatch.flashlight) {
      player.flashlight = toggleFlashlight(player.flashlight);
    }
    if (command.interact && !state.inputLocked) {
      const manual = state.world[player.room].objects.find(object =>
        object.door?.kind === 'manual' && inRange(player, object));
      if (manual) {
        const progress = advanceManualDoor(manual.door,
          player.manualDoor?.id === manual.id ? player.manualDoor.progress : 0, delta, true);
        player.manualDoor = { id: manual.id, progress: progress.progress };
        if (progress.complete) {
          interact(state, player, { ...command, manualComplete: true });
          player.manualDoor = null;
        }
        player.actionLatch.interact = true;
      } else {
        const pushTarget = state.world[player.room].objects.find(object =>
          object.id === player.pushing && object.movable);
        if (pushTarget) {
          if (!push(state, player, pushTarget, command, delta)) player.pushing = null;
        } else if (!player.actionLatch.interact) interact(state, player, command);
      }
    } else {
      player.pushing = null;
      player.manualDoor = null;
    }
    if (!command.attack) player.actionLatch.attack = false;
    if (command.attack && !player.actionLatch.attack) {
      player.attack = true;
      player.actionLatch.attack = true;
    } else player.attack = false;
    player.actionLatch.interact = !!command.interact;
    player.actionLatch.flashlight = !!command.flashlight;
    if (command.throw && !player.actionLatch.throw) {
      const slot = player.inventory.findIndex(Boolean);
      if (slot >= 0) applyIntent(state, player, { type: 'drop', slot });
      emitNoise(state, player, 'throw', 1);
    }
    player.actionLatch.throw = !!command.throw;
    for (const intent of command.intents || []) applyIntent(state, player, intent);
    const flashlightResult = updateFlashlight(player.flashlight, delta, {
      instability: player.flashlight.instability || 0,
      forceFailure: !!player.flashlight.forceFailurePending,
    });
    player.flashlight = flashlightResult.state;
    if (flashlightResult.failed) emitMessage(state, { playerId: player.id, type: 'flashlightFailure' });
    player.flashlight.forceFailurePending = false;
    const connector = state.navigation.rooms?.[player.room]?.connector;
    if (connector && player.x >= connector.x && player.x <= connector.x + connector.w
      && player.y >= connector.y && player.y <= connector.y + connector.h) {
      player.destinations = connectedDestinations(state.navigation, player.room, {
        power: state.power.states, flags: state.flags, keyItems: player.keyItems,
      });
    } else player.destinations = [];
    if (command.travel) {
      const destination = player.destinations.find(route => route.id === command.travel && route.allowed);
      const entry = state.navigation.rooms?.[destination?.id]?.entry;
      if (destination && entry && state.maps[destination.id]) {
        player.room = destination.id;
        recordObjectiveRoom(state.objectiveProgress, destination.id);
        player.x = entry.x;
        player.y = entry.y;
        player.pushing = null;
        player.destinations = [];
      }
    }
  }
  for (const noise of state.noise) {
    if (state.pendingTriggers.length >= 32) break;
    state.pendingTriggers.push({
      type: 'ruido',
      payload: { room: noise.room, source: noise.source, radius: noise.radius, position: noise.position },
    });
  }
  advanceEvents(state, delta);
  updateObjectives(state, delta);
  return state;
}

export function snapshot(state, playerId) {
  const player = state.players[playerId];
  const peers = Object.values(state.players).filter(candidate => candidate.id !== playerId);
  const eventOutput = state.eventOutput.filter(output =>
    output.sequence > (player?.lastEventOutputSequence || 0));
  if (player && eventOutput.length) player.lastEventOutputSequence = eventOutput.at(-1).sequence;
  const messages = state.messages.filter(message =>
    message.sequence > (player?.lastMessageSequence || 0));
  if (player && messages.length) player.lastMessageSequence = messages.at(-1).sequence;
  return {
    type: 'snapshot', sequence: state.sequence, paused: !!state.paused,
    inputLocked: !!state.inputLocked,
    playerId, room: player?.room || null, player: clone(player || null),
    players: clone(Object.values(state.players)),
    mapId: player?.room || null,
    objects: player ? clone(state.world[player.room]?.objects || []) : [],
    power: clone(state.power.states), flags: clone(state.flags),
    objective: state.objective, objectiveRoom: state.objectiveRoom,
    objectiveTarget: state.objectiveTarget,
    objectiveDescription: state.objectiveDescription,
    objectiveProgress: clone(state.objectiveProgress),
    destinations: clone(player?.destinations || []), partner: clone(peers[0] || null),
    messages: clone(messages), eventOutput: clone(eventOutput),
  };
}
