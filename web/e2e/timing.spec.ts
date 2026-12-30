import { test, expect } from '@playwright/test';
import { readFile } from 'node:fs/promises';
import { choose, open } from './helpers';

test('timer survives reload and keeps the original estimate when the route changes', async ({ page }) => {
  const start = new Date('2026-01-05T15:00:00Z');
  await page.clock.setFixedTime(start);
  await open(page);
  await page.getByRole('button', { name: 'Start walk timer' }).click();
  await page.clock.setFixedTime(new Date(start.getTime() + 300000));
  await page.reload();
  await expect(page.getByRole('timer')).toHaveText('5:00');
  await choose(page, 'To', 'Science Center');
  await page.getByRole('button', { name: 'Finish walk' }).click();
  await expect(page.locator('.walk-live')).toContainText('College Union Building → Pennsylvania Hall');
  await expect(page.locator('.walk-live')).toContainText('0:42 longer');
  await page.reload();
  await page.getByRole('button', { name: 'Save measurement' }).click();
  await expect(page.locator('.walk-summary')).toContainText('0:42 average absolute error');
  await expect(page.locator('.walk-summary')).toContainText('1 of 1 within one minute');
  const pending = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Export CSV' }).click();
  const file = await pending;
  const csv = await readFile(await file.path(), 'utf8');
  expect(csv).toContain('"College Union Building","Pennsylvania Hall"');
  expect(csv).toContain(',258,300,42');
  await page.getByRole('button', { name: 'Remove', exact: true }).click();
  await page.reload();
  await expect(page.getByRole('button', {name: 'Start walk timer'})).toBeVisible();
  await expect(page.locator('.walk-timer summary')).toHaveCount(0);
});

test('planned logs and discarded trials never count as measurements', async ({ page }) => {
  await open(page);
  await page.getByRole('button', { name: 'Log this walk' }).click();
  await page.getByText('Start walk timer').click();
  await page.getByRole('tab', { name: 'Reach' }).click();
  await page.getByRole('tab', { name: 'Route' }).click();
  await page.getByText('Discard').click();
  await expect(page.locator('.walk-timer summary')).toHaveCount(0);
  await expect(page.getByText('Start walk timer')).toBeVisible();
});

test('path filtering, clearing and cancelling leave the expected measurements', async ({ page }) => {
  const start = Date.UTC(2026,0,5,15);
  await page.clock.setFixedTime(start);
  await open(page);
  for (let i = 0; i < 2; i++) {
    if (i) await choose(page, 'To', 'Science Center');
    await page.getByText('Start walk timer').click();
    await page.clock.setFixedTime(start + (i+1)*300000);
    await page.getByText('Finish walk').click();
    await page.getByText('Save measurement').click();
  }
  await page.getByLabel(/Current path only/).check();
  await expect(page.locator('.walk-sample')).toHaveCount(1);
  await page.getByText('Clear all timings').click();
  await page.getByRole('button', { name: 'Cancel', exact: true }).click();
  await page.getByLabel(/Current path only/).uncheck();
  await expect(page.locator('.walk-sample')).toHaveCount(2);
  await page.getByText('Clear all timings').click();
  await page.getByText('Confirm deleting all measurements').click();
  await expect(page.locator('.walk-timer summary')).toHaveCount(0);
});
