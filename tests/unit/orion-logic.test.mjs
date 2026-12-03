import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';
import { DATA_FILES, PATHS } from '../../src/shared/paths.mjs';
import {
  applyDamage, circleOverlapsRect, distanceToRect, PLAYER_COLLISION_RADIUS,
  pushSpeed, relocateActor, targetsInFront,
} from '../../orion-simulation.mjs';
import { gamepadAt, gamepadCommand, keyboardCommand, mergeCommands } from '../../orion-controls.mjs';
import { validateEvents } from '../../tools/validate-events.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const definition = JSON.parse(fs.readFileSync(path.join(root, PATHS.data, DATA_FILES.events), 'utf8'));

test('J1 and J2 keyboard maps expose their required actions', () => {
  const first = keyboardCommand(new Set(['w', 'e', ' ', 'shift']));
  assert.deepEqual([first.x, first.y, first.interact, first.attack, first.run, first.flashlight], [0, -1, true, true, true, false]);
  const second = keyboardCommand(new Set(['i', 'l', 'u', 'o', 'p', 'm', 'n']), 1);
  assert.deepEqual([second.x, second.y, second.interact, second.attack, second.run, second.crouch, second.flashlight], [1, -1, true, true, true, true, true]);
});

test('gamepad uses a 0.25 dead zone and standard action buttons', () => {
  const pad = {
    axes: [0.2, -0.8],
    buttons: Array.from({ length: 16 }, () => ({ pressed: false })),
  };
  pad.buttons[0].pressed = true;
  pad.buttons[2].pressed = true;
  pad.buttons[5].pressed = true;
  pad.buttons[3].pressed = true;
  const command = gamepadCommand(pad);
  assert.deepEqual([command.x, command.y, command.interact, command.attack, command.run, command.flashlight], [0, -0.8, true, true, true, true]);
  assert.equal(gamepadAt([pad, null], 1), null);
  pad.axes[0] = 0.6;
  assert.equal(mergeCommands(keyboardCommand(new Set(['d'])), gamepadCommand(pad)).x, 0.6);
});

test('four 25-point front attacks defeat a 100-health infected', () => {
  const attacker = { x: 0, y: 0, direction: 'right' };
  const infected = { x: 40, y: 0, health: 100 };
  for (let hit = 0; hit < 4; hit++) {
    assert.deepEqual(targetsInFront(attacker, [infected]), [infected]);
    Object.assign(infected, applyDamage(infected.health, 25));
  }
  assert.equal(infected.health, 0);
  assert.equal(infected.downed, true);
  assert.deepEqual(targetsInFront(attacker, [infected]), []);
});

test('front attack excludes targets behind the player and push speed scales by weight', () => {
  const attacker = { x: 0, y: 0, direction: 'up' };
  assert.deepEqual(targetsInFront(attacker, [{ x: 0, y: 30, health: 100 }]), []);
  assert.ok(pushSpeed(5) < pushSpeed(1));
});

test('room relocation preserves both players inventory, health and flashlight', () => {
  const players = [
    { health: 70, flashlight: { radius: 100, intensity: 0.7, on: true }, inventory: ['lanterna', null], pushing: {} },
    { health: 45, flashlight: { radius: 160, intensity: 0.4, on: true }, inventory: [null, 'chave'], attack: 0.2 },
  ];
  const [first, second] = players.map((player, index) => relocateActor(player, 200 + index * 28, 300));
  assert.deepEqual([first.health, first.flashlight.intensity, first.inventory[0]], [70, 0.7, 'lanterna']);
  assert.deepEqual([second.health, second.flashlight.intensity, second.inventory[1]], [45, 0.4, 'chave']);
  assert.equal(first.pushing, null);
  assert.equal(second.attack, 0);
});

test('player collision radius fits 32px aisles between solid blocks', () => {
  const leftBlock = { x: 0, y: 0, w: 32, h: 128 };
  const rightBlock = { x: 64, y: 0, w: 32, h: 128 };
  assert.equal(PLAYER_COLLISION_RADIUS * 2 < 32, true);
  assert.equal(circleOverlapsRect(48, 64, PLAYER_COLLISION_RADIUS, leftBlock), false);
  assert.equal(circleOverlapsRect(48, 64, PLAYER_COLLISION_RADIUS, rightBlock), false);
  assert.equal(circleOverlapsRect(48, 64, 18, leftBlock), true);
});

