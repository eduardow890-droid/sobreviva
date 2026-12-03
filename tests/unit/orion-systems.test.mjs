import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';
import { DATA_FILES, PATHS } from '../../src/shared/paths.mjs';
import {
  addInventoryItem, advanceManualDoor, checkDoorAccess, createNoise, createPowerGrid,
  hasRequiredPower, powerState, readTerminal,
  removeInventoryItem, sectorForMap, setPowerState, transferInventoryItem,
  transferKeyItem, useInventoryItem,
} from '../../orion-systems.mjs';
import { validateSystems } from '../../tools/validate-systems.mjs';
import {
  createFlashlightState, flashlightRadius, flashlightSees, toggleFlashlight,
  updateFlashlight,
} from '../../orion-flashlight.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const readJson = filename => JSON.parse(fs.readFileSync(path.join(root, filename), 'utf8'));

test('power grid maps rooms to sectors and changes valid states only', () => {
  const definition = readJson(path.join(PATHS.data, DATA_FILES.sectors));
  const grid = createPowerGrid(definition);
  assert.equal(sectorForMap(grid, 'alojamentos'), 'habitacao');
  assert.equal(powerState(grid, 'habitacao'), 'principal');
  const emergency = setPowerState(grid, 'habitacao', 'emergencia');
  assert.equal(emergency.ok, true);
  assert.equal(powerState(grid, 'habitacao'), 'principal');
  assert.equal(hasRequiredPower(powerState(emergency.grid, 'habitacao'), 'auxiliar'), false);
  const off = setPowerState(emergency.grid, 'habitacao', 'off');
  assert.equal(off.state, 'off');
  assert.equal(hasRequiredPower(powerState(off.grid, 'habitacao'), 'emergencia'), false);
  assert.equal(setPowerState(grid, 'habitacao', 'invalid').ok, false);
});

test('each configured door mechanism allows valid access and gives a clear failure', () => {
  assert.equal(checkDoorAccess({ kind: 'button' }).allowed, false);
  assert.equal(checkDoorAccess({ kind: 'button' }, { buttonActivated: true }).allowed, true);
  assert.match(checkDoorAccess({ kind: 'card', level: 2 }).message, /nivel 2/);
  assert.equal(checkDoorAccess({ kind: 'card', level: 1 }, { keyItems: ['cartao_nivel_2'] }).allowed, true);
  assert.equal(checkDoorAccess({ kind: 'card', level: 2 }, { keyItems: ['cartao_nivel_1'] }).allowed, false);
  assert.equal(checkDoorAccess({ kind: 'code', code: '0417' }, { code: '0417' }).allowed, true);
  assert.equal(checkDoorAccess({ kind: 'code', code: '0417' }, { code: '0000' }).message, 'Codigo incorreto.');
  assert.equal(checkDoorAccess({ kind: 'power', minimumPower: 'principal' }, { power: 'off' }).allowed, false);
  assert.equal(checkDoorAccess({ kind: 'power', minimumPower: 'auxiliar' }, { power: 'principal' }).allowed, true);
  assert.equal(checkDoorAccess({ kind: 'manual', holdSeconds: 2 }).allowed, false);
  assert.equal(checkDoorAccess({ kind: 'manual', holdSeconds: 2 }, { manualComplete: true }).allowed, true);
  assert.equal(checkDoorAccess({ kind: 'remote' }).message, 'Porta bloqueada remotamente.');
});

test('manual door hold progresses by dt and cancels when released', () => {
  const door = { holdSeconds: 2 };
  assert.deepEqual(advanceManualDoor(door, 0, 0.75, true), { progress: 0.75, complete: false, cancelled: false });
  assert.deepEqual(advanceManualDoor(door, 0.75, 1.5, true), { progress: 2, complete: true, cancelled: false });
  assert.deepEqual(advanceManualDoor(door, 0.75, 0.1, false), { progress: 0, complete: false, cancelled: true });
});

