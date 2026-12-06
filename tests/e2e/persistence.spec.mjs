import {
  test, expect, startGame, openAlojamentosExit, pushObjectByHold,
  teleportToObject, interactUntil, travelTo, readDebug,
} from './helpers.mjs';

test('persistência: conserva caixa e porta ao voltar e continuar após reload', async ({ page }) => {
  test.setTimeout(180_000);
  await startGame(page);
  const movedBox = await pushObjectByHold(page, 'alojamentos-caixa-25');
  await openAlojamentosExit(page);
  await travelTo(page, 'convivencia');
  await teleportToObject(page, 'convivencia-porta');
  await interactUntil(page, state => state.dialog.includes('Cartao de nivel 1 necessario'));
  await travelTo(page, 'alojamentos');
  await teleportToObject(page, 'alojamentos-locker-7');
  await interactUntil(page, state => state.players[0].keyItems.includes('cartao_nivel_1'));
  await travelTo(page, 'convivencia');
  await teleportToObject(page, 'convivencia-porta');
  await interactUntil(page, state => state.map.objects.find(object => object.id === 'convivencia-porta').state === 'open');
  await travelTo(page, 'alojamentos');

  let debug = await readDebug(page);
  expect(debug.map.objects.find(object => object.id === 'alojamentos-caixa-25')).toMatchObject(movedBox);
  expect(debug.world.rooms.convivencia.objects.find(object => object.id === 'convivencia-porta').state).toBe('open');
  await page.reload();
  await page.locator('#continue-game').waitFor({ state: 'visible' });
  await page.locator('#continue-game').click();
  await page.waitForFunction(() => window.__SOBREVIVA_DEBUG__?.room === 'alojamentos'
    && !window.__SOBREVIVA_DEBUG__.transition.transitioning
    && window.__SOBREVIVA_DEBUG__.controls.gameActive
    && window.__SOBREVIVA_DEBUG__.panels.start === false);
  debug = await readDebug(page);
  expect(debug.map.objects.find(object => object.id === 'alojamentos-caixa-25')).toMatchObject(movedBox);
  expect(debug.world.rooms.convivencia.objects.find(object => object.id === 'convivencia-porta').state).toBe('open');
});
