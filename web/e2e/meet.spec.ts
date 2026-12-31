import { test, expect } from '@playwright/test';

test('Meet compares group objectives, map paths and individual departure times', async ({ page }) => {
  await page.goto('/?view=meet');
  await expect(page.locator('.meet-sign')).toContainText('Musselman Library');
  await expect(page.locator('.route-leg')).toHaveCount(2);
  await expect(page.locator('.meet-trip').first()).toContainText('Leave 11:56');
  await page.getByLabel('Meeting time').fill('00:01');
  await expect(page.locator('.meet-trip').first()).toContainText('previous day');
  await page.getByLabel('Walker 1 pace in metres per minute').selectOption('40');
  await page.getByRole('radio',{name:'Group total'}).check({force:true});
  await expect(page.locator('.meet-sign')).toContainText('Hanson Hall');
  await expect(page.locator('.meet-trip').first()).toContainText('Already there');
  await page.getByRole('tab',{name:'Route',exact:true}).click();
  await page.getByRole('tab',{name:'Meet',exact:true}).click();
  await expect(page.getByLabel('Meeting time')).toHaveValue('00:01');
  await expect(page.getByRole('radio',{name:'Group total'})).toBeChecked();
  await page.getByRole('button',{name:/^Musselman Library Longest/}).click();
  await expect(page.locator('.meet-sign')).toContainText('Selected');
  await page.getByText('Return to recommended spot').click();
  await expect(page.locator('.meet-sign')).toContainText('Hanson Hall');
});

test('Meet supports five walkers and clipboard fallback',async({page})=>{
  await page.goto('/?view=meet');
  for (let n=0;n<3;n++) await page.getByText('+ Add walker').click();
  await expect(page.locator('.meet-trip')).toHaveCount(5);
  await page.getByRole('button',{name:'Remove walker 5'}).click();
  await expect(page.locator('.meet-trip')).toHaveCount(4);
  await page.evaluate(()=>Object.defineProperty(navigator,'clipboard',{value:undefined}));
  await page.getByText('Copy meeting plan').click();
  await expect(page.getByRole('textbox',{name:'Meeting plan'})).toHaveValue(/Meet at .* at 12:00/);
});
