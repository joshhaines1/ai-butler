import { expect, test } from '@playwright/test';
import { mockWeather, startWithSamples } from './helpers';

const inDays = (days: number) => {
  const date = new Date(Date.now() + days * 86_400_000);
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
};

test('plan a trip, pack it, change a day, and come back to it', async ({ page }) => {
  await mockWeather(page);
  await startWithSamples(page);
  await page.goto('/looks?view=trips');
  await expect(page.getByText('No trips yet')).toBeVisible();
  await page.getByRole('link', { name: 'Plan a trip' }).click();

  await page.getByLabel('Destination city').fill('Testville');
  await page.getByRole('button', { name: 'Search for city' }).click();
  await page.getByRole('button', { name: /Testville, Test State/ }).click();
  await page.getByLabel('First day').fill(inDays(1));
  await page.getByLabel('Last day').fill(inDays(5));
  await page.getByRole('button', { name: 'Plan my outfits' }).click();

  const days = page.getByRole('list', { name: 'Days' }).locator(':scope > li');
  await expect(days).toHaveCount(5);
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Trip to Testville');

  // Shirts are packed for one day each. Knitwear may come round again.
  const packing = page.getByRole('region', { name: 'Packing list' });
  const tops = packing.getByRole('heading', { name: 'Top' }).locator('xpath=..').getByRole('listitem');
  await expect(tops.first()).toBeVisible();
  for (const text of await tops.allInnerTexts()) {
    if (!/sweater|cardigan|hoodie/i.test(text)) expect(text).toMatch(/Day \d$/);
  }

  await packing.getByRole('checkbox').first().check();
  await packing.getByRole('checkbox').nth(1).check();
  await expect(packing).toContainText(/^.*2 of \d+ pieces packed/);

  const swap = days.first().getByRole('button', { name: /^Swap/ }).first();
  const before = await swap.getAttribute('aria-label');
  await swap.click();
  await page.getByRole('dialog').getByRole('listitem').first().getByRole('button').click();
  await expect(swap).not.toHaveAttribute('aria-label', before!);

  await page.reload();
  await expect(days).toHaveCount(5);
  await expect(swap).not.toHaveAttribute('aria-label', before!);

  await page.getByRole('button', { name: 'Delete' }).click();
  await page.getByRole('alertdialog').getByRole('button', { name: 'Delete' }).click();
  await expect(page.getByText('No trips yet')).toBeVisible();
});
