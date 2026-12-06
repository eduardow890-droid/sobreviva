import { createFlashlightState } from './orion-flashlight.mjs';

export const POWER_STATES = Object.freeze({
  off: 0,
  emergencia: 1,
  auxiliar: 2,
  principal: 3,
});

export function createPowerGrid(definition, overrides = {}) {
  const mapSectors = definition.mapSectors || {};
  const states = Object.fromEntries(
    Object.entries(definition.sectors || {}).map(([id, sector]) => [
      id,
      overrides[id] || sector.state || 'principal',
    ]),
  );
  return { mapSectors, states };
}

export function sectorForMap(grid, mapId) {
  return grid.mapSectors[mapId] || null;
}

export function powerState(grid, sectorId) {
  return grid.states[sectorId] || 'off';
}

export function setPowerState(grid, sectorId, nextState) {
  if (!Object.hasOwn(POWER_STATES, nextState)) {
    return { ok: false, grid, state: powerState(grid, sectorId), message: `Estado de energia desconhecido: ${nextState}` };
  }
  if (!Object.hasOwn(grid.states, sectorId)) {
    return { ok: false, grid, state: 'off', message: `Setor desconhecido: ${sectorId}` };
  }
  const updatedGrid = {
    mapSectors: grid.mapSectors,
    states: { ...grid.states, [sectorId]: nextState },
  };
  return { ok: true, grid: updatedGrid, state: nextState, message: `Energia do setor: ${nextState}` };
}

export function hasRequiredPower(currentState, minimumState = 'emergencia') {
  if (!Object.hasOwn(POWER_STATES, currentState) || !Object.hasOwn(POWER_STATES, minimumState)) return false;
  return POWER_STATES[currentState] >= POWER_STATES[minimumState];
}

export function checkDoorAccess(door, {
  keyItems = [],
  code = '',
  power = 'off',
  nearbyPlayers = 1,
  buttonActivated = false,
  manualComplete = false,
} = {}) {
  if (!door || !door.kind) return { allowed: true, message: '' };
  switch (door.kind) {
    case 'button':
      return buttonActivated
        ? { allowed: true, message: '' }
        : { allowed: false, message: 'Acione o painel da porta.' };
    case 'card': {
      const requiredLevel = Number(door.level) || 1;
      const hasCard = keyItems.some(item => {
        const match = /^cartao_nivel_(\d+)$/.exec(item);
        return match && Number(match[1]) >= requiredLevel;
      });
      return hasCard
        ? { allowed: true, message: '' }
        : { allowed: false, message: `Cartao de nivel ${requiredLevel} necessario.` };
    }
    case 'key':
      return keyItems.includes(door.keyItem || door.item)
        ? { allowed: true, message: '' }
        : { allowed: false, message: `${door.keyItem || door.item || 'Item-chave'} necessario.` };
    case 'code':
      return String(code) === String(door.code)
        ? { allowed: true, message: '' }
        : { allowed: false, message: 'Codigo incorreto.' };
    case 'power':
      return hasRequiredPower(power, door.minimumPower || 'principal')
        ? { allowed: true, message: '' }
        : { allowed: false, message: `Acesso negado: energia ${door.minimumPower || 'principal'} necessaria.` };
    case 'players':
      if (door.minimumPower && !hasRequiredPower(power, door.minimumPower)) {
        return { allowed: false, message: `Acesso negado: energia ${door.minimumPower} necessaria.` };
      }
      return nearbyPlayers >= Math.max(2, Number(door.count) || 2)
        ? { allowed: true, message: '' }
        : { allowed: false, message: 'São necessários dois tripulantes junto à porta.' };
    case 'manual':
      return manualComplete
        ? { allowed: true, message: '' }
        : { allowed: false, message: `Segure E por ${Number(door.holdSeconds) || 2} s para abrir.` };
    case 'remote':
      return { allowed: false, message: 'Porta bloqueada remotamente.' };
    default:
      return { allowed: false, message: `Tipo de porta desconhecido: ${door.kind}` };
  }
}

export function advanceManualDoor(door, progress, dt, pressed) {
  const required = Math.max(0, Number(door?.holdSeconds) || 2);
  if (!pressed) return { progress: 0, complete: false, cancelled: progress > 0 };
  const nextProgress = Math.min(required, Math.max(0, progress) + Math.max(0, dt));
  return { progress: nextProgress, complete: nextProgress >= required, cancelled: false };
}

