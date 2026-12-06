import { applyDamage, circleOverlapsRect } from './orion-simulation.mjs';

const DIRECTIONS = Object.freeze({
  up: [0, -1],
  down: [0, 1],
  left: [-1, 0],
  right: [1, 0],
});

export function advanceBleed(player, dt, bleedSeconds = 30) {
  if (!player?.downed) return { ...player };
  const remaining = Math.max(0, Number(player.bleedRemaining ?? bleedSeconds) - Math.max(0, dt));
  return { ...player, bleedRemaining: remaining, bleedExpired: remaining === 0 };
}

export function advanceRevive(progress, dt, pressed, requiredSeconds = 3) {
  if (!pressed) return { progress: 0, complete: false, cancelled: progress > 0 };
  const required = Math.max(0, Number(requiredSeconds) || 3);
  const next = Math.min(required, Math.max(0, progress) + Math.max(0, dt));
  return { progress: next, complete: next >= required, cancelled: false };
}

export function revivePlayer(player, healthPercent = 0.3) {
  const maxHealth = Math.max(1, Number(player?.maxHealth) || 100);
  return {
    ...player,
    health: Math.max(1, Math.round(maxHealth * Math.max(0, Math.min(1, healthPercent)))),
    downed: false,
    bleedRemaining: 0,
    bleedExpired: false,
    hitFlash: 0,
    stunTime: 0,
    hidden: false,
  };
}

export function resolveEnemyHit(player, attacker, damage, knockback = 10) {
  const amount = Math.max(0, Number(damage) || 0);
  if (player?.downed) {
    return {
      health: Math.max(0, Number(player.health) || 0),
      downed: true,
      bleedRemaining: Math.max(0, (Number(player.bleedRemaining) || 0) - amount),
      push: { x: 0, y: 0 },
    };
  }
  const result = applyDamage(Number(player?.health) || 0, amount);
  const dx = Number(player?.x) - Number(attacker?.x);
  const dy = Number(player?.y) - Number(attacker?.y);
  const distance = Math.hypot(dx, dy) || 1;
  const pushDistance = Math.max(0, Number(knockback) || 0);
  return {
    health: result.health,
    downed: result.downed,
    bleedRemaining: Math.max(0, Number(player?.bleedRemaining) || 0),
    push: { x: dx / distance * pushDistance, y: dy / distance * pushDistance },
  };
}

export function setHidden(player, object, { exitPosition = null, noiseRadius = 110 } = {}) {
  if (!player || !object) return { ok: false, player, message: 'Nenhum esconderijo disponivel.' };
  if (player.hidden) {
    return {
      ok: true,
      player: {
        ...player,
        ...(exitPosition || { x: object.x + object.w + 16, y: object.y + object.h / 2 }),
        hidden: false,
        hidingObjectId: null,
      },
      noise: { x: player.x, y: player.y, objectId: player.hidingObjectId, source: 'hide', radius: noiseRadius },
      message: 'Voce saiu do esconderijo.',
    };
  }
  if (player.downed) return { ok: false, player, message: 'Um jogador caido nao pode se esconder.' };
  return {
    ok: true,
    player: {
      ...player,
      x: object.x + object.w / 2,
      y: object.y + object.h / 2,
      hidden: true,
      hidingObjectId: object.id,
      moving: false,
      running: false,
    },
    noise: {
      x: object.x + object.w / 2,
      y: object.y + object.h / 2,
      objectId: object.id,
      source: 'hide',
      radius: noiseRadius,
    },
    message: 'Voce se escondeu.',
  };
}

function weaponVector(direction) {
  return DIRECTIONS[direction] || DIRECTIONS.down;
}

export function throwInventoryItem({
  inventory,
  slot,
  player,
  map,
  item,
  id,
  maxDistance = 96,
}) {
  if (!item || item.category !== 'common' || !item.throwable) {
    return { ok: false, inventory, object: null, message: 'Esse item nao pode ser arremessado.' };
  }
  const itemId = inventory?.[slot];
  if (!itemId) return { ok: false, inventory, object: null, message: 'Slot vazio.' };
  const [dx, dy] = weaponVector(player.direction);
  const obstacles = [
    ...(map.collisions || []),
    ...(map.objects || [])
      .filter(object => object.solid && !(object.type === 'door' && object.state === 'open'))
      .map(({ x, y, w, h }) => ({ x, y, w, h })),
  ];
  let x = player.x;
  let y = player.y;
  const step = 8;
  for (let travelled = 0; travelled < maxDistance; travelled += step) {
    const next = { x: x + dx * step, y: y + dy * step };
    if (next.x < 0 || next.y < 0 || next.x >= map.width || next.y >= map.height
      || obstacles.some(rect => circleOverlapsRect(next.x, next.y, 3, rect))) break;
    x = next.x;
    y = next.y;
  }
  const nextInventory = [...inventory];
  nextInventory[slot] = null;
  return {
    ok: true,
    inventory: nextInventory,
    object: {
      id,
      x: x - 8,
      y: y - 8,
      w: 16,
      h: 16,
      solid: false,
      movable: false,
      interaction: 'pickup',
      loot: [itemId],
      itemPickup: true,
    },
    noise: { x, y, source: 'throw', radius: item.throwable.noiseRadius || 250 },
    message: `${item.name} arremessado.`,
  };
}
