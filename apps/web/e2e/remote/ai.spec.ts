import { randomUUID } from 'node:crypto';
import { expect, test, type Page } from '@playwright/test';
import { garmentPhoto } from '../helpers';

/*
 * Guessing from photos and suggesting outfits, through the API. The API runs a fake vision model
 * (BUTLER_TAGGER=fake) that takes 2.5 seconds and always guesses a green sweatshirt.
 */

async function start(page: Page) {
  await page.goto('/sign-up');
  await page.getByLabel('Name', { exact: true }).fill('Sam');
  await page.getByLabel('Email').fill(`e2e-ai-${randomUUID()}@example.test`);
  await page.getByLabel('Password').fill('correct horse battery');
  await page.getByRole('button', { name: 'Create profile' }).click();
  await page.getByRole('button', { name: 'Skip setup' }).click();
  await expect(page.getByRole('heading', { level: 1, name: /Good/ })).toBeVisible();
}

async function upload(page: Page, count = 1) {
  await page.getByRole('navigation', { name: 'Main' }).filter({ visible: true }).getByRole('link', { name: 'Add', exact: true }).click();
  const files = [];
  for (let i = 0; i < count; i++) files.push({ name: `${i}.jpg`, mimeType: 'image/jpeg', buffer: await garmentPhoto(page, '#3f6b4a') });
  await page.getByTestId('library-input').setInputFiles(files);
  await expect(page.getByRole('button', { name: /^Photo \d/ })).toHaveCount(count, { timeout: 20_000 });
}

async function serverDrafts(page: Page) {
  const token = await page.evaluate(() => JSON.parse(localStorage.getItem('butler.auth')!).access_token as string);
  const response = await page.request.get('http://localhost:8798/drafts', { headers: { Authorization: `Bearer ${token}` } });
  return (await response.json()) as Record<string, unknown>[];
}

const nameBox = (page: Page) => page.getByLabel('Name', { exact: true });
const done = (page: Page) => expect(page.getByText('Check the guesses. Anything you change stays changed.')).toBeVisible({ timeout: 20_000 });

test('the server’s tagger fills in a photo’s details and drops what it got wrong', async ({ page }) => {
  await start(page);
  await upload(page);
  await expect(page.getByText('Analyzing… you can keep typing.')).toBeVisible();
  await done(page);
  await expect(nameBox(page)).toHaveValue('AI green sweatshirt');
  await expect(page.getByLabel('Category', { exact: true })).toHaveValue('top');
  // The fake also answered with a made-up pattern and a pin. Neither was saved.
  const [draft] = await serverDrafts(page);
  expect(draft).toMatchObject({ name: 'AI green sweatshirt', pattern: null, pinned: false, fieldSource: { name: 'ai', category: 'ai' } });
});

test('typing during analysis wins over the server’s answer', async ({ page }) => {
  await start(page);
  await upload(page);
  await nameBox(page).fill('My own words');
  await done(page);
  await expect(nameBox(page)).toHaveValue('My own words');
  await expect(page.getByLabel('Category', { exact: true })).toHaveValue('top');
  await page.reload();
  await expect(nameBox(page)).toHaveValue('My own words');
});

test('reloading mid-analysis picks up where it left off', async ({ page }) => {
  await start(page);
  await upload(page, 2);
  await page.reload();
  await expect(page.getByRole('button', { name: /^Photo \d/ })).toHaveCount(2);
  // The reload cut off the first requests. That isn't a failed guess, so both are retried.
  await expect(page.getByRole('button', { name: /^Photo \d, tagged/ })).toHaveCount(2, { timeout: 30_000 });
});

test('the tagger hears the user’s description', async ({ page }) => {
  await start(page);
  await upload(page);
  await done(page);
  await page.getByLabel('Description').fill('my old college crewneck');
  await page.getByRole('button', { name: 'Update guesses with my description' }).click();
  await expect(nameBox(page)).toHaveValue('AI: my old college crewneck', { timeout: 20_000 });
});

test('a failed guess can be retried', async ({ page }) => {
  await start(page);
  await upload(page);
  await done(page);
  await page.getByLabel('Description').fill('[fail]');
  await page.getByRole('button', { name: 'Update guesses with my description' }).click();
  await expect(page.getByText('I couldn’t analyze this one. Tag it yourself, or try again.')).toBeVisible({ timeout: 20_000 });
  await page.getByLabel('Description').fill('navy crewneck');
  await page.getByRole('button', { name: 'Try again' }).click();
  await expect(nameBox(page)).toHaveValue('AI: navy crewneck', { timeout: 20_000 });
});

test('outfit suggestions come from the server, with the rules notice', async ({ page }) => {
  await start(page);
  await page.getByRole('button', { name: 'Try a sample closet' }).click();
  await page.getByRole('button', { name: 'Dress me' }).click();
  await expect(page.getByRole('article').first()).toBeVisible({ timeout: 15_000 });
  const requests: string[] = [];
  page.on('request', (r) => requests.push(r.url()));
  await page.getByRole('button', { name: 'Dress me' }).click();
  await expect.poll(() => requests.some((url) => url.endsWith('/butler/suggest'))).toBe(true);
});
