import {
  test, expect, startGame, teleportToObject, interactUntil, readDebug, waitForDebug, focusCanvas,
} from './helpers.mjs';

test('combate: quatro golpes de punho atordoam e matam um infectado comum', async ({ page }) => {
  test.setTimeout(30_000);
  await startGame(page);
  const teleported = await page.evaluate(() => (
    window.__SOBREVIVA_DEBUG__.teleportToObject('alojamentos-terminal-17')
  ));
  expect(teleported.ok).toBe(true);
  const initial = await readDebug(page);
  const player = initial.players.find(actor => actor.id === 'player1');
  const spawn = await page.evaluate(({ x, y }) => (
    window.__SOBREVIVA_DEBUG__.createEnemy('comum', x, y)
  ), { x: player.x, y: player.y + 24 });
  expect(spawn.ok, `spawn de combate: ${spawn.reason || ''}`).toBe(true);

  await focusCanvas(page);
  for (let hit = 1; hit <= 4; hit += 1) {
    await page.keyboard.down('Space');
    try {
      await waitForDebug(page, (state, data) => {
        const enemy = state.enemies.find(candidate => candidate.id === data.id);
        return enemy?.dead || enemy?.health <= data.health;
      }, { id: spawn.id, health: 100 - hit * 25 });
    } finally {
      await page.keyboard.up('Space');
    }
    if (hit < 4) {
      await waitForDebug(page, state => state.players.find(actor => actor.id === 'player1')?.attackCooldown === 0);
    }
  }

  const enemy = (await readDebug(page)).enemies.find(candidate => candidate.id === spawn.id);
  expect(enemy).toMatchObject({ health: 0, dead: true, state: 'morto' });
});

test('armas: taco equipa pelo inventário e mata um comum em três golpes', async ({ page }) => {
  test.setTimeout(30_000);
  await startGame(page);
  await teleportToObject(page, 'alojamentos-locker-4');
  await interactUntil(page, state => state.players[0].inventory.includes('taco'));
  await page.locator('#inventory-toggle').click();
  await page.locator('#inventory-content button[data-action="use"][data-slot="0"]').click();
  await waitForDebug(page, state => state.players[0].equippedWeapon === 'taco');
  await page.locator('#inventory-toggle').click();

  const teleported = await page.evaluate(() => (
    window.__SOBREVIVA_DEBUG__.teleportToObject('alojamentos-terminal-17')
  ));
  expect(teleported.ok).toBe(true);
  const player = (await readDebug(page)).players.find(actor => actor.id === 'player1');
  const spawn = await page.evaluate(({ x, y }) => (
    window.__SOBREVIVA_DEBUG__.createEnemy('comum', x, y)
  ), { x: player.x, y: player.y + 24 });
  expect(spawn.ok).toBe(true);

  await focusCanvas(page);
  for (let hit = 1; hit <= 3; hit += 1) {
    await page.keyboard.down('Space');
    try {
      await waitForDebug(page, (state, data) => {
        const enemy = state.enemies.find(candidate => candidate.id === data.id);
        return enemy?.dead || enemy?.health <= data.health;
      }, { id: spawn.id, health: 100 - hit * 45 });
    } finally {
      await page.keyboard.up('Space');
    }
    if (hit < 3) {
      await waitForDebug(page, state => state.players.find(actor => actor.id === 'player1')?.attackCooldown === 0);
    }
  }
  expect((await readDebug(page)).enemies.find(enemy => enemy.id === spawn.id))
    .toMatchObject({ health: 0, dead: true });
});
