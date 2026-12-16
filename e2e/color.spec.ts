import { expect, test } from '@playwright/test';
import { fileURLToPath } from 'node:url';
import type { Draft, Garment } from '../src/domain/schemas';
import { expectHexNear, expectNoSideScroll, garmentPhoto, go, mockWeather, readStore, start, startWithSamples } from './helpers';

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

  await page.getByLabel('Describe it (optional)').fill('My old green college sweatshirt');
  await page.getByRole('radio', { name: 'Top', exact: true }).click();
  await page.getByRole('button', { name: 'Sweatshirt' }).click();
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
  await page.getByRole('button', { name: 'Pick from photo' }).click();

  const hex = page.getByTestId('picked-hex');
  await expect(hex).toBeVisible();
  expectHexNear((await hex.textContent())!, GREEN);

  const box = (await page.getByTestId('eyedropper-canvas').boundingBox())!;
  await page.mouse.click(box.x + box.width * 0.06, box.y + box.height * 0.06);
  await expect(hex).toHaveText(/^#F[C-F]F[C-F]F[C-F]$/);
  await expectNoSideScroll(page);

  await page.getByRole('application').focus();
  for (let i = 0; i < 4; i++) await page.keyboard.press('Shift+ArrowRight');
  for (let i = 0; i < 4; i++) await page.keyboard.press('Shift+ArrowDown');
  await expect(hex).not.toHaveText(/^#F[C-F]F/);
  expectHexNear((await hex.textContent())!, GREEN);

  await page.getByRole('button', { name: 'Use as main color' }).click();
  await expect(page.getByRole('list', { name: 'Colors' })).toContainText('Picked by you');
});

test('an item saved with a swatch can be measured', async ({ page }) => {
  await startWithSamples(page);
  await go(page, 'Closet');
  await page.getByRole('link', { name: /Olive T-shirt/ }).click();
  const colors = page.getByRole('list', { name: 'Colors' });
  await expect(colors).toContainText('Standard swatch, not measured');
  await page.getByRole('button', { name: 'Measure from photo' }).click();
  await expect(colors).toContainText('Measured from photo');
  await expect(page.getByLabel('Name of color 1')).toHaveValue('olive');
});

test('color can still be added by name', async ({ page }) => {
  await startWithSamples(page);
  await go(page, 'Closet');
  await page.getByRole('link', { name: /Olive T-shirt/ }).click();
  await page.getByLabel('Add a color by name').selectOption('pink');
  await expect(page.getByRole('list', { name: 'Colors' }).getByRole('listitem')).toHaveCount(2);
  await page.getByRole('button', { name: 'Make color 2 the main color' }).click();
  await expect(page.getByLabel('Name of color 1')).toHaveValue('pink');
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
  const field = page.getByLabel('Describe it (optional)');
  await expect(field).toBeVisible();
  await page.evaluate(() => window.scrollTo(0, 0));
  const box = (await field.boundingBox())!;
  // Above the phone's sticky Save bar and tab bar.
  const obscured = page.viewportSize()!.width < 768 ? 140 : 0;
  expect(box.y + 24).toBeLessThan(page.viewportSize()!.height - obscured);
});
