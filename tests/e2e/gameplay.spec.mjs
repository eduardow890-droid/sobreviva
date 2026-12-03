import { createServer } from 'node:http';
import { access, readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { expect, test } from '@playwright/test';
import { PATHS } from '../../src/shared/paths.mjs';
import { circleOverlapsRect, distanceToRect } from '../../src/shared/orion-simulation.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const publicRoot = path.resolve(root, PATHS.public);
const mime = new Map([
  ['.css', 'text/css'],
  ['.html', 'text/html'],
  ['.ico', 'image/x-icon'],
  ['.json', 'application/json'],
  ['.js', 'text/javascript'],
  ['.mjs', 'text/javascript'],
  ['.png', 'image/png'],
  ['.svg', 'image/svg+xml'],
  ['.webmanifest', 'application/manifest+json'],
]);

async function fileExists(filename) {
  try {
    await access(filename);
    return true;
  } catch (error) {
    if (error.code === 'ENOENT') return false;
    throw error;
  }
}

let server;
let baseUrl;

test.beforeAll(async () => {
  server = createServer(async (request, response) => {
    const url = new URL(request.url || '/', 'http://localhost');
    const relative = decodeURIComponent(url.pathname).replace(/^\/+/, '') || 'index.html';
    const publicTarget = path.resolve(publicRoot, relative);
    const fallbackTarget = path.resolve(root, relative);
    const target = publicTarget.startsWith(`${publicRoot}${path.sep}`) && await fileExists(publicTarget)
      ? publicTarget
      : fallbackTarget;
    if (target !== root && !target.startsWith(`${root}${path.sep}`)) {
      response.writeHead(403).end('Forbidden');
      return;
    }
    try {
      const body = await readFile(target);
      response.writeHead(200, {
        'content-type': mime.get(path.extname(target)) || 'application/octet-stream',
        'cache-control': 'no-store',
      });
      response.end(body);
    } catch (error) {
      if (error.code !== 'ENOENT') throw error;
      response.writeHead(404).end('Not found');
    }
  });
  await new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', resolve);
  });
  const address = server.address();
  baseUrl = `http://127.0.0.1:${address.port}`;
});

test.afterAll(async () => {
  if (server) await new Promise((resolve, reject) => server.close(error => error ? reject(error) : resolve()));
});

function isWalkable(point, map) {
  if (point.x < 20 || point.y < 20 || point.x > map.width - 20 || point.y > map.height - 20) return false;
  const solids = [
    ...(map.collisions || []),
    ...(map.objects || []).filter(object => object.solid && !(object.type === 'door' && object.state === 'open')),
  ];
  return solids.every(rect => !circleOverlapsRect(point.x, point.y, 12, rect));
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
  if (!destination) throw new Error('Nao foi encontrado caminho livre ate o alvo do teste.');
  const path = [];
  let cursor = `${destination.x},${destination.y}`;
  while (previous.get(cursor)) {
    const node = previous.get(cursor);
    path.push(node.key);
    cursor = node.from;
  }
  return path.reverse();
}

async function moveKeys(page, path) {
  for (let index = 0; index < path.length;) {
    const key = path[index];
    let end = index + 1;
    while (path[end] === key) end += 1;
    await page.keyboard.down(key);
    await page.waitForTimeout((end - index) * 8 / 72 * 1000 + 16);
    await page.keyboard.up(key);
    index = end;
  }
}

async function moveToPoint(page, goal, tolerance = 6) {
  const isGoal = typeof goal === 'function'
    ? goal
    : point => Math.abs(point.x - goal.x) <= tolerance && Math.abs(point.y - goal.y) <= tolerance;
  for (let attempt = 0; attempt < 40; attempt += 1) {
    const debug = await page.evaluate(() => window.__SOBREVIVA_DEBUG__);
    if (isGoal(debug.players[0])) return;
    await moveKeys(page, shortestKeyPath(debug.players[0], isGoal, debug.map).slice(0, 12));
  }
  throw new Error('O jogador nao conseguiu chegar ao ponto do teste.');
}

