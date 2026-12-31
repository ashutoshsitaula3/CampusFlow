import { expect, test } from '@playwright/test';
import { open } from './helpers';

test('phone layout: no sideways scrolling, map stays in view, controls are touch sized', async ({ page }) => {
  await open(page);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  await page.evaluate(() => window.scrollTo(0, 500));
  const map = await page.locator('.map-pane').boundingBox();
  expect(map!.y).toBeGreaterThanOrEqual(-1);
  expect(map!.y).toBeLessThanOrEqual(1);
  for (const name of ['Zoom in', 'Zoom out']) {
    const box = await page.getByRole('button', { name }).boundingBox();
    expect(box!.width).toBeGreaterThanOrEqual(44); expect(box!.height).toBeGreaterThanOrEqual(44);
  }
  for (const tab of ['Route', 'Reach', 'Meet', 'Errands', 'Schedule', 'Algorithms', 'Data']) {
    const box = await page.getByRole('tab', { name: tab }).boundingBox();
    expect(box!.height).toBeGreaterThanOrEqual(44);
  }
});

test('phone: tapping a building opens its actions', async ({ page }) => {
  await open(page, true);
  await page.getByRole('button', { name: /^Dining Center/ }).tap();
  await page.getByRole('button', { name: 'Go here' }).tap();
  await expect(page.getByRole('group', { name: /^Route to Dining Center/ })).toBeVisible();
});

test('the active stopwatch and Finish button remain visible below the sticky map', async ({ page }) => {
  await open(page);
  await page.getByRole('button', { name: 'Start walk timer' }).tap();
  await expect(page.getByRole('button', { name: 'Finish walk' })).toBeInViewport({ ratio: 1 });
  const map = await page.locator('.map-pane').boundingBox();
  const timer = await page.getByRole('timer').boundingBox();
  expect(timer!.y).toBeGreaterThan(map!.y + map!.height);
});

test('a five-person meetup fits the phone screen and supports venue selection', async ({page}) => {
  await page.goto('/?view=meet');
  for(let n=0;n<3;n++) await page.getByText('+ Add walker').tap();
  await expect(page.locator('.meet-trip')).toHaveCount(5);
  expect(await page.evaluate(()=>document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  await page.locator('.meet .reach-row').nth(1).tap();
  await expect(page.locator('.meet-sign')).toContainText('Selected');
});
