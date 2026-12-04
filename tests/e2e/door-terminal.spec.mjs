import {
  test, expect, startGame, teleportToObject, interactUntil, openAlojamentosExit, travelTo,
} from './helpers.mjs';

test('porta e terminal: cartão é exigido, porta abre com cartão e gravação é lida', async ({ page }) => {
  test.setTimeout(90_000);
  await startGame(page);
  await openAlojamentosExit(page);
  await travelTo(page, 'convivencia');
  await teleportToObject(page, 'convivencia-porta');
  await interactUntil(page, state => state.dialog.includes('Cartao de nivel 1 necessario'));
  await expect.poll(async () => page.evaluate(() => window.__SOBREVIVA_DEBUG__.map.objects
    .find(object => object.id === 'convivencia-porta').state)).toBe('closed');

  await travelTo(page, 'alojamentos');
  await teleportToObject(page, 'alojamentos-locker-7');
  await interactUntil(page, state => state.players[0].keyItems.includes('cartao_nivel_1'));
  await travelTo(page, 'convivencia');
  await teleportToObject(page, 'convivencia-porta');
  await interactUntil(page, state => state.map.objects.find(object => object.id === 'convivencia-porta').state === 'open');

  await travelTo(page, 'observatorio');
  await travelTo(page, 'ala-medica');
  await teleportToObject(page, 'ala-medica-porta');
  await interactUntil(page, state => state.map.objects.find(object => object.id === 'ala-medica-porta').state === 'open');
  await teleportToObject(page, 'ala-medica-terminal-13');
  await interactUntil(page, state => state.flags['terminalRead:ala-medica-terminal-13'] === true);
  await page.locator('#terminal-panel').waitFor({ state: 'visible' });
  await expect(page.locator('#terminal-text')).not.toBeEmpty();
});
