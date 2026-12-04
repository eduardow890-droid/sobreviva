import { test, expect, startGame, openAlojamentosExit, travelTo, readDebug } from './helpers.mjs';

test('navegação: percorre Alojamentos, Convivência, Observatório e Ala Médica', async ({ page }) => {
  test.setTimeout(90_000);
  await startGame(page);
  await openAlojamentosExit(page);
  const visited = ['alojamentos'];
  for (const room of ['convivencia', 'observatorio', 'ala-medica']) {
    await travelTo(page, room);
    visited.push((await readDebug(page)).room);
  }
  expect(visited).toEqual(['alojamentos', 'convivencia', 'observatorio', 'ala-medica']);
});
