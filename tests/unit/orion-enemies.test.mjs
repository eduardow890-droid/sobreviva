import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  applyLight, applyNoise, createEnemy, damageEnemy, enemiesFromSpawns, lineOfSight, updateEnemyAI,
} from '../../src/shared/enemy-ai.js';
import { findPath } from '../../src/shared/pathfinding.js';
import {
  advanceBleed, advanceRevive, resolveEnemyHit, revivePlayer, setHidden, throwInventoryItem,
} from '../../src/shared/orion-survival.mjs';
import { resolveWeaponAttack } from '../../src/shared/orion-combat.mjs';
import { createSaveSnapshot, migrateSave } from '../../src/shared/orion-save.mjs';
import { DATA_FILES, PATHS } from '../../src/shared/paths.mjs';
import { validateEnemyFiles } from '../../tools/validate-enemies.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const readJson = filename => JSON.parse(fs.readFileSync(path.join(root, filename), 'utf8'));
const enemies = readJson(path.join(PATHS.data, DATA_FILES.enemies));
const spawns = readJson(path.join(PATHS.data, DATA_FILES.spawns));
const items = readJson(path.join(PATHS.data, DATA_FILES.items));
const commonSpawn = { id: 'test-common', type: 'comum', x: 32, y: 32, initialState: 'patrulha', patrol: [] };
const makeEnemy = (type = 'comum', initialState = 'patrulha') => createEnemy(
  { ...commonSpawn, id: `test-${type}`, type, initialState },
  enemies,
  'test-room',
);

test('enemy fixtures validate their types, room references, patrols, and solid collisions', () => {
  assert.deepEqual(validateEnemyFiles(), []);
  assert.equal(Object.keys(enemies.types).length, 4);
  assert.ok(Object.values(spawns.rooms).flat().length >= 20);
});

test('enemy population scales with local player count using configured limits', () => {
  assert.equal(enemiesFromSpawns('alojamentos', spawns, enemies, 1).length, 1);
  assert.equal(enemiesFromSpawns('alojamentos', spawns, enemies, 2).length, 2);
  assert.equal(enemiesFromSpawns('alojamentos', spawns, enemies, 4).length, 2);
});

test('noise raises alert to investigate, vision escalates to pursue, then memory expires to patrol', () => {
  let enemy = makeEnemy();
  enemy = applyNoise(enemy, { x: 90, y: 32, source: 'steps', radius: 90, intensity: 1 }, enemies);
  assert.equal(enemy.state, 'investigar');
  assert.ok(enemy.alert >= enemies.thresholds.investigate && enemy.alert < enemies.thresholds.pursue);
  const definition = { ...enemies, types: { ...enemies.types, comum: { ...enemies.types.comum, visionRadius: 200, visionAngle: 360 } } };
  let result = updateEnemyAI(enemy, 0.3, {
    definition,
    players: [{ id: 'survivor', x: 100, y: 32 }],
    obstacles: [],
  });
  assert.equal(result.enemy.state, 'perseguir');
  assert.equal(result.screamed, true);
  result = updateEnemyAI({ ...result.enemy, memory: 0.1 }, 1, {
    definition,
    players: [],
    obstacles: [],
  });
  assert.equal(result.enemy.state, 'patrulha');
  assert.equal(result.enemy.targetId, null);
});

test('line of sight respects opaque map rectangles', () => {
  assert.equal(lineOfSight({ x: 8, y: 24 }, { x: 88, y: 24 }, []), true);
  assert.equal(lineOfSight({ x: 8, y: 24 }, { x: 88, y: 24 }, [{ x: 40, y: 0, w: 16, h: 48 }]), false);
});