async function moveToInteraction(page, objectId) {
  for (let attempt = 0; attempt < 40; attempt += 1) {
    const debug = await page.evaluate(() => window.__SOBREVIVA_DEBUG__);
    const target = debug.map.objects.find(object => object.id === objectId);
    expect(target, `objeto ${objectId}`).toBeTruthy();
    const isGoal = point => {
      const targetDistance = distanceToRect(point.x, point.y, target);
      if (targetDistance > 51) return false;
      const nearer = debug.map.objects
        .filter(object => object.interaction)
        .some(object => object.id !== target.id && distanceToRect(point.x, point.y, object) < targetDistance - 2);
      return !nearer;
    };
    if (isGoal(debug.players[0])) return;
    await moveKeys(page, shortestKeyPath(debug.players[0], isGoal, debug.map).slice(0, 12));
  }
  const last = await page.evaluate(() => window.__SOBREVIVA_DEBUG__);
  const target = last.map.objects.find(object => object.id === objectId);
  throw new Error(`O jogador nao conseguiu alcançar ${objectId}; posição (${last.players[0].x}, ${last.players[0].y}), distância ${distanceToRect(last.players[0].x, last.players[0].y, target)}.`);
}

async function interact(page) {
  await page.keyboard.down('e');
  await page.waitForTimeout(100);
  await page.keyboard.up('e');
  await page.waitForTimeout(120);
}

async function enterConnector(page) {
  let debug = await page.evaluate(() => window.__SOBREVIVA_DEBUG__);
  const connector = debug.transition.connector;
  expect(connector).toBeTruthy();
  const pointInside = point => point.x >= connector.x - 12 && point.x <= connector.x + connector.w + 12
    && point.y >= connector.y - 12 && point.y <= connector.y + connector.h + 12;
  if (!debug.transition.armed) {
    const shouldLeave = debug.players.filter(pointInside);
    if (shouldLeave.length) {
      if (shouldLeave.some(player => player.id === 'player1')) await page.keyboard.down('w');
      if (shouldLeave.some(player => player.id === 'player2')) await page.keyboard.down('i');
      await page.waitForTimeout(1200);
      await page.keyboard.up('w');
      await page.keyboard.up('i');
    }
  }
  await expect.poll(async () => page.evaluate(() => window.__SOBREVIVA_DEBUG__.transition.armed)).toBe(true);
  debug = await page.evaluate(() => window.__SOBREVIVA_DEBUG__);
  if (!debug.transition.open) await moveToPoint(page, pointInside);
  await expect(page.locator('#ship-map-panel')).toBeVisible({ timeout: 5000 });
}

async function selectDestination(page, roomId) {
  await page.locator(`#ship-destinations button[data-room="${roomId}"]`).click();
  await expect.poll(async () => page.evaluate(() => window.__SOBREVIVA_DEBUG__?.room)).toBe(roomId);
  await expect(page.locator('#ship-map-panel')).toBeHidden();
}

async function travel(page, destination) {
  await enterConnector(page);
  await selectDestination(page, destination);
}

