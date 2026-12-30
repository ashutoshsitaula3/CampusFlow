import { expect, type Page } from '@playwright/test';

export async function open(page: Page, schematic = false) {
  if (schematic) await page.addInitScript(() => localStorage.setItem('campusflow.v2.dataset', JSON.stringify('gettysburg-schematic')));
  await page.goto('/');
  await expect(page.getByRole('group', { name: /^Route to / })).toBeVisible();
  await expect(page.locator('svg.map-svg')).toBeVisible();
}

export const signLabel = (page: Page) => page.getByRole('group', { name: /^Route to / }).getAttribute('aria-label');

export async function metres(page: Page): Promise<number> {
  const label = (await signLabel(page)) ?? '';
  const m = /: ([\d.]+) (kilo)?metres/.exec(label);
  return m ? Number(m[1]) * (m[2] ? 1000 : 1) : NaN;
}

/** Screen position (page coordinates) of the middle of the primary route line. */
export async function routeMidpoint(page: Page) {
  return page.evaluate(() => {
    const path = document.querySelector('.route-primary .route-line') as SVGPathElement;
    const svg = document.querySelector('svg.map-svg') as SVGSVGElement;
    const pt = path.getPointAtLength(path.getTotalLength() / 2);
    const r = svg.getBoundingClientRect();
    return { x: r.left + pt.x, y: r.top + pt.y };
  });
}

export async function choose(page: Page, field: string, text: string) {
  const box = page.getByRole('combobox', { name: field });
  await box.click();
  await box.fill(text);
  await page.keyboard.press('Enter');
}
