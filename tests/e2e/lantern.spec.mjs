import { test, expect, startGame, teleportToObject, interactUntil, focusCanvas, waitForDebug } from './helpers.mjs';

test('lanterna: coleta no armário e liga com F', async ({ page }) => {
  test.setTimeout(30_000);
  await startGame(page);
  await teleportToObject(page, 'alojamentos-locker-1');
  await interactUntil(page, state => state.players[0].inventory.includes('lanterna'));
  await focusCanvas(page);
  await page.keyboard.down('f');
  try {
    await waitForDebug(page, state => state.players[0].flashlight.on);
  } finally {
    await page.keyboard.up('f');
  }
  const debug = await page.evaluate(() => JSON.parse(JSON.stringify(window.__SOBREVIVA_DEBUG__)));
  expect(debug.players[0].inventory).toContain('lanterna');
  expect(debug.players[0].flashlight.has).toBe(true);
  expect(debug.players[0].flashlight.on).toBe(true);
});
