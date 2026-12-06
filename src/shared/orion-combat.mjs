import { lineOfSight, damageEnemy } from './enemy-ai.js';
import { targetsInFront } from './orion-simulation.mjs';

export function resolveWeaponAttack(attacker, enemies, weapon, obstacles = []) {
  const targets = targetsInFront(attacker, enemies, {
    range: Number(weapon.range) || 48,
    minimumDot: 0.3,
  }).filter(enemy => lineOfSight(attacker, enemy, obstacles));
  const hitIds = [];
  let nextEnemies = enemies;
  for (const target of targets) {
    const updated = damageEnemy(target, Number(weapon.damage) || 25, Number(weapon.stunSeconds) || 0.35);
    const dx = target.x - attacker.x;
    const dy = target.y - attacker.y;
    const length = Math.hypot(dx, dy) || 1;
    if (!updated.dead) {
      updated.x += dx / length * 6;
      updated.y += dy / length * 6;
    }
    nextEnemies = nextEnemies.map(enemy => enemy.id === target.id ? updated : enemy);
    hitIds.push(target.id);
  }
  return {
    enemies: nextEnemies,
    hitIds,
    noiseRadius: Number(weapon.noiseRadius) || 64,
    cooldown: Math.max(0, Number(weapon.cooldown) || 0.48),
  };
}
