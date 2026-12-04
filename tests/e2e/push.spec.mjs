import { test, expect, startGame, pushObjectByHold, readDebug } from './helpers.mjs';

test('empurrar: E segurado move uma caixa', async ({ page }) => {
  test.setTimeout(30_000);
  await startGame(page);
  const before = (await readDebug(page)).map.objects
    .find(object => object.id === 'alojamentos-caixa-25');
  const moved = await pushObjectByHold(page, 'alojamentos-caixa-25');
  expect(moved).not.toEqual({ x: before.x, y: before.y });
});
