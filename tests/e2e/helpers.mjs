import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { test as base, expect } from '@playwright/test';
import { distanceToRect } from '../../src/shared/orion-simulation.mjs';

export const test = base.extend({
  page: async ({ page }, use, testInfo) => {
    await use(page);
    if (testInfo.status === testInfo.expectedStatus) return;
    await mkdir(testInfo.outputDir, { recursive: true });
    const screenshotPath = testInfo.outputPath('failure.png');
    await page.screenshot({ path: screenshotPath, fullPage: true }).catch(error => {
      console.error(`Falha ao salvar screenshot do teste: ${error.message}`);
    });
    await testInfo.attach('failure-screenshot', { path: screenshotPath }).catch(() => {});
    let debugState;
    try {
      debugState = await page.evaluate(() => JSON.stringify(window.__SOBREVIVA_DEBUG__ || null, null, 2));
    } catch (error) {
      debugState = JSON.stringify({ captureError: error.message }, null, 2);
    }
    const debugPath = testInfo.outputPath('debug-state.json');
    await writeFile(debugPath, debugState);
    await testInfo.attach('debug-state', { path: debugPath, contentType: 'application/json' });
  },
});

export { expect };

export async function waitForDebug(page, predicate, arg = null, timeout = 8_000) {
  await page.waitForFunction(({ source, value }) => {
    const debug = window.__SOBREVIVA_DEBUG__;
    if (!debug) return false;
    return new Function('state', 'value', `return (${source})(state, value)`)(debug, value);
  }, { source: predicate.toString(), value: arg }, { timeout });
}

export async function readDebug(page) {
  return page.evaluate(() => window.__SOBREVIVA_DEBUG__
    ? JSON.parse(JSON.stringify(window.__SOBREVIVA_DEBUG__))
    : null);
}

export async function startGame(page) {
  await page.addInitScript(() => {
    if (sessionStorage.getItem('sobreviva-e2e-started')) return;
    localStorage.clear();
    sessionStorage.setItem('sobreviva-e2e-started', '1');
  });
  await page.goto('/index.html?mode=local2&debug=1&sw=0');
  await waitForDebug(page, state => state.room === 'alojamentos' && state.players?.length === 2);
  const result = await page.evaluate(() => window.__SOBREVIVA_DEBUG__.skipPrologue());
  expect(result).toMatchObject({ ok: true });
  await waitForDebug(page, state => state.objective === 'Encontre uma lanterna' && !state.controls.inputLocked);
  await focusCanvas(page);
}

export async function focusCanvas(page) {
  await page.locator('#orion').click({ position: { x: 8, y: 8 } });
}

export async function teleportToObject(page, objectId, playerId = 'player1') {
  const result = await page.evaluate(({ id, player }) => (
    window.__SOBREVIVA_DEBUG__.teleportToObject(id, player)
  ), { id: objectId, player: playerId });
  expect(result, `teleporte para ${objectId}`).toMatchObject({ ok: true });
  return result.position;
}

export async function openAlojamentosExit(page) {
  await teleportToObject(page, 'alojamentos-porta-btn-dentro');
  await interactUntil(page, state => (
    state.map.objects.find(object => object.id === 'alojamentos-porta')?.state === 'open'
  ));
}

export async function pushObjectByHold(page, objectId) {
  const before = (await readDebug(page)).map.objects.find(object => object.id === objectId);
  expect(before, `objeto empurrável ${objectId}`).toBeTruthy();
  const position = await teleportToObject(page, objectId);
  const key = position.x < before.x ? 'd'
    : position.x > before.x + before.w ? 'a'
      : position.y < before.y ? 's' : 'w';
  await focusCanvas(page);
  await page.keyboard.down('e');
  await page.keyboard.down(key);
  try {
    await waitForDebug(page, (state, original) => {
      const current = state.map.objects.find(object => object.id === original.id);
      return current.x !== original.x || current.y !== original.y;
    }, { id: objectId, x: before.x, y: before.y }, 6_000);
  } finally {
    await page.keyboard.up(key);
    await page.keyboard.up('e');
  }
  const moved = (await readDebug(page)).map.objects.find(object => object.id === objectId);
  return { x: moved.x, y: moved.y };
}

export async function interactUntil(page, predicate, arg = null) {
  await focusCanvas(page);
  await page.keyboard.down('e');
  try {
    await waitForDebug(page, predicate, arg);
  } finally {
    await page.keyboard.up('e');
  }
}

function isWalkable(point, map) {
  if (point.x < 20 || point.y < 20 || point.x > map.width - 20 || point.y > map.height - 20) return false;
  const solids = [
    ...(map.collisions || []),
    ...(map.objects || []).filter(object => object.solid && !(object.type === 'door' && object.state === 'open')),
  ];
  return solids.every(rect => {
    const x = Math.max(rect.x, Math.min(point.x, rect.x + rect.w));
    const y = Math.max(rect.y, Math.min(point.y, rect.y + rect.h));
    return Math.hypot(point.x - x, point.y - y) >= 12;
  });
}