export function addInventoryItem(inventory, itemId, capacity = 4) {
  const slots = [...inventory];
  const available = slots.findIndex(item => !item);
  if (available < 0 && slots.length >= capacity) return { ok: false, inventory, message: 'Inventario cheio.' };
  if (available < 0) slots.push(itemId);
  else slots[available] = itemId;
  return { ok: true, inventory: slots, message: `${itemId} coletado.` };
}

export function removeInventoryItem(inventory, index) {
  if (!Number.isInteger(index) || index < 0 || index >= inventory.length) {
    return { ok: false, inventory, item: null };
  }
  const next = [...inventory];
  const item = next[index];
  if (!item) return { ok: false, inventory, item: null };
  next[index] = null;
  return { ok: true, inventory: next, item };
}

export function transferInventoryItem(from, to, index, capacity = 4) {
  if (to.filter(Boolean).length >= capacity) return { ok: false, from, to, message: 'Inventario do parceiro cheio.' };
  const removed = removeInventoryItem(from, index);
  if (!removed.ok) return { ok: false, from, to, message: 'Slot vazio.' };
  const added = addInventoryItem(to, removed.item, capacity);
  return {
    ok: true,
    from: removed.inventory,
    to: added.inventory,
    item: removed.item,
    message: `${removed.item} entregue ao parceiro.`,
  };
}

export function transferKeyItem(from, to, itemId) {
  const index = from.indexOf(itemId);
  if (index < 0) return { ok: false, from, to, message: 'Item-chave indisponivel.' };
  return {
    ok: true,
    from: from.filter((_, itemIndex) => itemIndex !== index),
    to: to.includes(itemId) ? to : [...to, itemId],
    item: itemId,
    message: `${itemId} entregue ao parceiro.`,
  };
}

export function useInventoryItem(inventory, index, actor, itemDefinitions) {
  const itemId = inventory[index];
  const definition = itemDefinitions[itemId];
  if (!definition?.effect) return { ok: false, inventory, actor, message: 'Este item nao pode ser usado.' };
  const nextActor = { ...actor, flashlight: { ...(actor.flashlight || {}) } };
  let nextInventory = inventory;
  let consumed = false;
  if (definition.effect === 'equip_flashlight') {
    nextActor.flashlight = {
      ...createFlashlightState({
        seed: nextActor.flashlight.seed,
        radius: definition.radius,
        flicker: definition.flicker,
        has: true,
        on: nextActor.flashlight.on,
      }),
      instability: nextActor.flashlight.instability || 0,
      forceFailurePending: nextActor.flashlight.forceFailurePending || false,
    };
  } else if (definition.effect === 'equip_weapon' && definition.weapon) {
    nextActor.equippedWeapon = itemId;
  } else {
    return { ok: false, inventory, actor, message: `Efeito de item desconhecido: ${definition.effect}` };
  }
  if (consumed) nextInventory = removeInventoryItem(inventory, index).inventory;
  return {
    ok: true,
    inventory: nextInventory,
    actor: nextActor,
    consumed,
    message: definition.message || `${definition.name || itemId} usado.`,
  };
}

const NOISE_RADIUS = Object.freeze({
  steps: 48,
  run: 72,
  door: 96,
  impact: 128,
  attack: 82,
  throw: 240,
  hide: 110,
  drop: 144,
  pickup: 24,
});

export function createNoise(source, position, intensity = 1) {
  const baseRadius = NOISE_RADIUS[source];
  if (!baseRadius) return null;
  return {
    type: 'ruido',
    source,
    position: { x: position.x, y: position.y },
    radius: baseRadius * Math.max(0, intensity),
  };
}

export function readTerminal(registry, objectId, sprite, readIds = []) {
  const record = registry.records?.[objectId] || registry.defaults?.[sprite] || registry.defaults?.['*'];
  if (!record) return { ok: false, readIds, message: 'Nenhuma gravacao disponivel.' };
  const alreadyRead = readIds.includes(objectId);
  return {
    ok: true,
    record: { ...record, id: objectId },
    alreadyRead,
    readIds: alreadyRead ? readIds : [...readIds, objectId],
  };
}