test('four-slot inventory supports pickup, use, drop and partner delivery', () => {
  let inventory = [null, null, null, null];
  inventory = addInventoryItem(inventory, 'lanterna').inventory;
  inventory = addInventoryItem(inventory, 'cartao_nivel_1').inventory;
  assert.deepEqual(inventory, ['lanterna', 'cartao_nivel_1', null, null]);
  const actor = { flashlight: createFlashlightState({ seed: 90 }) };
  const definitions = readJson(path.join(PATHS.data, DATA_FILES.items)).items;
  const equipped = useInventoryItem(inventory, 0, actor, definitions);
  assert.equal(equipped.actor.flashlight.has, true);
  const moved = transferInventoryItem(inventory, [null, null, null, null], 1);
  assert.deepEqual(moved.to, ['cartao_nivel_1', null, null, null]);
  assert.deepEqual(moved.from, ['lanterna', null, null, null]);
  assert.deepEqual(removeInventoryItem(inventory, 0).inventory, [null, 'cartao_nivel_1', null, null]);
  assert.equal(addInventoryItem(['a', 'b', 'c', 'd'], 'e').ok, false);
  assert.deepEqual(transferKeyItem(['cartao_nivel_1'], [], 'cartao_nivel_1').to, ['cartao_nivel_1']);
});

const lanternDefinition = readJson(path.join(PATHS.data, DATA_FILES.items)).items.lanterna;
const makeLantern = (seed = 123, overrides = {}) => createFlashlightState({
  seed,
  radius: lanternDefinition.radius,
  flicker: { ...lanternDefinition.flicker, ...overrides },
  has: true,
});

test('flashlight remains stable throughout its scheduled interval', () => {
  let flashlight = toggleFlashlight(makeLantern(14));
  assert.ok(flashlight.nextFailure >= 6 && flashlight.nextFailure <= 14);
  const result = updateFlashlight(flashlight, flashlight.nextFailure - 0.01);
  flashlight = result.state;
  assert.equal(result.failed, false);
  assert.equal(flashlight.pattern, null);
  assert.equal(flashlight.intensity, 1);
});

test('short failure performs 2-5 quick stutters and restores full intensity', () => {
  let flashlight = toggleFlashlight(makeLantern(77, { longChance: 0 }));
  let result = updateFlashlight(flashlight, 0, { forceFailure: true });
  flashlight = result.state;
  assert.equal(result.failed, true);
  assert.equal(flashlight.pattern.kind, 'short');
  assert.ok(flashlight.pattern.total >= 2 && flashlight.pattern.total <= 5);
  let minimumIntensity = flashlight.intensity;
  for (let elapsed = 0; flashlight.pattern && elapsed < 4; elapsed += 0.01) {
    flashlight = updateFlashlight(flashlight, 0.01).state;
    minimumIntensity = Math.min(minimumIntensity, flashlight.intensity);
  }
  assert.equal(flashlight.pattern, null);
  assert.equal(flashlight.intensity, 1);
  assert.equal(minimumIntensity, 0);
});

test('long failure uses ember intensity then restores the light', () => {
  let flashlight = toggleFlashlight(makeLantern(7, { longChance: 1 }));
  flashlight = updateFlashlight(flashlight, 0, { forceFailure: true }).state;
  assert.equal(flashlight.pattern.kind, 'long');
  assert.equal(flashlight.intensity, lanternDefinition.flicker.emberLevel);
  assert.ok(flashlight.pattern.timer >= 0.3 && flashlight.pattern.timer <= 1.2);
  for (let elapsed = 0; flashlight.pattern && elapsed < 3; elapsed += 0.01) {
    flashlight = updateFlashlight(flashlight, 0.01).state;
  }
  assert.equal(flashlight.pattern, null);
  assert.equal(flashlight.intensity, 1);
});

test('flashlight failure patterns are deterministic and serializable per seed', () => {
  let first = toggleFlashlight(makeLantern(901, { longChance: 0 }));
  let second = toggleFlashlight(makeLantern(901, { longChance: 0 }));
  for (let index = 0; index < 250; index += 1) {
    const options = { forceFailure: index === 0 };
    first = updateFlashlight(first, 0.025, options).state;
    second = updateFlashlight(second, 0.025, options).state;
    assert.deepEqual(second, first);
    assert.doesNotThrow(() => JSON.stringify(first));
  }
});

test('short failure never starts more than three stutters per second', () => {
  let flashlight = toggleFlashlight(makeLantern(501, { longChance: 0, stutters: [5, 5] }));
  flashlight = updateFlashlight(flashlight, 0, { forceFailure: true }).state;
  const starts = [flashlight.clock];
  let lastPhase = flashlight.pattern.phase;
  for (let elapsed = 0; flashlight.pattern && elapsed < 4; elapsed += 0.005) {
    flashlight = updateFlashlight(flashlight, 0.005).state;
    const phase = flashlight.pattern?.phase;
    if (phase === 'dark' && lastPhase === 'gap') starts.push(flashlight.clock);
    lastPhase = phase;
  }
  for (let index = 1; index < starts.length; index += 1) {
    assert.ok(starts[index] - starts[index - 1] >= 1 / 3 - 0.006);
  }
});