function shortestKeyPath(start, goal, map) {
  const step = 8;
  const queue = [start];
  const previous = new Map([[`${start.x},${start.y}`, null]]);
  const directions = [
    { key: 'w', dx: 0, dy: -step },
    { key: 's', dx: 0, dy: step },
    { key: 'a', dx: -step, dy: 0 },
    { key: 'd', dx: step, dy: 0 },
  ];
  let destination = null;
  for (let cursor = 0; cursor < queue.length; cursor += 1) {
    const point = queue[cursor];
    if (goal(point)) {
      destination = point;
      break;
    }
    for (const direction of directions) {
      const next = { x: point.x + direction.dx, y: point.y + direction.dy };
      const key = `${next.x},${next.y}`;
      if (previous.has(key) || !isWalkable(next, map)) continue;
      previous.set(key, { from: `${point.x},${point.y}`, key: direction.key });
      queue.push(next);
    }
  }
  if (!destination) throw new Error('BFS nao encontrou caminho livre no mapa atual.');
  const path = [];
  let cursor = `${destination.x},${destination.y}`;
  while (previous.get(cursor)) {
    const node = previous.get(cursor);
    path.push(node.key);
    cursor = node.from;
  }
  return path.reverse();
}

function actorKey(key, playerId) {
  return playerId === 'player2' ? ({ w: 'i', s: 'k', a: 'j', d: 'l' })[key] : key;
}

export async function moveActorByBfs(page, playerId, goal) {
  for (let attempt = 0; attempt < 160; attempt += 1) {
    const debug = await readDebug(page);
    const actor = debug.players.find(player => player.id === playerId);
    expect(actor, `jogador ${playerId}`).toBeTruthy();
    if (goal(actor)) return;
    let path;
    try {
      path = shortestKeyPath(actor, goal, debug.map);
    } catch (error) {
      throw new Error(`BFS sem rota em ${debug.room} para ${playerId} (${actor.x}, ${actor.y}); ${error.message}`);
    }
    const direction = path[0];
    let length = 1;
    while (path[length] === direction && length < 3) length += 1;
    const key = actorKey(direction, playerId);
    const before = { x: actor.x, y: actor.y };
    await focusCanvas(page);
    await page.keyboard.down(key);
    try {
      await page.waitForFunction(({ id, directionKey, origin }) => {
        const actorState = window.__SOBREVIVA_DEBUG__?.players.find(player => player.id === id);
        if (!actorState) return false;
        const delta = ({ w: [0, -1], s: [0, 1], a: [-1, 0], d: [1, 0] })[directionKey];
        return (actorState.x - origin.x) * delta[0] + (actorState.y - origin.y) * delta[1] >= 5
          || window.__SOBREVIVA_DEBUG__?.transition.open;
      }, { id: playerId, directionKey: direction, origin: before }, { timeout: 1_500 });
    } finally {
      await page.keyboard.up(key);
    }
    if (length > 1) {
      const current = await readDebug(page);
      const moved = current.players.find(player => player.id === playerId);
      if (goal(moved)) return;
    }
  }
  const debug = await readDebug(page);
  const actor = debug.players.find(player => player.id === playerId);
  throw new Error(`BFS nao levou ${playerId} ao destino em ${debug.room}; posição (${actor.x}, ${actor.y}).`);
}

export async function moveToPointByBfs(page, point, tolerance = 10) {
  await moveActorByBfs(page, 'player1', actor => Math.hypot(actor.x - point.x, actor.y - point.y) <= tolerance);
}

export async function moveToInteractionByBfs(page, objectId, playerId = 'player1') {
  for (let attempt = 0; attempt < 100; attempt += 1) {
    const debug = await readDebug(page);
    const actor = debug.players.find(player => player.id === playerId);
    const target = debug.map.objects.find(object => object.id === objectId);
    expect(target, `objeto ${objectId}`).toBeTruthy();
    const targetDistance = distanceToRect(actor.x, actor.y, target);
    const nearest = debug.map.objects
      .filter(object => object.interaction)
      .reduce((best, object) => {
        const distance = distanceToRect(actor.x, actor.y, object);
        return !best || distance < best.distance ? { id: object.id, distance } : best;
      }, null);
    if (targetDistance <= 48 && nearest?.id === objectId) return;
    await moveActorByBfs(page, playerId, point => {
      const distance = distanceToRect(point.x, point.y, target);
      return distance <= 44 && !debug.map.objects
        .filter(object => object.interaction && object.id !== objectId)
        .some(object => distanceToRect(point.x, point.y, object) < distance - 2);
    });
  }
  throw new Error(`BFS nao alcançou o objeto interativo ${objectId}.`);
}

function inside(point, rect, margin = 0) {
  return point.x >= rect.x - margin && point.x <= rect.x + rect.w + margin
    && point.y >= rect.y - margin && point.y <= rect.y + rect.h + margin;
}

export async function enterConnector(page) {
  let debug = await readDebug(page);
  if (debug.transition.open) return;
  const connector = debug.transition.connector;
  expect(connector).toBeTruthy();
  for (const actor of debug.players) {
    if (inside(actor, connector, 12)) {
      await moveActorByBfs(page, actor.id, point => !inside(point, connector, 12));
    }
  }
  await waitForDebug(page, state => state.transition.armed);
  await moveActorByBfs(page, 'player1', point => inside(point, connector, 12));
  await page.locator('#ship-map-panel').waitFor({ state: 'visible' });
}

export async function travelTo(page, roomId) {
  await enterConnector(page);
  await page.locator(`#ship-destinations button[data-room="${roomId}"]`).click();
  await waitForDebug(page, (state, expectedRoom) => (
    state.room === expectedRoom && !state.transition.transitioning
  ), roomId);
  await page.locator('#ship-map-panel').waitFor({ state: 'hidden' });
}
