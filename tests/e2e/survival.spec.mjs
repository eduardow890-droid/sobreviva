import {
  test, expect, startGame, teleportToObject, interactUntil, readDebug, waitForDebug, focusCanvas,
} from './helpers.mjs';

test('esconderijo: esconder-se em armário gera ruído e vira ponto de investigação', async ({ page }) => {
  test.setTimeout(30_000);
  await startGame(page);
  await teleportToObject(page, 'alojamentos-locker-1');
  await interactUntil(page, state => state.map.objects.find(object => object.id === 'alojamentos-locker-1')?.open);
  await teleportToObject(page, 'alojamentos-terminal-17', 'player2');

  const player = (await readDebug(page)).players.find(actor => actor.id === 'player1');
  const enemy = await page.evaluate(({ x, y }) => (
    window.__SOBREVIVA_DEBUG__.createEnemy('comum', x, y)
  ), { x: player.x, y: player.y + 24 });
  expect(enemy.ok).toBe(true);

  await focusCanvas(page);
  await page.keyboard.down('h');
  try {
    await waitForDebug(page, state => state.players.find(actor => actor.id === 'player1')?.hidden);
  } finally {
    await page.keyboard.up('h');
  }
  await waitForDebug(page, (state, data) => (
    state.dialog.includes('encontrou o esconderijo')
    && !state.players.find(actor => actor.id === 'player1')?.hidden
    && state.enemies.some(candidate => candidate.id === data.id)
  ), { id: enemy.id });
});

test('arremesso: lata sai do inventário, cai no mapa e atrai o infectado', async ({ page }) => {
  test.setTimeout(30_000);
  await startGame(page);
  await teleportToObject(page, 'alojamentos-locker-10');
  await interactUntil(page, state => state.players[0].inventory.includes('lata'));

  const enemy = await page.evaluate(() => window.__SOBREVIVA_DEBUG__.createEnemy('comum'));
  expect(enemy.ok).toBe(true);

  await focusCanvas(page);
  await page.keyboard.down('g');
  try {
    await waitForDebug(page, (state, data) => (
      !state.players[0].inventory.includes('lata')
      && state.map.objects.some(object => object.itemPickup && object.loot?.includes('lata'))
      && state.enemies.find(candidate => candidate.id === data.id)?.alert > 0
    ), { id: enemy.id });
  } finally {
    await page.keyboard.up('g');
  }
});

test('reviver: parceiro mantém E segurado por três segundos para levantar o caído', async ({ page }) => {
  test.setTimeout(45_000);
  await startGame(page);
  await teleportToObject(page, 'alojamentos-terminal-17', 'player1');
  await teleportToObject(page, 'alojamentos-terminal-2', 'player2');

  const enemy = await page.evaluate(() => window.__SOBREVIVA_DEBUG__.createEnemy('mutante'));
  expect(enemy.ok).toBe(true);
  await page.evaluate(() => window.__SOBREVIVA_DEBUG__.forceNoise('run', 300));
  await waitForDebug(page, state => state.players.find(actor => actor.id === 'player1')?.downed, null, 25_000);

  expect((await readDebug(page)).players.find(actor => actor.id === 'player2').downed).toBe(false);
  await teleportToObject(page, 'alojamentos-terminal-17', 'player1');
  await teleportToObject(page, 'alojamentos-terminal-17', 'player2');
  await focusCanvas(page);
  await page.keyboard.down('u');
  try {
    await waitForDebug(page, state => {
      const partner = state.players.find(actor => actor.id === 'player1');
      return !partner?.downed && partner?.health === 30;
    }, null, 8_000);
  } finally {
    await page.keyboard.up('u');
  }
});

test('fim de partida: ambos caídos abre a tela de reinício', async ({ page }) => {
  test.setTimeout(60_000);
  await startGame(page);
  await teleportToObject(page, 'alojamentos-terminal-17', 'player1');
  await teleportToObject(page, 'alojamentos-terminal-2', 'player2');
  const enemy = await page.evaluate(() => window.__SOBREVIVA_DEBUG__.createEnemy('mutante'));
  expect(enemy.ok).toBe(true);
  await page.evaluate(() => window.__SOBREVIVA_DEBUG__.forceNoise('run', 300));
  await waitForDebug(page, state => state.players.find(actor => actor.id === 'player1')?.downed, null, 25_000);

  await teleportToObject(page, 'alojamentos-terminal-17', 'player2');
  await waitForDebug(page, state => state.players.every(actor => actor.downed)
    && state.transition.gameOver && state.panels.gameOver, null, 25_000);
});