test('instability shortens the stable period and reduced effects avoid full blackout', () => {
  let stable = toggleFlashlight(makeLantern(223));
  let unstable = toggleFlashlight(makeLantern(223));
  let elapsed = 0;
  while (elapsed < 5 && !unstable.pattern) {
    stable = updateFlashlight(stable, 0.05, { instability: 0 }).state;
    unstable = updateFlashlight(unstable, 0.05, { instability: 1, reducedEffects: true }).state;
    elapsed += 0.05;
  }
  assert.ok(unstable.pattern);
  assert.equal(stable.pattern, null);
  assert.ok(unstable.intensity > 0);
});

test('light-seen radius is circular and requires intensity above 0.3', () => {
  const source = { x: 10, y: 10 };
  const light = { ...makeLantern(12), on: true, intensity: 0.3 };
  assert.equal(flashlightSees(light, source, { x: 10, y: 20 }), false);
  light.intensity = 0.31;
  assert.equal(flashlightSees(light, source, { x: 10, y: 20 }), true);
  assert.equal(flashlightSees(light, source, { x: 10, y: 20 }), flashlightSees(light, source, { x: 20, y: 10 }));
  assert.ok(flashlightRadius(light, 1) > 0);
});

test('noise events include source, position and scaled radius', () => {
  assert.deepEqual(createNoise('run', { x: 12, y: 34 }), {
    type: 'ruido', source: 'run', position: { x: 12, y: 34 }, radius: 72,
  });
  assert.equal(createNoise('door', { x: 0, y: 0 }, 1.5).radius, 144);
  assert.equal(createNoise('unknown', { x: 0, y: 0 }), null);
});

test('terminal records return text and remember first and repeat reads', () => {
  const registry = readJson(path.join(PATHS.data, DATA_FILES.terminals));
  const first = readTerminal(registry, 'alojamentos-terminal-2', 'terminal');
  assert.equal(first.ok, true);
  assert.equal(first.alreadyRead, false);
  assert.match(first.record.text, /lanternas/);
  const second = readTerminal(registry, 'alojamentos-terminal-2', 'terminal', first.readIds);
  assert.equal(second.alreadyRead, true);
  assert.equal(readTerminal(registry, 'unknown', 'not-a-terminal').ok, true);
});

test('all map, power, loot, door and terminal data references validate', () => {
  const maps = fs.readdirSync(path.join(root, PATHS.maps))
    .filter(filename => /^mapa-.+\.json$/.test(filename))
    .map(filename => JSON.parse(fs.readFileSync(path.join(root, PATHS.maps, filename), 'utf8')));
  const errors = validateSystems({
    maps,
    events: readJson(path.join(PATHS.data, DATA_FILES.events)),
    sectors: readJson(path.join(PATHS.data, DATA_FILES.sectors)),
    items: readJson(path.join(PATHS.data, DATA_FILES.items)),
    terminals: readJson(path.join(PATHS.data, DATA_FILES.terminals)),
  });
  assert.deepEqual(errors, []);
});

test('event runner dispatches noise/light triggers and applies power/flashlight steps', () => {
  const source = fs.readFileSync(path.join(root, 'event-runner.js'), 'utf8');
  const scope = {
    window: {},
    localStorage: { getItem: () => null, setItem: () => {} },
  };
  vm.runInNewContext(source, scope);
  const calls = [];
  let instability = 0;
  const runner = new scope.window.EventRunner({
    events: [
      { id: 'run-noise', trigger: { type: 'ruido', source: 'run', room: 'alojamentos' }, steps: [
        { type: 'power', sector: 'habitacao', state: 'off' },
        { type: 'flashlight', instability: 0.8, forceFailure: true },
      ] },
      { id: 'light-seen', trigger: { type: 'luz_vista' }, steps: [{ type: 'flag', name: 'seen', value: true }] },
    ],
  }, {
    power: { set: (...args) => calls.push(args) },
    flashlight: { set: step => { instability = step.instability; calls.push(step); } },
    flags: { changed: (...args) => calls.push(args) },
  });
  runner.noise({ source: 'run', room: 'alojamentos', radius: 72 });
  runner.update(0);
  assert.deepEqual(calls[0], ['habitacao', 'off']);
  runner.update(0);
  assert.equal(instability, 0.8);
  assert.equal(calls[1].forceFailure, true);
  runner.queue = null;
  runner.lightSeen({ room: 'laboratorio' });
  runner.update(0);
  assert.equal(runner.flags.seen, true);
});
