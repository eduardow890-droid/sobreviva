import { test, expect, startGame, readDebug } from './helpers.mjs';

test('prólogo: debug libera controle e inicia os dois jogadores dentro dos Alojamentos', async ({ page }) => {
  test.setTimeout(30_000);
  await startGame(page);
  const debug = await readDebug(page);
  expect(debug.objective).toBe('Encontre uma lanterna');
  expect(debug.controls.inputLocked).toBe(false);
  expect(debug.players).toHaveLength(2);
  expect(debug.players[0]).toMatchObject({ x: 112, y: 48 });
  expect(debug.players[1]).toMatchObject({ x: 272, y: 48 });
  expect(debug.players.every(player => player.y < 192)).toBe(true);
});
