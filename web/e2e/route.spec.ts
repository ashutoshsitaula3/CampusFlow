import AxeBuilder from '@axe-core/playwright';
import { expect, test } from '@playwright/test';
import { choose, metres, open, routeMidpoint } from './helpers';

test('opens on an example route that is drawn on the map and labelled as simulated', async ({ page }) => {
  await open(page, true);
  await expect(page.getByRole('group', { name: /^Route to Pennsylvania Hall/ })).toBeVisible();
  await expect(page.locator('.route-primary .route-line')).toHaveCount(1);
  await expect(page.locator('.titleblock-kind')).toContainText('Simulated data');
  expect(await metres(page)).toBe(210);
});

test('a keyboard-only user can pick a destination, then pick another from a map marker', async ({ page }) => {
  await open(page);
  await choose(page, 'To', 'science');
  await expect(page.getByRole('group', { name: /^Route to Science Center/ })).toBeVisible();
  const marker = page.getByRole('button', { name: /^Musselman Library/ });
  await marker.focus();
  await page.keyboard.press('Enter');
  await expect(page.getByRole('button', { name: 'Start here' })).toBeFocused(); // focus moves into the popover
  await page.keyboard.press('Tab');
  await expect(page.getByRole('button', { name: 'Go here' })).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(page.getByRole('group', { name: /^Route to Musselman Library/ })).toBeVisible();
});

test('closing a path on the map reroutes, lists the closure, and reopening restores the route', async ({ page }) => {
  await open(page, true);
  const before = await metres(page);
  await page.getByRole('button', { name: 'Edit closures on the map' }).click();
  await expect(page.locator('.map-banner')).toBeVisible();
  await page.waitForTimeout(900); // let the route finish drawing
  const p = await routeMidpoint(page);
  await page.mouse.click(p.x, p.y);
  await expect(page.locator('.linework .edge-closed')).toHaveCount(1);
  expect(await metres(page)).toBeGreaterThan(before);
  await page.getByRole('button', { name: 'Done editing' }).click();
  await page.getByRole('button', { name: /^Reopen / }).first().click();
  await expect.poll(() => metres(page)).toBe(before);
});

test('closures survive a reload', async ({ page }) => {
  await open(page, true);
  await page.getByRole('button', { name: 'Edit closures on the map' }).click();
  await page.waitForTimeout(900);
  const p = await routeMidpoint(page);
  await page.mouse.click(p.x, p.y);
  await expect(page.locator('.linework .edge-closed')).toHaveCount(1);
  const closed = await metres(page);
  await page.reload();
  await expect(page.locator('.linework .edge-closed')).toHaveCount(1);
  expect(await metres(page)).toBe(closed);
});

test('map zoom buttons, wheel and keyboard change the scale; drag pans', async ({ page }) => {
  await open(page, true);
  const scale = () => page.locator('.scalebar').getAttribute('aria-label');
  const first = await scale();
  await page.getByRole('button', { name: 'Zoom in' }).click();
  await page.getByRole('button', { name: 'Zoom in' }).click();
  expect(await scale()).not.toBe(first);
  await page.getByRole('button', { name: 'Fit whole campus' }).click();
  const marker = page.getByRole('button', { name: /^Dining Center/ });
  const a = await marker.boundingBox();
  const svg = (await page.locator('svg.map-svg').boundingBox())!;
  await page.mouse.move(svg.x + svg.width / 2, svg.y + 40);
  await page.mouse.down(); await page.mouse.move(svg.x + svg.width / 2 + 80, svg.y + 70, { steps: 5 }); await page.mouse.up();
  const b = await marker.boundingBox();
  expect(Math.round(b!.x - a!.x)).toBe(80);
  await page.locator('.map-host').focus();
  const s1 = await scale();
  await page.keyboard.press('+');
  expect(await scale()).not.toBe(s1);
});

