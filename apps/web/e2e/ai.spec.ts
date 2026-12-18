import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';
import { FAKE_AI_PORT } from '../playwright.config';
import type { Draft, Garment } from '@butler/domain/schemas';
import type { FakeAI } from './fake/tagger';
import { expectHexNear, expectNoSideScroll, garmentPhoto, go, mockWeather, readStore, start } from './helpers';

test.use({ baseURL: `http://localhost:${FAKE_AI_PORT}` });

const GREEN = '#3f6b4a';
const NAVY = '#25365a';

async function begin(page: Page, ai: Partial<FakeAI> = {}) {
  await page.addInitScript((options) => {
    window.fakeAI = { delay: 600, mode: 'ok', calls: [], active: 0, ...options };
  }, ai);
  await mockWeather(page);
  await start(page);
  await go(page, 'Add');
}

async function upload(page: Page, ...colors: string[]) {
  const files = [];
  for (const [i, color] of colors.entries()) {
    files.push({ name: `${i}.jpg`, mimeType: 'image/jpeg', buffer: await garmentPhoto(page, color) });
  }
  await page.getByTestId('library-input').setInputFiles(files);
  await expect(page.getByRole('button', { name: /^Photo \d/ })).toHaveCount(colors.length, { timeout: 20_000 });
}

const queue = (page: Page) => page.getByRole('button', { name: /^Photo \d/ });
const nameBox = (page: Page) => page.getByLabel('Name', { exact: true });
const drafts = (page: Page) => readStore<Draft>(page, 'drafts');
const settled = (page: Page) =>
  expect.poll(async () => (await drafts(page)).filter((d) => d.analysis.status === 'pending').length, { timeout: 20_000 }).toBe(0);

test('1. typing during analysis wins, on screen and in the database', async ({ page }) => {
  await begin(page, { delay: 4000 });
  await upload(page, GREEN, NAVY);
  await queue(page).nth(1).click();
  await nameBox(page).fill('MY OWN WORDS');
  await settled(page);

  await expect(nameBox(page)).toHaveValue('MY OWN WORDS');
  await expect(page.getByLabel('Category', { exact: true })).toHaveValue('bottom');
  const jeans = (await drafts(page)).find((d) => d.category === 'bottom')!;
  expect(jeans).toMatchObject({ name: 'MY OWN WORDS', subcategory: 'jeans', fieldSource: { name: 'user', category: 'ai' } });
  await page.reload();
  await queue(page).nth(1).click();
  await expect(nameBox(page)).toHaveValue('MY OWN WORDS');
});

test('1. keystrokes that straddle the answer are all kept', async ({ page }) => {
  await begin(page, { delay: 1500 });
  await upload(page, GREEN);
  const words = 'typed slowly right through the answer';
  await nameBox(page).pressSequentially(words, { delay: 70 });
  await settled(page);
  await expect(nameBox(page)).toHaveValue(words);
  await expect.poll(async () => (await drafts(page))[0]!.name).toBe(words);
  expect((await drafts(page))[0]!.subcategory).toBe('sweatshirt');
});

test('2. apply to the rest leaves correct guesses', async ({ page }) => {
  await begin(page);
  await upload(page, GREEN, NAVY);
  await settled(page);
  await expect(page.getByLabel('Type', { exact: true })).toHaveValue('sweatshirt');
  await page.getByLabel('Type', { exact: true }).selectOption('sweater');
  await page.getByRole('button', { name: 'Apply to the rest' }).click();
  await page.getByRole('button', { name: 'Apply', exact: true }).click();
  await expect(page.getByText(/Nothing to change/)).toBeVisible();
  expect((await drafts(page)).find((d) => d.name === 'AI jeans')).toMatchObject({
    category: 'bottom', subcategory: 'jeans', fieldSource: { category: 'ai' },
  });
});

test('2. guesses are replaced only on request', async ({ page }) => {
  await begin(page);
  await upload(page, GREEN, NAVY);
  await settled(page);
  await page.getByLabel('Type', { exact: true }).selectOption('sweater');
  await page.getByRole('button', { name: 'Apply to the rest' }).click();
  await page.getByRole('button', { name: 'Replace AI guesses too' }).click();
  await page.getByRole('button', { name: 'Apply', exact: true }).click();
  await expect.poll(async () => (await drafts(page)).filter((d) => d.subcategory === 'sweater').length).toBe(2);
});

test('3. correcting the type keeps the AI’s ratings', async ({ page }) => {
  await begin(page);
  await upload(page, GREEN);
  await settled(page);
  await page.getByLabel('Type', { exact: true }).selectOption('hoodie');
  await expect.poll(async () => (await drafts(page))[0]!.subcategory).toBe('hoodie');
  expect((await drafts(page))[0]).toMatchObject({ warmth: 5, formality: 1 });
});

test('4. every photo shows during analysis, three run at a time', async ({ page }) => {
  await begin(page, { hold: true });
  await upload(page, GREEN, NAVY, GREEN, NAVY, GREEN);
  await expect(page.getByRole('button', { name: /^Photo 5, analyzing/ })).toBeVisible();
  await expect(page.getByText('Analyzing… you can keep typing.')).toBeVisible();
  await expect(page.getByRole('list', { name: 'Colors' })).toContainText('Measured from photo');
  await page.evaluate(() => (window.fakeAI.hold = false));
  await settled(page);
  const calls = await page.evaluate(() => window.fakeAI.calls);
  expect(calls).toHaveLength(5);
  expect(Math.max(...calls.map((c) => c.active))).toBe(3);
});

test('5. reloading mid-analysis resumes', async ({ page }) => {
  await begin(page, { delay: 2000 });
  await upload(page, GREEN, NAVY);
  await page.reload();
  await expect(queue(page)).toHaveCount(2);
  await settled(page);
  expect((await drafts(page)).map((d) => d.category).sort()).toEqual(['bottom', 'top']);
});

