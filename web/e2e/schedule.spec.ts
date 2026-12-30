import { expect, test } from '@playwright/test';
import { open } from './helpers';

async function addClass(page: import('@playwright/test').Page, title: string, building: string, start: string, end: string) {
  await page.getByLabel('Class name').fill(title);
  const b = page.getByRole('combobox', { name: 'Building' });
  await b.click(); await b.fill(building); await page.keyboard.press('Enter');
  await page.getByLabel('Starts').fill(start);
  await page.getByLabel('Ends').fill(end);
  await page.getByRole('button', { name: 'Add class' }).click();
}

test('schedule: conflicts and walking time are reported, and classes persist', async ({ page }) => {
  await open(page);
  await page.getByRole('tab', { name: 'Schedule' }).click();
  // pick Monday only
  await page.getByRole('group', { name: 'Day of the week' }).getByRole('button', { name: /^Mon/ }).click();
  const days = page.getByRole('group', { name: 'Days' }).getByRole('checkbox');
  for (let i = 0; i < 7; i++) await days.nth(i).setChecked(i === 0, { force: true });
  await addClass(page, 'CS 111', 'Science Center', '09:00', '09:50');
  await addClass(page, 'MATH 231', 'Glatfelter', '10:00', '10:50');
  await addClass(page, 'HIST 101', 'Hanson', '10:30', '11:20');
  await expect(page.getByRole('alert')).toContainText('MATH 231 and HIST 101 overlap by 20 min');
  await expect(page.getByText(/starts 20 min before the previous one ends/)).toBeVisible();
  await page.reload();
  await page.getByRole('tab', { name: 'Schedule' }).click();
  await page.getByRole('group', { name: 'Day of the week' }).getByRole('button', { name: /^Mon/ }).click();
  await expect(page.locator('.tl-title', { hasText: 'HIST 101' })).toBeVisible();
});

test('schedule: imports an .ics file', async ({ page }) => {
  await open(page);
  await page.getByRole('tab', { name: 'Schedule' }).click();
  const ics = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'BEGIN:VEVENT', 'UID:1', 'DTSTART;TZID=America/New_York:20260126T090000', 'DTEND;TZID=America/New_York:20260126T095000', 'RRULE:FREQ=WEEKLY;BYDAY=MO,WE', 'SUMMARY:CS 111', 'LOCATION:Science Center 110', 'END:VEVENT', 'END:VCALENDAR'].join('\r\n');
  await page.getByLabel('Calendar file (.ics)').setInputFiles({ name: 'classes.ics', mimeType: 'text/calendar', buffer: Buffer.from(ics) });
  await expect(page.getByText(/Found 2 class meetings/)).toBeVisible();
});