test('armory interaction range is measured from its bounds, not its center', () => {
  const locker = { x: 128, y: 32, w: 32, h: 64 };
  assert.equal(distanceToRect(144, 108, locker), 12);
  assert.equal(distanceToRect(144, 150, locker), 54);
  assert.ok(distanceToRect(144, 108, locker) <= 52);
});

test('opening validates its types, references and requested sequence', () => {
  const maps = fs.readdirSync(path.join(root, PATHS.maps))
    .filter(file => /^mapa-.+\.json$/.test(file))
    .map(file => JSON.parse(fs.readFileSync(path.join(root, PATHS.maps, file), 'utf8')));
  assert.deepEqual(validateEvents(definition, maps), []);

  const steps = definition.events[0].steps;
  const types = steps.map(step => step.type);
  const firstRedLight = steps.findIndex(step => step.type === 'lights' && step.state === 'emergency');
  const firstMessage = steps.findIndex(step => step.type === 'pa');
  const blackout = steps.findIndex(step => step.type === 'lights' && step.state === 'off');
  const doorBang = steps.findIndex(step => step.type === 'sfx' && step.name === 'distant-door');
  const scream = steps.findIndex(step => step.type === 'sfx' && step.name === 'scream');
  const objective = steps.findIndex(step => step.type === 'objective' && step.text === 'Encontre uma lanterna');
  assert.ok(firstRedLight < firstMessage && firstMessage < blackout && blackout < doorBang && doorBang < scream && scream < objective);
  assert.ok(steps.filter(step => step.type === 'pa').every(step => step.speaker === 'TRANSMISSÃO AUTOMÁTICA — PRIORIDADE MÁXIMA'));
  assert.ok(types.includes('alarm') && types.includes('ventilation'));
  const calmDuration = steps.slice(0, firstRedLight).reduce((total, step) => {
    return total + (step.duration || step.seconds || 0);
  }, 0);
  assert.equal(calmDuration, 40);
  assert.ok(steps.filter(step => step.type === 'lights' && step.pulse).every(step => step.pulseHz <= 1));
  assert.equal(steps.some(step => step.targetRoom === 'ponte'), false);
  assert.equal(steps.some(step => step.type === 'flag' && step.name === 'chapter1Complete'), false);
  assert.ok(steps.findIndex(step => step.type === 'lockInput') < firstMessage);
  assert.ok(steps.findIndex(step => step.type === 'unlockInput') > objective);
});

test('event validator rejects unknown types and broken room references', () => {
  const invalid = {
    events: [{
      id: 'invalid',
      trigger: { type: 'onEnterRoom', room: 'missing-room' },
      steps: [{ type: 'unknown-step' }, { type: 'spawn', room: 'missing-room' }],
    }],
  };
  const errors = validateEvents(invalid, []);
  assert.equal(errors.length, 3);
});

test('PA locks control automatically and skipping releases the last PA lock', () => {
  const source = fs.readFileSync(path.join(root, 'event-runner.js'), 'utf8');
  const scope = {
    window: {},
    localStorage: { getItem: () => null, setItem: () => {} },
  };
  vm.runInNewContext(source, scope);
  let locked = false;
  const runner = new scope.window.EventRunner({
    events: [{ id: 'pa-test', steps: [
      { type: 'pa', text: 'Aviso 1', duration: 10 },
      { type: 'pa', text: 'Aviso 2', duration: 10 },
      { type: 'objective', text: 'Objetivo' },
    ] }],
  }, {
    input: { lock: value => { locked = value; }, isLocked: () => locked },
    audio: { play: () => {} },
    dialog: { show: () => {} },
    objective: { set: () => {} },
    allowSkip: () => true,
  });
  runner.start(runner.events[0]);
  runner.update(0);
  assert.equal(locked, true);
  runner.skip();
  runner.update(0);
  assert.equal(locked, true);
  runner.update(0);
  assert.equal(locked, true);
  runner.skip();
  runner.update(0);
  assert.equal(locked, false);
});
