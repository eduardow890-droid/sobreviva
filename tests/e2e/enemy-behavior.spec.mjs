import { test, expect, startGame, readDebug, waitForDebug } from './helpers.mjs';

test('infectados: ruído acorda tipos ocultos e luz eleva o alerta', async ({ page }) => {
  test.setTimeout(30_000);
  await startGame(page);

  const created = await page.evaluate(() => {
    const debug = window.__SOBREVIVA_DEBUG__;
    return {
      crawler: debug.createEnemy('rastejante', 112, 96),
      dormant: debug.createEnemy('adormecido', 112, 96),
    };
  });
  expect(created.crawler.ok).toBe(true);
  expect(created.dormant.ok).toBe(true);

  let state = await readDebug(page);
  const crawlerId = created.crawler.id;
  const dormantId = created.dormant.id;
  expect(state.enemies.find(enemy => enemy.id === crawlerId)).toMatchObject({ state: 'oculto', hidden: true });
  expect(state.enemies.find(enemy => enemy.id === dormantId)).toMatchObject({ state: 'dormindo', sleeping: true });

  await page.evaluate(() => window.__SOBREVIVA_DEBUG__.forceNoise('steps', 120));
  await waitForDebug(page, (debug, ids) => {
    const crawler = debug.enemies.find(enemy => enemy.id === ids.crawler);
    const dormant = debug.enemies.find(enemy => enemy.id === ids.dormant);
    return crawler?.state === 'investigar' && dormant?.state === 'investigar'
      && !crawler.hidden && !dormant.sleeping;
  }, { crawler: crawlerId, dormant: dormantId });

  const common = await page.evaluate(() => window.__SOBREVIVA_DEBUG__.createEnemy('comum', 144, 112));
  expect(common.ok).toBe(true);
  for (let attempt = 0; attempt < 6; attempt += 1) {
    await page.evaluate(() => window.__SOBREVIVA_DEBUG__.forceLight(1));
  }
  await waitForDebug(page, (debug, id) => {
    const common = debug.enemies.find(enemy => enemy.id === id);
    return common?.alert >= 0.35 && common?.state === 'investigar';
  }, common.id);

  state = await readDebug(page);
  const mutant = await page.evaluate(() => window.__SOBREVIVA_DEBUG__.createEnemy('mutante'));
  expect(mutant.ok).toBe(true);
  await waitForDebug(page, (debug, id) => debug.enemies.some(enemy => (
    enemy.id === id && enemy.health > 100 && enemy.scale > 1
  )), mutant.id);
});
