import { expect, test } from '@playwright/test';
import { go, mockWeather, photo, start, startWithSamples, readStore } from './helpers';

test.beforeEach(async ({ page }) => mockWeather(page));

test('deleting an item returns to the closet', async ({ page }) => {
  await startWithSamples(page);
  await go(page, 'Closet');
  await page.getByRole('link', { name: /Burgundy tie/ }).click();
  await page.getByRole('button', { name: 'Delete this piece' }).click();
  await page.getByRole('alertdialog').getByRole('button', { name: 'Delete' }).click();
  await expect(page).toHaveURL(/\/closet$/);
  await expect(page.getByText('Burgundy tie deleted.')).toBeVisible();
});

test('saving the last photo confirms', async ({ page }) => {
  await start(page);
  await go(page, 'Add');
  await page.getByTestId('library-input').setInputFiles({ name: 'a.jpg', mimeType: 'image/jpeg', buffer: await photo(page, '#333333') });
  await page.getByLabel('Category', { exact: true }).selectOption('top');
  await page.getByRole('button', { name: 'Save', exact: true }).click();
  await expect(page.getByText(/That’s all of them/)).toBeVisible();
});

test('deleting everything leaves select mode', async ({ page }) => {
  await startWithSamples(page);
  await go(page, 'Closet');
  await page.getByRole('button', { name: 'Select', exact: true }).click();
  await page.getByRole('button', { name: 'Select all' }).click();
  await page.getByRole('button', { name: 'Delete selected' }).click();
  await page.getByRole('alertdialog').getByRole('button', { name: 'Delete' }).click();
  await page.getByRole('button', { name: 'Try a sample closet' }).click();
  await expect(page.getByRole('button', { name: 'Select', exact: true })).toBeVisible();
  await expect(page.getByText('Sample closet loaded.')).toBeVisible();
});

test('a toast never covers the action bar', async ({ page }) => {
  await startWithSamples(page);
  await page.getByRole('button', { name: 'Dress me' }).click();
  await page.getByRole('article').first().getByRole('button', { name: 'Wear this' }).click();
  await page.getByRole('button', { name: 'Move to laundry' }).click();
  const message = page.getByText('Logged, and moved to laundry.');
  await expect(message).toBeVisible();
  // Measured now: the toast is fixed in place, and may be gone by the time the bar appears.
  const toast = (await message.boundingBox())!;
  await go(page, 'Closet');
  await page.getByRole('button', { name: 'Select', exact: true }).click();
  await page.getByRole('button', { name: 'Select all' }).click();
  const change = page.getByRole('button', { name: 'Change…' });
  expect((await change.boundingBox())!.y).toBeGreaterThan(toast.y + toast.height);
  await change.click();
});

test('light is the default, even on a dark device, and dark can still be chosen', async ({ page }) => {
  await page.emulateMedia({ colorScheme: 'dark' });
  await startWithSamples(page);
  const html = page.locator('html');
  await expect(html).toHaveAttribute('data-theme', 'light');
  await go(page, 'Settings');
  await page.getByRole('radio', { name: 'Dark', exact: true }).click();
  await expect(html).toHaveAttribute('data-theme', 'dark');
  await page.reload();
  await expect(html).toHaveAttribute('data-theme', 'dark');
  await page.getByRole('radio', { name: 'Match device' }).click();
  await page.emulateMedia({ colorScheme: 'light' });
  await expect(html).toHaveAttribute('data-theme', 'light');
});

test('Dress me is on the first screen', async ({ page }) => {
  await startWithSamples(page);
  await page.evaluate(() => window.scrollTo(0, 0));
  const box = (await page.getByRole('button', { name: 'Dress me' }).boundingBox())!;
  const { width, height } = page.viewportSize()!;
  expect(box.y + box.height).toBeLessThanOrEqual(height - (width < 768 ? 64 : 0));
});

test('a picker left open survives the first photo arriving, and a drop anywhere on Add works', async ({ page }) => {
  await start(page);
  await go(page, 'Add');
  const buffer = await photo(page, '#333333');
  const input = (await page.getByTestId('library-input').elementHandle())!;
  await input.setInputFiles({ name: 'a.jpg', mimeType: 'image/jpeg', buffer });
  const queued = page.getByRole('list', { name: 'Photo queue' }).getByRole('button');
  await expect(queued).toHaveCount(1);
  expect(await input.evaluate((node) => node.isConnected)).toBe(true);
  await input.setInputFiles({ name: 'b.jpg', mimeType: 'image/jpeg', buffer });
  await expect(queued).toHaveCount(2);

  await page.getByRole('heading', { level: 1 }).evaluate((node, data) => {
    const dataTransfer = new DataTransfer();
    dataTransfer.items.add(new File([Uint8Array.from(atob(data), (c) => c.charCodeAt(0))], 'c.jpg', { type: 'image/jpeg' }));
    node.dispatchEvent(new DragEvent('drop', { bubbles: true, cancelable: true, dataTransfer }));
  }, buffer.toString('base64'));
  await expect(queued).toHaveCount(3);
});

test('closing a sheet returns focus', async ({ page }) => {
  await startWithSamples(page);
  await go(page, 'Closet');
  const filters = page.getByRole('button', { name: /^Filters/ });
  await filters.focus();
  await page.keyboard.press('Enter');
  await expect(page.getByRole('dialog')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(filters).toBeFocused();
});

test('switching to Now afterwards still logs a planned outfit on its date', async ({ page }) => {
  await startWithSamples(page);
  await page.getByLabel('When', { exact: true }).selectOption('later');
  const date = new Date(Date.now() + 4 * 86_400_000);
  await page.getByLabel('Date', { exact: true }).fill(
    `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`,
  );
  await page.getByRole('button', { name: 'Dress me' }).click();
  await expect(page.getByRole('article')).toHaveCount(3);
  await page.getByLabel('When', { exact: true }).selectOption('now');
  await page.getByRole('article').first().getByRole('button', { name: 'Wear this' }).click();
  await expect(page.getByText(/^Planned for/)).toBeVisible();
  const [event] = await readStore<{ wornAt: string }>(page, 'wears');
  expect(new Date(event!.wornAt).getTime()).toBeGreaterThan(Date.now() + 2 * 86_400_000);
});

test('blocked storage explains itself', async ({ page }) => {
  await page.addInitScript(() =>
    Object.defineProperty(window, 'localStorage', { get: () => { throw new DOMException('blocked', 'SecurityError'); } }));
  await page.goto('/');
  await expect(page.getByRole('alert')).toContainText('can’t open storage');
});
