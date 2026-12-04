import { test, expect, startGame, teleportToObject, interactUntil, readDebug } from './helpers.mjs';

test('inventário: abre, larga e recolhe um item', async ({ page }) => {
  test.setTimeout(30_000);
  await startGame(page);
  await teleportToObject(page, 'alojamentos-locker-1');
  await interactUntil(page, state => state.players[0].inventory.includes('lanterna'));
  await page.locator('#inventory-toggle').click();
  await page.locator('#inventory-panel').waitFor({ state: 'visible' });
  await expect(page.locator('#inventory-content')).toContainText('Lanterna');
  await page.locator('#inventory-content button[data-action="drop"]').first().click();
  await expect.poll(async () => (await readDebug(page)).players[0].inventory[0]).toBeNull();
  const dropped = (await readDebug(page)).map.objects.find(object => object.itemPickup && object.loot?.includes('lanterna'));
  expect(dropped).toBeTruthy();
  await page.locator('#inventory-panel [data-close]').click();
  await teleportToObject(page, dropped.id);
  await interactUntil(page, state => state.players[0].inventory.includes('lanterna'));
  await expect.poll(async () => (await readDebug(page)).map.objects.some(object => object.id === dropped.id)).toBe(false);
  await page.locator('#inventory-toggle').click();
  await page.locator('#inventory-panel').waitFor({ state: 'visible' });
  await page.locator('#inventory-panel [data-close]').click();
  await page.locator('#inventory-panel').waitFor({ state: 'hidden' });
});
