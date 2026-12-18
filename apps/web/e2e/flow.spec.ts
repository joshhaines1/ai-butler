import { expect, test } from '@playwright/test';
import { expectNoSideScroll, go, mockWeather, photo, readStore, signUp, startWithSamples } from './helpers';

test.beforeEach(async ({ page }) => mockWeather(page));

test('sign up, onboard, sign out and back in', async ({ page }) => {
  await signUp(page);
  await page.getByLabel('What should your butler call you?').fill('boss');
  await page.getByRole('button', { name: 'Continue' }).click();
  await page.getByRole('button', { name: 'Continue' }).click();
  await page.getByLabel('Home city').fill('Testville, TS');
  await page.getByRole('button', { name: 'Search for city' }).click();
  await page.getByRole('button', { name: /Testville, Test State/ }).click();
  await page.getByRole('button', { name: 'Finish' }).click();
  await expect(page.getByRole('heading', { level: 1 })).toContainText('boss');

  await page.reload();
  await expect(page.getByRole('heading', { level: 1 })).toContainText('boss');

  await go(page, 'Settings');
  await expect(page.getByText(/Home:/)).toContainText('Testville');
  await page.getByRole('button', { name: 'Sign out' }).click();
  await page.getByLabel('Email').fill('sam@example.com');
  await page.getByLabel('Password').fill('anything');
  await page.getByRole('button', { name: 'Sign in' }).click();
  await expect(page.getByRole('navigation', { name: 'Main' }).filter({ visible: true })).toBeVisible();
});

test('batch upload, tag, apply to the rest, resume, edit, filter', async ({ page }) => {
  await signUp(page);
  await page.getByRole('button', { name: 'Skip setup' }).click();
  await go(page, 'Add');

  const files = [];
  for (const [i, color] of ['#25365a', '#f0e4cc', '#6e2639'].entries()) {
    files.push({ name: `p${i}.jpg`, mimeType: 'image/jpeg', buffer: await photo(page, color) });
  }
  await page.getByTestId('library-input').setInputFiles(files);
  await expect(page.getByRole('button', { name: /^Photo \d/ })).toHaveCount(3);

  await page.getByLabel('Category', { exact: true }).selectOption('top');
  await page.getByLabel('Type', { exact: true }).selectOption('sweater');
  await page.getByLabel('Name', { exact: true }).fill('Harbor knit');
  await page.getByRole('button', { name: 'Apply to the rest' }).click();
  await page.getByRole('button', { name: 'Apply', exact: true }).click();
  await expect(page.getByRole('button', { name: /^Photo \d, tagged/ })).toHaveCount(3);

  await page.reload();
  await expect(page.getByRole('button', { name: /^Photo \d, tagged/ })).toHaveCount(3);
  await expect(page.getByLabel('Name', { exact: true })).toHaveValue('Harbor knit');
  await expectNoSideScroll(page);

  await page.getByRole('button', { name: 'Save & next' }).click();
  await expect(page.getByRole('button', { name: /^Photo \d/ })).toHaveCount(2);
  await page.getByRole('button', { name: 'Save all 2 tagged' }).click();
  await expect(page.getByRole('button', { name: /^Photo \d/ })).toHaveCount(0);

  await go(page, 'Closet');
  const tiles = page.getByRole('list', { name: 'Clothes' }).getByRole('listitem');
  await expect(tiles).toHaveCount(3);

  await page.getByRole('link', { name: /Harbor knit/ }).click();
  await page.getByLabel('How often should I pick this?').selectOption('favorite');
  await page.getByLabel('Brand').fill('Acme');
  await page.getByRole('button', { name: 'Back' }).click();

  await page.getByRole('searchbox').pressSequentially('acme');
  await expect(tiles).toHaveCount(1);
  await expect(page.getByRole('searchbox')).toHaveValue('acme');
  await page.reload();
  await expect(tiles).toHaveCount(1);
  await expect(tiles.first()).toContainText('Favorite');

  const saved = await readStore<{ name: string; warmth: number; preference: { weight: number } }>(page, 'garments');
  expect(saved.map((g) => g.warmth)).toEqual([4, 4, 4]);
  expect(saved.find((g) => g.name === 'Harbor knit')?.preference.weight).toBe(1);
});

test('filter and change clothes in bulk', async ({ page }) => {
  await startWithSamples(page);
  await go(page, 'Closet');
  const tiles = page.getByRole('list', { name: 'Clothes' }).getByRole('listitem');
  await expect(tiles).toHaveCount(32);

  await page.getByRole('group', { name: 'Category' }).getByRole('button', { name: 'Shoes' }).click();
  await expect(tiles).toHaveCount(5);
  await page.getByRole('button', { name: 'Select', exact: true }).click();
  await page.getByRole('button', { name: 'Select all' }).click();
  await page.getByRole('button', { name: 'Change…' }).click();
  await page.getByRole('dialog').getByLabel('Status', { exact: true }).selectOption('stored');
  await page.getByRole('button', { name: 'Apply changes' }).click();
  await expect(tiles.first()).toContainText('Stored away');

  await go(page, 'Today');
  await page.getByRole('button', { name: 'Dress me' }).click();
  await expect(page.getByText('A pair of shoes')).toBeVisible();
});