test('light only raises alert above intensity 0.3 and within the circular effective radius', () => {
  const enemy = makeEnemy();
  assert.equal(applyLight(enemy, { x: 40, y: 32, radius: 100, intensity: 0.3 }, enemies), enemy);
  let seen = enemy;
  for (let tick = 0; tick < 10; tick += 1) {
    seen = applyLight(seen, { x: 40, y: 32, radius: 100, intensity: 0.31 }, enemies, 0.1);
  }
  assert.equal(seen.state, 'investigar');
  assert.ok(seen.alert > 0);
  assert.equal(applyLight(enemy, { x: 400, y: 32, radius: 100, intensity: 1 }, enemies), enemy);
});

test('sleeping and hidden infected wake distinctly after nearby sound', () => {
  const sleeper = applyNoise(makeEnemy('adormecido', 'dormindo'), {
    x: 40, y: 32, source: 'run', radius: 100, intensity: 1,
  }, enemies);
  assert.equal(sleeper.state, 'investigar');
  assert.ok(sleeper.riseTime > 0);
  const crawler = applyNoise(makeEnemy('rastejante', 'oculto'), {
    x: 40, y: 32, source: 'steps', radius: 100, intensity: 1,
  }, enemies);
  assert.equal(crawler.state, 'investigar');
  assert.ok(crawler.emergeTime > 0);
  assert.equal(crawler.action, 'crawl');
});

test('enemy types keep their data-defined health and weapons damage targets independently', () => {
  const common = makeEnemy();
  const mutant = makeEnemy('mutante');
  assert.ok(mutant.health > common.health);
  const hit = damageEnemy(common, 25);
  assert.equal(hit.health, 75);
  assert.equal(hit.state, 'atordoado');
  const dead = damageEnemy(hit, 75);
  assert.equal(dead.state, 'morto');
  assert.equal(dead.dead, true);
});

test('combat hit counts differ by weapon and mutant health', () => {
  const attackCount = (health, weapon) => {
    const attacker = { x: 32, y: 32, direction: 'right' };
    let target = { ...makeEnemy(), x: 56, y: 32, health, maxHealth: health };
    let hits = 0;
    while (!target.dead && hits < 20) {
      target = { ...target, x: attacker.x + 24, y: attacker.y };
      target = resolveWeaponAttack(attacker, [target], weapon).enemies[0];
      hits += 1;
    }
    return hits;
  };
  assert.equal(attackCount(100, items.items.punho.weapon), 4);
  assert.equal(attackCount(100, items.items.taco.weapon), 3);
  assert.equal(attackCount(240, items.items.punho.weapon), 10);
  assert.equal(attackCount(240, items.items.taco.weapon), 6);
});

test('A star finds a route around a wall and returns null for a sealed destination', () => {
  const map = {
    width: 160,
    height: 96,
    collisions: [{ x: 64, y: 0, w: 16, h: 64 }],
    objects: [],
  };
  const route = findPath(map, { x: 24, y: 40 }, { x: 120, y: 40 }, { radius: 4 });
  assert.ok(route?.length > 0);
  assert.ok(route.some(point => point.y > 64));
  const sealed = {
    width: 160,
    height: 96,
    collisions: [
      { x: 64, y: 0, w: 16, h: 96 },
      { x: 0, y: 0, w: 160, h: 16 },
      { x: 0, y: 80, w: 160, h: 16 },
    ],
    objects: [],
  };
  assert.equal(findPath(sealed, { x: 24, y: 48 }, { x: 120, y: 48 }, { radius: 4 }), null);
});

test('downed bleeding, timed partner revive, and health restoration are deterministic', () => {
  const downed = advanceBleed({ downed: true, bleedRemaining: 30, health: 0 }, 5);
  assert.equal(downed.bleedRemaining, 25);
  assert.equal(downed.bleedExpired, false);
  assert.equal(advanceBleed(downed, 30).bleedExpired, true);
  assert.deepEqual(advanceRevive(2.5, 0.5, true), { progress: 3, complete: true, cancelled: false });
  assert.deepEqual(advanceRevive(2, 0.1, false), { progress: 0, complete: false, cancelled: true });
  assert.equal(revivePlayer({ health: 0, downed: true, maxHealth: 100 }, 0.3).health, 30);
});