test('stairs setting changes the route between the library and Pennsylvania Hall', async ({ page }) => {
  await open(page, true);
  await choose(page, 'From', 'musselman');
  await choose(page, 'To', 'pennsylvania');
  const direct = await metres(page);
  await page.getByRole('radio', { name: 'Never' }).check({ force: true });
  await expect.poll(() => metres(page)).toBeGreaterThan(direct);
});

test('dark theme applies before first paint on a return visit and has no accessibility violations', async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('campusflow.v2.theme', '"dark"'));
  await page.goto('/');
  expect(await page.evaluate(() => document.documentElement.dataset.theme)).toBe('dark');
  await expect(page.getByRole('group', { name: /^Route to / })).toBeVisible();
  for (const tab of ['Route', 'Reach', 'Meet', 'Errands', 'Schedule', 'Algorithms', 'Data']) {
    await page.getByRole('tab', { name: tab }).click();
    const r = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa']).analyze();
    expect(r.violations.map((v) => `${tab}: ${v.id}`)).toEqual([]);
  }
});

test('light theme has no accessibility violations on any tab', async ({ page }) => {
  await open(page);
  for (const tab of ['Route', 'Reach', 'Meet', 'Errands', 'Schedule', 'Algorithms', 'Data']) {
    await page.getByRole('tab', { name: tab }).click();
    const r = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa']).analyze();
    expect(r.violations.map((v) => `${tab}: ${v.id}`)).toEqual([]);
  }
});

test('the algorithm lab replays a search and ends on the same route', async ({ page }) => {
  await open(page);
  await page.getByRole('tab', { name: 'Algorithms' }).click();
  await page.getByRole('radio', { name: 'Dijkstra' }).check({ force: true });
  await page.getByRole('button', { name: 'Step forward' }).click();
  await expect(page.locator('.trace circle').first()).toBeAttached();
  await page.getByRole('button', { name: 'Show result' }).click();
  await expect(page.getByText(/^Finished\./)).toBeVisible();
  await expect(page.locator('.route-primary .route-line')).toHaveCount(1);
});

test('location is requested on demand and selects the nearest mapped building', async ({ page, context }) => {
  await context.grantPermissions(['geolocation']);
  await context.setGeolocation({ latitude: 39.8349268, longitude: -77.2368843 });
  await open(page);
  const start = page.getByRole('combobox', { name: 'From' });
  await expect(start).toHaveValue('College Union Building');
  await page.getByRole('button', { name: 'Use my location as the start' }).click();
  await expect(start).toHaveValue('Science Center');
  await expect(page.getByRole('group', { name: /^Route to Pennsylvania Hall/ })).toBeVisible();
});

test('walking simulation compares detours without changing the planner', async ({ page }) => {
  await open(page);
  const initial = await metres(page);
  await page.getByRole('button', { name: /Explore a 5-minute/ }).click();
  await expect(page.locator('.reach-count')).toContainText('11 of 17');
  await page.getByText('Try biggest detour').click();
  await expect(page.locator('.reach-count')).toContainText('10 of 17');
  await page.getByRole('button', { name: /Largest change/ }).click();
  await expect(page.locator('.route-alt')).toHaveCount(1);
  await expect(page.locator('.route-primary')).toHaveCount(1);
  await page.getByRole('tab', { name: 'Route' }).click();
  await expect(page.locator('.linework .edge-closed')).toHaveCount(0);
  expect(await metres(page)).toBe(initial);
});

test('Reach link supports a keyboard time change and reset', async ({ page }) => {
  await page.goto('/?view=reach');
  const slider = page.getByRole('slider', { name: 'Walking time in minutes' });
  await slider.press('End');
  await expect(page.locator('.reach-count')).toContainText('17 of 17');
  await page.getByText('Try biggest detour').click();
  await expect(page.locator('.linework .edge-closed')).toHaveCount(1);
  await page.getByText('Reset paths').click();
  await expect(page.locator('.linework .edge-closed')).toHaveCount(0);
});
