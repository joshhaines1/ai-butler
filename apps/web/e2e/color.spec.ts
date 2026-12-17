import { expect, test } from '@playwright/test';
import { fileURLToPath } from 'node:url';
import type { Draft, Garment } from '@butler/domain/schemas';
import { expectHexNear, expectNoSideScroll, garmentPhoto, go, mockWeather, readStore, start } from './helpers';

test.beforeEach(async ({ page }) => mockWeather(page));

const GREEN = '#3f6b4a';

test('a green sweatshirt gets its real hex and a description, with no AI', async ({ page }) => {
  await start(page);
  await go(page, 'Add');
  await page.getByTestId('library-input').setInputFiles({ name: 'g.jpg', mimeType: 'image/jpeg', buffer: await garmentPhoto(page, GREEN) });

  const colors = page.getByRole('list', { name: 'Colors' });
  await expect(colors).toContainText('Measured from photo');
  await expect(page.getByLabel('Name of color 1')).toHaveValue('green');
  await expect(page.getByText(/AI guesses for the other details aren’t connected yet/)).toBeVisible();
  await expect(page.getByText(/Analyzing/)).toHaveCount(0);

  const [draft] = await readStore<Draft>(page, 'drafts');
  expectHexNear(draft!.colors[0]!.hex, GREEN);

  await page.getByLabel('Description').fill('My old green college sweatshirt');
  await page.getByLabel('Category', { exact: true }).selectOption('top');
  await page.getByLabel('Type', { exact: true }).selectOption('sweatshirt');
  await page.getByRole('button', { name: 'Save', exact: true }).click();
  await expect(page.getByText(/all of them/)).toBeVisible();

  const [garment] = await readStore<Garment>(page, 'garments');
  expect(garment).toMatchObject({
    name: 'Green sweatshirt', description: 'My old green college sweatshirt', subcategory: 'sweatshirt',
    fieldSource: { colors: 'photo', description: 'user' },
  });
  expect(garment!.colors[0]!.hex).toBe(draft!.colors[0]!.hex);

  await go(page, 'Closet');
  await page.getByRole('searchbox').fill('college');
  await expect(page.getByRole('link', { name: /Green sweatshirt/ })).toBeVisible();
});

test('renaming a measured color keeps its hex', async ({ page }) => {
  await start(page);
  await go(page, 'Add');
  await page.getByTestId('library-input').setInputFiles({ name: 'g.jpg', mimeType: 'image/jpeg', buffer: await garmentPhoto(page, GREEN) });
  await page.getByLabel('Name of color 1').selectOption('olive');
  await expect.poll(async () => (await readStore<Draft>(page, 'drafts'))[0]!.fieldSource.colors).toBe('user');
  const color = (await readStore<Draft>(page, 'drafts'))[0]!.colors[0]!;
  expect(color.family).toBe('olive');
  expectHexNear(color.hex, GREEN);
});

test('the eyedropper picks by tap and by keyboard', async ({ page }) => {
  await start(page);
  await go(page, 'Add');
  await page.getByTestId('library-input').setInputFiles({ name: 'g.jpg', mimeType: 'image/jpeg', buffer: await garmentPhoto(page, GREEN) });
  await page.getByRole('button', { name: 'Pick a color from the photo' }).click();

  const hex = page.getByTestId('picked-hex');
  await expect(hex).toBeVisible();
  expectHexNear((await hex.textContent())!, GREEN);

  // The sheet slides up, so measure once it has landed.
  await page.evaluate(() => Promise.all(document.getAnimations().map((a) => a.finished.catch(() => {}))));
  const box = (await page.getByTestId('eyedropper-canvas').boundingBox())!;
  await page.mouse.click(box.x + box.width * 0.06, box.y + box.height * 0.06);
  await expect(hex).toHaveText(/^#F[C-F]F[C-F]F[C-F]$/);
  await expectNoSideScroll(page);

  await page.getByRole('application').focus();
  for (let i = 0; i < 4; i++) await page.keyboard.press('Shift+ArrowRight');
  for (let i = 0; i < 4; i++) await page.keyboard.press('Shift+ArrowDown');
  await expect(hex).not.toHaveText(/^#F[C-F]F/);
  expectHexNear((await hex.textContent())!, GREEN);

  await page.getByRole('button', { name: 'Replace color 1' }).click();
  await expect(page.getByRole('list', { name: 'Colors' })).toContainText('Picked by you');
});

test('colors added by name are numbered by prominence', async ({ page }) => {
  await start(page);
  await go(page, 'Add');
  await page.getByTestId('library-input').setInputFiles({ name: 'g.jpg', mimeType: 'image/jpeg', buffer: await garmentPhoto(page, GREEN) });
  await page.getByRole('button', { name: 'Remove color 1' }).click();
  await page.getByLabel('Add a color by name').selectOption('pink');
  await page.getByLabel('Add a color by name').selectOption('green');
  await expect(page.getByLabel('Name of color 1')).toHaveValue('green');
  await expect(page.getByLabel('Name of color 2')).toHaveValue('pink');
  await expectNoSideScroll(page);
});

test('a HEIC photo is measured too', async ({ page }) => {
  await start(page);
  await go(page, 'Add');
  await page.getByTestId('library-input').setInputFiles(fileURLToPath(new URL('./fixtures/garment.heic', import.meta.url)));
  await expect(page.getByLabel('Name of color 1')).toHaveValue('navy', { timeout: 30_000 });
});

test('the description is on screen without scrolling', async ({ page }) => {
  await start(page);
  await go(page, 'Add');
  await page.getByTestId('library-input').setInputFiles({ name: 'g.jpg', mimeType: 'image/jpeg', buffer: await garmentPhoto(page, GREEN) });
  const field = page.getByLabel('Description');
  await expect(field).toBeVisible();
  await page.evaluate(() => window.scrollTo(0, 0));
  const box = (await field.boundingBox())!;
  // Above the phone's sticky Save bar and tab bar.
  const obscured = page.viewportSize()!.width < 768 ? 140 : 0;
  expect(box.y + 24).toBeLessThan(page.viewportSize()!.height - obscured);
});
