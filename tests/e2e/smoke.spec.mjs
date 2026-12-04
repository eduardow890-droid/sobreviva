import { test, expect, waitForDebug } from './helpers.mjs';

test('smoke: pagina carrega, sem erros de console e debug aparece com flag', async ({ page }) => {
  test.setTimeout(30_000);
  const errors = [];
  page.on('console', message => {
    if (message.type() === 'error') errors.push(message.text());
  });
  page.on('pageerror', error => errors.push(error.message));
  await page.goto('/index.html?mode=local2&debug=1&sw=0');
  await page.locator('#orion').waitFor({ state: 'visible' });
  await waitForDebug(page, state => state.room === 'alojamentos' && state.players?.length === 2);
  expect(await page.evaluate(() => typeof window.__SOBREVIVA_DEBUG__)).toBe('object');
  expect(await page.evaluate(() => typeof window.__SOBREVIVA_DEBUG__.skipPrologue)).toBe('function');
  expect(await page.evaluate(() => typeof window.__SOBREVIVA_DEBUG__.teleportToObject)).toBe('function');
  expect(await page.evaluate(() => navigator.serviceWorker?.controller === null)).toBe(true);
  expect(errors).toEqual([]);
  const normalPage = await page.context().newPage();
  await normalPage.goto('/index.html?mode=local2&sw=0');
  await normalPage.waitForFunction(() => document.readyState === 'complete');
  expect(await normalPage.evaluate(() => typeof window.__SOBREVIVA_DEBUG__)).toBe('undefined');
  await normalPage.close();
});
