import { test, expect } from './helpers.mjs';

test('opening menu starts solo play and saves interface options', async ({ page }) => {
  await page.addInitScript(() => {
    if (sessionStorage.getItem('menu-test-initialized')) return;
    localStorage.clear();
    sessionStorage.setItem('menu-test-initialized', '1');
  });
  await page.goto('/index.html?sw=0');

  await expect(page.locator('#title-screen')).toBeVisible();
  await page.locator('#title-start').click();
  await expect(page.locator('#start-panel')).toBeVisible();
  await page.locator('#open-options').click();
  await expect(page.locator('#options-panel')).toBeVisible();

  await page.locator('#volume-setting').evaluate(element => {
    element.value = '0.8';
    element.dispatchEvent(new Event('input', { bubbles: true }));
  });
  await page.locator('#captions-setting').uncheck();
  await page.locator('#reduced-effects').check();
  await page.locator('#ui-size-setting').selectOption('large');
  await page.locator('#control-side-setting').selectOption('left');
  await page.locator('#clean-hud-setting').check();

  const options = await page.evaluate(() => JSON.parse(localStorage.getItem('sobreviva.orion.options')));
  expect(options).toMatchObject({
    volume: 0.8,
    captions: false,
    reducedEffects: true,
    interfaceSize: 'large',
    controlSide: 'left',
    cleanHud: true,
  });

  await page.reload();
  await page.locator('#title-start').click();
  await page.locator('#open-options').click();
  await expect(page.locator('#volume-setting')).toHaveValue('0.8');
  await expect(page.locator('#captions-setting')).not.toBeChecked();
  await expect(page.locator('#reduced-effects')).toBeChecked();
  await expect(page.locator('html')).toHaveClass(/ui-large/);
  await expect(page.locator('html')).toHaveClass(/controls-left/);
  await expect(page.locator('html')).toHaveClass(/clean-hud/);

  await page.locator('#options-panel [data-close="options-panel"]').click();
  await page.locator('#new-game').click();
  await expect(page.locator('body')).not.toHaveClass(/menu-state/);
  await expect(page.locator('#title-screen')).toBeHidden();
});