test('dress me, swap, save, wear, laundry, undo', async ({ page }) => {
  await startWithSamples(page);
  await page.getByRole('button', { name: 'Add location' }).click();
  await page.getByRole('dialog').getByLabel('City', { exact: true }).fill('Testville');
  await page.getByRole('button', { name: 'Search for city' }).click();
  await page.getByRole('button', { name: /Testville, Test State/ }).click();
  await expect(page.getByRole('region', { name: 'Weather' })).toContainText(/rain/);

  await page.getByLabel('Occasion', { exact: true }).selectOption('work');
  await page.getByRole('button', { name: 'Dress me' }).click();
  const cards = page.getByRole('article');
  await expect(cards).toHaveCount(3);
  await expect(page.getByText('Demo butler', { exact: true })).toBeVisible();
  await expectNoSideScroll(page);

  const card = cards.first();
  const swaps = card.getByRole('button', { name: /^Swap/ });
  const before = await swaps.evaluateAll((all) => all.map((el) => el.getAttribute('aria-label')));

  await swaps.first().click();
  await page.getByRole('button', { name: 'Let the butler choose' }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(swaps.first()).not.toHaveAttribute('aria-label', before[0]!);
  await expect(swaps).toHaveCount(before.length);

  await swaps.nth(1).click();
  await page.getByRole('dialog').getByRole('listitem').first().getByRole('button').click();
  await expect(swaps.nth(1)).not.toHaveAttribute('aria-label', before[1]!);

  await card.getByRole('button', { name: 'Save', exact: true }).click();
  await expect(card.getByRole('button', { name: 'Saved' })).toBeVisible();
  await card.getByRole('button', { name: 'Wear this' }).click();
  await page.getByRole('button', { name: 'Move to laundry' }).click();
  await expect(card.getByRole('button', { name: 'Logged' })).toBeDisabled();

  await go(page, 'Laundry');
  const washing = page.getByRole('list', { name: 'In the wash' }).getByRole('listitem');
  await expect(washing).toHaveCount(2);

  await go(page, 'Looks');
  await expect(page.getByRole('list', { name: 'Saved looks' })).toBeVisible();
  await page.getByRole('radio', { name: 'History' }).click();
  await page.reload();
  await page.getByRole('main').getByRole('button', { name: 'Undo', exact: true }).click();
  await expect(page.getByText('No history yet')).toBeVisible();

  await go(page, 'Laundry');
  await expect(page.getByText('Nothing in the wash')).toBeVisible();
});

test('send selected clothes to the laundry, and undo', async ({ page }) => {
  await startWithSamples(page);
  await go(page, 'Closet');
  await page.getByRole('button', { name: 'Select', exact: true }).click();
  await page.getByRole('button', { name: 'Select all' }).click();
  await page.getByRole('button', { name: 'To laundry' }).click();
  await expect(page.getByText(/pieces moved to laundry/)).toBeVisible();
  await go(page, 'Laundry');
  await expect(page.getByRole('list', { name: 'In the wash' }).getByRole('listitem')).toHaveCount(32);
  await page.getByRole('button', { name: 'Undo', exact: true }).click();
  await expect(page.getByText('Nothing in the wash')).toBeVisible();
});

test('reject, undo, show others, then all clean', async ({ page }) => {
  await startWithSamples(page);
  await page.getByRole('button', { name: 'Dress me' }).click();
  const cards = page.getByRole('article');
  await expect(cards).toHaveCount(3);
  await cards.first().getByRole('button', { name: 'Not for me' }).click();
  await expect(cards).toHaveCount(2);
  await page.getByRole('button', { name: 'Undo', exact: true }).click();
  await expect(cards).toHaveCount(3);

  const names = () => cards.evaluateAll((all) =>
    all.map((el) => [...el.querySelectorAll('[aria-label^="Swap"]')].map((b) => b.getAttribute('aria-label')).join()));
  const shown = await names();
  await page.getByRole('button', { name: 'Show others' }).click();
  await expect.poll(async () => (await names()).filter((n) => shown.includes(n)).length).toBe(0);

  await cards.first().getByRole('button', { name: 'Wear this' }).click();
  const pieces = page.getByRole('dialog').getByRole('checkbox');
  await pieces.first().uncheck();
  const washable = await pieces.count();
  await page.getByRole('button', { name: 'Move to laundry' }).click();
  await go(page, 'Laundry');
  await expect(page.getByRole('list', { name: 'In the wash' }).getByRole('listitem')).toHaveCount(washable - 1);
  await page.getByRole('button', { name: 'All clean' }).click();
  await expect(page.getByText('Nothing in the wash')).toBeVisible();
});

test('planning ahead logs a plan and skips the laundry question', async ({ page }) => {
  await startWithSamples(page);
  await page.getByLabel('When', { exact: true }).selectOption('later');
  const date = new Date(Date.now() + 3 * 86_400_000);
  const value = `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
  await page.getByLabel('Date', { exact: true }).fill(value);
  await page.getByRole('button', { name: 'Dress me' }).click();
  await page.getByRole('article').first().getByRole('button', { name: 'Wear this' }).click();
  await expect(page.getByText(/^Planned for/)).toBeVisible();
  await expect(page.getByRole('dialog')).toHaveCount(0);
});

test('export, then import on a fresh device', async ({ page, browser, baseURL }, info) => {
  await startWithSamples(page);
  await go(page, 'Settings');
  const downloading = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Export', exact: true }).click();
  const file = info.outputPath('backup.ndjson');
  await (await downloading).saveAs(file);

  const context = await browser.newContext({ baseURL, serviceWorkers: 'block' });
  const other = await context.newPage();
  await mockWeather(other);
  await signUp(other);
  await other.getByRole('button', { name: 'Skip setup' }).click();
  await go(other, 'Settings');
  await other.getByTestId('import-input').setInputFiles(file);
  await expect(other.getByText('Imported 32 pieces.')).toBeVisible();
  await context.close();
});
