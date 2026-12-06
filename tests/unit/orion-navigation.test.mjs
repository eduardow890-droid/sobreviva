import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { DATA_FILES, PATHS } from '../../src/shared/paths.mjs';
import { gamepadAt } from '../../src/shared/orion-controls.mjs';
import { connectedDestinations, reachableRooms } from '../../src/shared/orion-navigation.mjs';
import { createSaveSnapshot, migrateSave, restoreRoomWorld, snapshotRoomWorld } from '../../src/shared/orion-save.mjs';
import { allPlayersDowned } from '../../src/shared/orion-simulation.mjs';
import { validateNavigation } from '../../tools/validate-navigation.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const readJson = filename => JSON.parse(fs.readFileSync(path.join(root, filename), 'utf8'));
const navigation = readJson(path.join(PATHS.data, DATA_FILES.navigation));
const sectors = readJson(path.join(PATHS.data, DATA_FILES.sectors));
const items = readJson(path.join(PATHS.data, DATA_FILES.items));

test('ship graph reaches all rooms when declared requirements are satisfied', () => {
  const allKeys = Object.entries(items.items).filter(([, item]) => item.category === 'key').map(([id]) => id);
  const power = Object.fromEntries(Object.keys(sectors.sectors).map(id => [id, 'principal']));
  const flags = { ponteLiberada: true };
  assert.equal(reachableRooms(navigation, 'alojamentos', { power, keyItems: allKeys, flags }).size, 11);
  const bridge = connectedDestinations(navigation, 'laboratorio', {
    power: { ...power, navegacao: 'off' },
    keyItems: allKeys,
    flags: {},
  }).find(destination => destination.id === 'ponte');
  assert.equal(bridge.allowed, false);
  assert.match(bridge.message, /Energia principal/);
  assert.match(bridge.message, /ponteLiberada/);
});

test('ship navigation data validates room references, corridor zones and gating', () => {
  const maps = fs.readdirSync(path.join(root, PATHS.maps))
    .filter(file => /^mapa-(?!corredor-).+\.json$/.test(file))
    .map(file => readJson(path.join(PATHS.maps, file)));
  assert.deepEqual(validateNavigation({ navigation, maps, sectors, items }), []);
});

test('opening spawn starts both players beside beds while room entry stays separate', () => {
  const map = readJson(path.join(PATHS.maps, 'mapa-alojamentos.json'));
  const beds = map.objects.filter(object => object.sprite === 'cama');
  for (const point of [map.spawn.start.player1, map.spawn.start.player2]) {
    assert.ok(point.y < 192);
    assert.ok(Math.min(...beds.map(bed => Math.hypot(
      Math.max(bed.x - point.x, 0, point.x - bed.x - bed.w),
      Math.max(bed.y - point.y, 0, point.y - bed.y - bed.h),
    ))) <= 24);
  }
  assert.ok(map.spawn.entry.y > 512);
  assert.deepEqual(map.spawn.entry, map.spawn.player);
});

test('save snapshot round-trips the current room and complete player/wallet state', () => {
  const source = {
    room: 'convivencia',
    players: [{
      id: 'player1', x: 120, y: 200, health: 65, inventory: ['lanterna', null, null, null],
      keyItems: ['cartao_nivel_1'], flashlight: { on: true, intensity: 0.6, rng: 123 },
    }],
    power: { states: { habitacao: 'off' } },
    flags: { introDone: true, 'terminalRead:terminal-1': true },
    objective: 'Encontre uma lanterna',
    objectiveRoom: 'alojamentos',
    world: { rooms: { alojamentos: { objects: [{ id: 'caixa', x: 100, y: 120 }], zombies: [] } }, dropCounter: 2 },
  };
  const serialized = JSON.stringify(createSaveSnapshot(source));
  const restored = migrateSave(serialized);
  assert.equal(restored.ok, true);
  assert.equal(restored.save.room, source.room);
  assert.deepEqual(restored.save.players, [{
    ...source.players[0],
    equippedWeapon: 'punho',
    downed: false,
    bleedRemaining: 0,
    hidden: false,
    hidingObjectId: null,
  }]);
  assert.deepEqual(restored.save.world, source.world);
  assert.deepEqual(restored.save.power, source.power);
  assert.deepEqual(restored.save.flags, source.flags);
});

test('room world snapshot restores moved/open/looted objects without base-map overwrite', () => {
  const original = {
    id: 'room',
    objects: [
      { id: 'box', x: 20, y: 30, spriteClosed: 'crate', state: 'closed', loot: ['key'] },
      { id: 'door', x: 40, y: 50, spriteClosed: 'door-closed', state: 'open', solid: false },
    ],
  };
  const saved = snapshotRoomWorld(original, [{ id: 'z1', x: 88, y: 90, dead: true }], 4);
  saved.objects[0].x = 160;
  saved.objects[0].loot = [];
  const restored = restoreRoomWorld({ ...original, objects: [{ id: 'box', x: 20, y: 30 }] }, saved);
  assert.equal(restored.objects[0].x, 160);
  assert.deepEqual(restored.objects[0].loot, []);
  assert.equal(restored.objects[1].state, 'open');
  assert.deepEqual(saved.zombies, [{ id: 'z1', x: 88, y: 90, dead: true }]);
  assert.deepEqual(original.objects[0], { id: 'box', x: 20, y: 30, spriteClosed: 'crate', state: 'closed', loot: ['key'] });
});

test('legacy saves migrate with defaults and malformed or future saves are rejected safely', () => {
  const legacy = migrateSave({ room: 'alojamentos', players: [{ id: 'player1', inventory: ['lanterna'] }] });
  assert.equal(legacy.ok, true);
  assert.equal(legacy.migrated, true);
  assert.equal(legacy.save.version, 2);
  assert.deepEqual(legacy.save.players[0].inventory, ['lanterna', null, null, null]);
  assert.deepEqual(legacy.save.world, { rooms: {}, dropCounter: 0 });
  assert.equal(migrateSave('{bad json').reason, 'invalid-json');
  assert.equal(migrateSave({ version: 99, room: 'alojamentos' }).reason, 'newer-version');
});

test('gamepad ordering ignores holes and disconnected pads', () => {
  const gamepads = [
    { index: 0, connected: false },
    null,
    { index: 4, connected: true, id: 'first connected' },
    { index: 7, connected: true, id: 'second connected' },
  ];
  assert.equal(gamepadAt(gamepads, 0).id, 'first connected');
  assert.equal(gamepadAt(gamepads, 1).id, 'second connected');
});

test('end of game requires at least one player and all players down', () => {
  assert.equal(allPlayersDowned([]), false);
  assert.equal(allPlayersDowned([{ health: 0 }, { downed: true, health: 100 }]), true);
  assert.equal(allPlayersDowned([{ downed: true, health: 0 }, { downed: false, health: 1 }]), false);
});