test('mutant hit produces stronger knockback and lethal hits report the downed state', () => {
  const player = { x: 20, y: 10, health: 100, downed: false, bleedRemaining: 0 };
  const attacker = { x: 0, y: 10 };
  const commonHit = resolveEnemyHit(player, attacker, 8, 10);
  const mutantHit = resolveEnemyHit(player, attacker, 22, 24);
  assert.equal(commonHit.health, 92);
  assert.equal(Math.hypot(commonHit.push.x, commonHit.push.y), 10);
  assert.equal(mutantHit.health, 78);
  assert.equal(Math.hypot(mutantHit.push.x, mutantHit.push.y), 24);
  assert.equal(resolveEnemyHit({ ...player, health: 8 }, attacker, 22).downed, true);
});

test('hiding records the locker and emits noise on entry and exit', () => {
  const locker = { id: 'locker', x: 20, y: 20, w: 32, h: 64 };
  const entered = setHidden({ id: 'j1', x: 10, y: 10, downed: false }, locker);
  assert.equal(entered.player.hidden, true);
  assert.equal(entered.player.hidingObjectId, locker.id);
  assert.equal(entered.noise.objectId, locker.id);
  const exited = setHidden(entered.player, locker);
  assert.equal(exited.player.hidden, false);
  assert.equal(exited.noise.objectId, locker.id);
});

test('throwing a common item stops at a wall and leaves a pickup object with noise', () => {
  const map = {
    width: 160,
    height: 96,
    collisions: [{ x: 64, y: 16, w: 16, h: 64 }],
    objects: [],
  };
  const result = throwInventoryItem({
    inventory: ['lata', null, null, null],
    slot: 0,
    player: { x: 32, y: 48, direction: 'right' },
    map,
    item: { name: 'Lata vazia', category: 'common', throwable: { noiseRadius: 260 } },
    id: 'throw-1',
  });
  assert.equal(result.ok, true);
  assert.equal(result.inventory[0], null);
  assert.equal(result.object.loot[0], 'lata');
  assert.ok(result.object.x < 64);
  assert.equal(result.noise.radius, 260);
});

test('save v2 migrates v1 saves and persists enemy state and new player survival fields', () => {
  const v1 = {
    version: 1,
    room: 'alojamentos',
    players: [{ id: 'j1', health: 100, inventory: [] }],
    world: {
      rooms: {
        alojamentos: {
          objects: [],
          zombies: [
            { id: 'alive', type: 'comum', x: 10, y: 10, health: 50, state: 'investigar' },
            { id: 'dead', type: 'mutante', x: 20, y: 20, health: 0, dead: true },
          ],
        },
      },
    },
  };
  const migrated = migrateSave(v1);
  assert.equal(migrated.ok, true);
  assert.equal(migrated.migrated, true);
  assert.equal(migrated.save.version, 2);
  assert.equal(migrated.save.players[0].equippedWeapon, 'punho');
  assert.equal(migrated.save.players[0].hidden, false);
  assert.equal(migrated.save.world.rooms.alojamentos.zombies[0].state, 'investigar');
  assert.equal(migrated.save.world.rooms.alojamentos.zombies[1].state, 'morto');
  const roundTrip = migrateSave(JSON.stringify(createSaveSnapshot({
    room: 'alojamentos',
    players: [{ id: 'j1', downed: true, bleedRemaining: 17, hidden: true, hidingObjectId: 'locker' }],
    world: { rooms: { alojamentos: { objects: [], zombies: [makeEnemy()] } }, dropCounter: 0 },
  })));
  assert.equal(roundTrip.save.players[0].bleedRemaining, 17);
  assert.equal(roundTrip.save.players[0].hidingObjectId, 'locker');
  assert.equal(roundTrip.save.world.rooms.alojamentos.zombies[0].type, 'comum');
});
