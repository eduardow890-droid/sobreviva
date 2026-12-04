export const PLAYER_COLLISION_RADIUS = 12;

export function circleOverlapsRect(x, y, radius, rect) {
  const nearestX = Math.max(rect.x, Math.min(x, rect.x + rect.w));
  const nearestY = Math.max(rect.y, Math.min(y, rect.y + rect.h));
  return Math.hypot(x - nearestX, y - nearestY) < radius;
}

export function distanceToRect(x, y, rect) {
  const nearestX = Math.max(rect.x, Math.min(x, rect.x + rect.w));
  const nearestY = Math.max(rect.y, Math.min(y, rect.y + rect.h));
  return Math.hypot(x - nearestX, y - nearestY);
}

export function targetsInFront(actor, targets, {
  range = 52,
  minimumDot = 0.3,
  direction = { up: [0, -1], down: [0, 1], left: [-1, 0], right: [1, 0] },
} = {}) {
  const [vx, vy] = direction[actor.direction] || direction.down;
  return targets.filter(target => {
    if (target.dead || target.downed || target.health <= 0) return false;
    const dx = target.x - actor.x;
    const dy = target.y - actor.y;
    const distance = Math.hypot(dx, dy);
    return distance <= range
      && (distance === 0 || (dx * vx + dy * vy) / distance >= minimumDot);
  });
}

export function applyDamage(health, amount) {
  const nextHealth = Math.max(0, health - amount);
  return { health: nextHealth, downed: nextHealth === 0 };
}

export function allPlayersDowned(players) {
  return players.length > 0 && players.every(player => player.downed || player.health <= 0);
}

export function relocateActor(actor, x, y) {
  return {
    ...actor,
    x,
    y,
    moving: false,
    running: false,
    attack: 0,
    action: null,
    pushing: null,
    pushBlocked: false,
    stunTime: 0,
    hitFlash: 0,
    interactLatch: false,
    attackLatch: false,
  };
}

export function pushSpeed(weight = 1, baseSpeed = 72) {
  return baseSpeed / (1 + Math.max(0, weight) * 0.6);
}