test('local gameplay navigates, persists room state and resumes after reload', async ({ page }) => {
  const pageErrors = [];
  page.on('pageerror', error => pageErrors.push(error.message));
  await page.goto(`${baseUrl}/index.html?mode=local2&debug=1`);
  await expect.poll(async () => page.evaluate(() => window.__SOBREVIVA_DEBUG__?.room)).toBe('alojamentos');

  await page.locator('#skip-prologue').click();
  await expect(page.locator('#objective')).toContainText('Encontre uma lanterna');
  await moveToInteraction(page, 'alojamentos-porta-btn-dentro');
  await interact(page);
  await expect.poll(async () => page.evaluate(() => window.__SOBREVIVA_DEBUG__.map.objects.find(object => object.id === 'alojamentos-porta').state)).toBe('open');
  await moveToInteraction(page, 'alojamentos-locker-1');
  await interact(page);
  await expect.poll(async () => page.evaluate(() => window.__SOBREVIVA_DEBUG__.players[0].inventory[0])).toBe('lanterna');

  await page.locator('#inventory-toggle').click();
  await page.locator('#inventory-content button[data-action="use"]').first().click();
  await expect.poll(async () => page.evaluate(() => window.__SOBREVIVA_DEBUG__.players[0].flashlight.has)).toBe(true);
  await page.locator('#inventory-panel [data-close]').click();
  await page.keyboard.down('f');
  await page.waitForTimeout(100);
  await page.keyboard.up('f');
  await expect.poll(async () => page.evaluate(() => window.__SOBREVIVA_DEBUG__.players[0].flashlight.on)).toBe(true);
  await page.locator('#inventory-toggle').click();
  await expect(page.locator('#inventory-content')).toContainText('Lanterna');
  await page.locator('#inventory-panel [data-close]').click();

  await travel(page, 'convivencia');
  await moveToInteraction(page, 'convivencia-porta');
  await interact(page);
  await expect(page.locator('#dialog')).toContainText('Cartao de nivel 1 necessario');
  expect((await page.evaluate(() => window.__SOBREVIVA_DEBUG__.map.objects.find(object => object.id === 'convivencia-porta').state))).toBe('closed');
  await travel(page, 'alojamentos');

  await moveToInteraction(page, 'alojamentos-locker-7');
  await interact(page);
  await expect.poll(async () => page.evaluate(() => window.__SOBREVIVA_DEBUG__.players[0].keyItems.includes('cartao_nivel_1'))).toBe(true);
  await travel(page, 'convivencia');
  await moveToInteraction(page, 'convivencia-porta');
  await interact(page);
  await expect.poll(async () => page.evaluate(() => window.__SOBREVIVA_DEBUG__.map.objects.find(object => object.id === 'convivencia-porta').state)).toBe('open');

  await travel(page, 'observatorio');
  await travel(page, 'ala-medica');
  await moveToInteraction(page, 'ala-medica-porta');
  await interact(page);
  await expect.poll(async () => page.evaluate(() => window.__SOBREVIVA_DEBUG__.map.objects.find(object => object.id === 'ala-medica-porta').state)).toBe('open');
  await moveToInteraction(page, 'ala-medica-terminal-13');
  await interact(page);
  await expect(page.locator('#terminal-panel')).toBeVisible();
  await expect(page.locator('#terminal-text')).not.toBeEmpty();
  await expect.poll(async () => page.evaluate(() => Object.keys(window.__SOBREVIVA_DEBUG__.flags).some(key => key === 'terminalRead:ala-medica-terminal-13'))).toBe(true);
  await page.locator('#terminal-panel [data-close]').click();

  await travel(page, 'observatorio');
  await travel(page, 'convivencia');
  await travel(page, 'alojamentos');
  await moveToPoint(page, { x: 80, y: 460 });
  const boxBefore = await page.evaluate(() => {
    const box = window.__SOBREVIVA_DEBUG__.map.objects.find(object => object.id === 'alojamentos-caixa-25');
    return { x: box.x, y: box.y };
  });
  await page.keyboard.down('e');
  await page.keyboard.down('w');
  await page.waitForTimeout(950);
  await page.keyboard.up('w');
  await page.keyboard.up('e');
  await expect.poll(async () => page.evaluate(() => {
    const box = window.__SOBREVIVA_DEBUG__.map.objects.find(object => object.id === 'alojamentos-caixa-25');
    return box.x !== boxBefore.x || box.y !== boxBefore.y;
  })).toBe(true);
  const movedBox = await page.evaluate(() => {
    const box = window.__SOBREVIVA_DEBUG__.map.objects.find(object => object.id === 'alojamentos-caixa-25');
    return { x: box.x, y: box.y };
  });

  await page.reload();
  await expect(page.locator('#continue-game')).toBeVisible();
  await page.locator('#continue-game').click();
  await expect.poll(async () => page.evaluate(() => window.__SOBREVIVA_DEBUG__?.room)).toBe('alojamentos');
  await expect.poll(async () => page.evaluate(() => window.__SOBREVIVA_DEBUG__.map.objects.find(object => object.id === 'alojamentos-caixa-25').x)).toBe(movedBox.x);
  await expect.poll(async () => page.evaluate(() => window.__SOBREVIVA_DEBUG__.world.rooms.convivencia.objects.find(object => object.id === 'convivencia-porta').state)).toBe('open');
  await expect.poll(async () => page.evaluate(() => Object.keys(window.__SOBREVIVA_DEBUG__.flags).includes('terminalRead:ala-medica-terminal-13'))).toBe(true);
  expect(await page.evaluate(() => window.__SOBREVIVA_DEBUG__.players[0].flashlight.on)).toBe(true);
  expect(pageErrors).toEqual([]);
});