test('5. analysis continues on another screen', async ({ page }) => {
  await begin(page, { delay: 1500 });
  await upload(page, GREEN);
  await go(page, 'Closet');
  await settled(page);
  await go(page, 'Add');
  await expect(nameBox(page)).toHaveValue('AI green sweatshirt');
});

test('6. the AI hears the user’s description', async ({ page }) => {
  await begin(page, { delay: 300 });
  await upload(page, GREEN);
  await settled(page);
  expect(await page.evaluate(() => window.fakeAI.calls[0]!.hint)).toBe('');

  const words = 'my old college crewneck';
  await page.getByLabel('Description').fill(words);
  await page.getByRole('button', { name: 'Update guesses with my description' }).click();
  await expect(nameBox(page)).toHaveValue(`AI: ${words}`);
  await expect(page.getByLabel('Description')).toHaveValue(words);
  await expect(page.getByRole('button', { name: 'Update guesses with my description' })).toHaveCount(0);
});

test('a good guess takes one tap to save', async ({ page }) => {
  await begin(page, { delay: 2500 });
  await upload(page, GREEN);
  const save = page.getByRole('button', { name: 'Save', exact: true });
  await expect(save).toBeDisabled();
  await expect(save).toBeEnabled();
  await expect(page.getByText('AI guess').first()).toBeVisible();
  await save.click();
  await expect(page.getByText(/all of them/)).toBeVisible();
  const [garment] = await readStore<Garment>(page, 'garments');
  expect(garment).toMatchObject({ category: 'top', subcategory: 'sweatshirt', warmth: 5 });
  expectHexNear(garment!.colors[0]!.hex, GREEN);
});

test('color is re-measured inside the AI’s box', async ({ page }) => {
  // The box holds only the white wall, so a changed color proves it was used.
  await begin(page, { box: { x: 0, y: 0, width: 0.18, height: 0.18 } });
  await upload(page, GREEN);
  await settled(page);
  await expect(page.getByLabel('Name of color 1')).toHaveValue('white');
});

test('a color the user picked survives the AI’s box', async ({ page }) => {
  await begin(page, { delay: 3000, box: { x: 0, y: 0, width: 0.18, height: 0.18 } });
  await upload(page, GREEN);
  await page.getByLabel('Name of color 1').selectOption('olive');
  await settled(page);
  await expect(page.getByLabel('Name of color 1')).toHaveValue('olive');
});

for (const mode of ['fail', 'garbage'] as const) {
  test(`a ${mode} answer keeps the photo and allows a retry`, async ({ page }) => {
    await begin(page, { mode, delay: 100 });
    await upload(page, GREEN);
    await expect(page.getByText(/couldn’t analyze this one/)).toBeVisible();
    await page.evaluate(() => {
      window.fakeAI.mode = 'ok';
    });
    await page.getByRole('button', { name: 'Try again' }).click();
    await expect(nameBox(page)).toHaveValue('AI green sweatshirt');
  });
}

test('bad fields are dropped and good ones kept', async ({ page }) => {
  await begin(page, { mode: 'some-bad-fields', delay: 100 });
  await upload(page, GREEN);
  await settled(page);
  expect((await drafts(page))[0]).toMatchObject({ category: 'top', subcategory: null, warmth: 3, pinned: false });
});

test('a hung model times out', async ({ page }) => {
  await page.clock.install();
  await begin(page, { mode: 'hang', delay: 0 });
  await upload(page, GREEN);
  await expect.poll(() => page.evaluate(() => window.fakeAI.calls.length)).toBe(1);
  await page.clock.fastForward(31_000);
  await expect(page.getByText(/couldn’t analyze this one/)).toBeVisible();
});

test('works without HTTPS-only locks', async ({ page }) => {
  await page.addInitScript(() => Object.defineProperty(navigator, 'locks', { value: undefined, configurable: true }));
  await begin(page);
  await upload(page, GREEN);
  await expect(nameBox(page)).toHaveValue('AI green sweatshirt');
});

test('two tabs don’t analyze the same photo twice', async ({ page, context }) => {
  await begin(page, { delay: 2500 });
  await upload(page, GREEN);
  const other = await context.newPage();
  await other.addInitScript(() => {
    window.fakeAI = { delay: 2500, mode: 'ok', calls: [], active: 0 };
  });
  await other.goto('/add');
  await settled(page);
  await other.waitForTimeout(400);
  expect(await other.evaluate(() => window.fakeAI.calls.length)).toBe(0);
});

for (const scheme of ['light', 'dark'] as const) {
  test(`tagging is accessible in ${scheme}`, async ({ page }) => {
    await page.emulateMedia({ colorScheme: scheme, reducedMotion: 'reduce' });
    await page.addInitScript((theme) => localStorage.setItem('butler.theme', theme), scheme);
    await begin(page, { delay: 5000 });
    const scan = async (where: string) => {
      await page.evaluate(() => Promise.all(document.getAnimations().filter((a) => a.effect?.getTiming().iterations !== Infinity).map((a) => a.finished.catch(() => {}))));
      const { violations } = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa']).analyze();
      expect.soft(violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target).join()}`), where).toEqual([]);
      await expectNoSideScroll(page);
    };
    await upload(page, GREEN);
    await scan('analyzing');
    await settled(page);
    await expect(page.getByText('AI guess').first()).toBeVisible();
    await scan('guessed');
    await page.getByRole('button', { name: 'Pick a color from the photo' }).click();
    await expect(page.getByTestId('picked-hex')).toBeVisible();
    await scan('eyedropper');
  });
}
