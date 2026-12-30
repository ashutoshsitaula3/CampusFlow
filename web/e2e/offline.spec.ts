import { expect, test } from '@playwright/test';

test('after one visit the app loads with no network', async ({ page, context }) => {
  await page.goto('/');
  await expect(page.getByRole('group', { name: /^Route to / })).toBeVisible();
  await page.evaluate(async () => { await navigator.serviceWorker.ready; });
  await expect.poll(() => page.evaluate(() => !!navigator.serviceWorker.controller)).toBe(true);
  await context.setOffline(true);
  await page.reload();
  await expect(page.getByRole('group', { name: /^Route to Pennsylvania Hall/ })).toBeVisible();
  await expect(page.locator('.titleblock-kind')).toContainText('OpenStreetMap data');
  await expect(page.locator('svg.map-svg')).toBeVisible();
  // fonts and styles came from the cache too
  expect(await page.evaluate(() => getComputedStyle(document.body).backgroundColor)).not.toBe('rgba(0, 0, 0, 0)');
  expect(await page.evaluate(() => document.fonts.check('600 16px Barlow'))).toBe(true);
});
