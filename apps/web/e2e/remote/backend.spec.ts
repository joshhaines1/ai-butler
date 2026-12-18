import { randomUUID } from 'node:crypto';
import { expect, test, type Browser, type Page } from '@playwright/test';
import { photo } from '../helpers';

const API = /localhost:8798/;
const PASSWORD = 'correct horse battery';

async function signUp(page: Page) {
  const email = `e2e-${randomUUID()}@example.test`;
  await page.goto('/sign-up');
  await page.getByLabel('Name', { exact: true }).fill('Sam');
  await page.getByLabel('Email').fill(email);
  await page.getByLabel('Password').fill(PASSWORD);
  await page.getByRole('button', { name: 'Create profile' }).click();
  await page.getByRole('button', { name: 'Skip setup' }).click();
  await expect(page.getByRole('heading', { level: 1, name: /Good/ })).toBeVisible();
  return email;
}

async function signInElsewhere(browser: Browser, email: string) {
  const page = await (await browser.newContext()).newPage();
  await page.goto('/sign-in');
  await page.getByLabel('Email').fill(email);
  await page.getByLabel('Password').fill(PASSWORD);
  await page.getByRole('button', { name: 'Sign in' }).click();
  await expect(page.getByRole('heading', { level: 1, name: /Good/ })).toBeVisible();
  return page;
}

const nav = (page: Page, name: string) =>
  page.getByRole('navigation', { name: 'Main' }).filter({ visible: true }).getByRole('link', { name, exact: true }).click();

test('the closet and its edits follow the account to another device', async ({ page, browser }) => {
  const email = await signUp(page);
  await page.getByRole('button', { name: 'Try a sample closet' }).click();
  await expect(page.getByRole('button', { name: 'Dress me' })).toBeVisible({ timeout: 30_000 });

  await nav(page, 'Closet');
  await page.getByRole('link', { name: /Navy polo/ }).click();
  await page.getByLabel('Brand').fill('Acme');
  await page.getByRole('button', { name: 'Back' }).click();
  await page.getByRole('searchbox').pressSequentially('acme');
  await expect(page.getByRole('list', { name: 'Clothes' }).getByRole('listitem')).toHaveCount(1);

  const other = await signInElsewhere(browser, email);
  await nav(other, 'Closet');
  await other.getByRole('searchbox').pressSequentially('acme');
  const tiles = other.getByRole('list', { name: 'Clothes' }).getByRole('listitem');
  await expect(tiles).toHaveCount(1);
  await expect(tiles.first()).toContainText('Navy polo');
  // Its photo comes from the API.
  await expect(tiles.first().locator('img')).toHaveJSProperty('complete', true);
  expect(await tiles.first().locator('img').evaluate((img: HTMLImageElement) => img.naturalWidth)).toBeGreaterThan(0);
});

test('a photo added on the Add page is saved on the server', async ({ page, browser }) => {
  const email = await signUp(page);
  await nav(page, 'Add');
  await page.getByTestId('library-input').setInputFiles([{ name: 'p.jpg', mimeType: 'image/jpeg', buffer: await photo(page, '#25365a') }]);
  await expect(page.getByRole('button', { name: /^Photo 1/ })).toHaveCount(1);
  await page.getByLabel('Category', { exact: true }).selectOption('top');
  await page.getByLabel('Name', { exact: true }).fill('Harbor knit');

  // The draft, its photo and the typing survive a reload because they're on the server.
  await page.reload();
  await expect(page.getByLabel('Name', { exact: true })).toHaveValue('Harbor knit');
  await page.getByRole('button', { name: /^Save/ }).first().click();
  await expect(page.getByRole('button', { name: /^Photo \d/ })).toHaveCount(0);

  const other = await signInElsewhere(browser, email);
  await nav(other, 'Closet');
  await expect(other.getByRole('link', { name: /Harbor knit/ })).toBeVisible();
});

test('offline: says so, keeps what was typed, and saves it once back online', async ({ page, context }) => {
  await signUp(page);
  await page.getByRole('link', { name: 'Settings' }).filter({ visible: true }).first().click();
  const style = page.getByLabel(/style/i).first();
  await expect(style).toBeVisible();

  await context.setOffline(true);
  await expect(page.getByText('You’re offline. Changes won’t save until you reconnect.')).toBeVisible();
  await style.fill('Relaxed but put together');
  await expect(page.getByText("Can't reach the server. Check your connection and try again.")).toBeVisible({ timeout: 15_000 });

  await context.setOffline(false);
  await expect(page.getByText('You’re offline.')).toBeHidden();
  // The failed edit is still pending. The next change saves both.
  await style.press('End');
  await style.pressSequentially('.');
  await expect.poll(async () => {
    const token = await page.evaluate(() => JSON.parse(localStorage.getItem('butler.auth')!).access_token as string);
    const response = await page.request.get('http://localhost:8798/profile', { headers: { Authorization: `Bearer ${token}` } });
    return (await response.json()).style;
  }, { timeout: 10_000 }).toBe('Relaxed but put together.');
});

test('an expired session goes back to sign-in and says why', async ({ page }) => {
  await signUp(page);
  // A session the server no longer accepts, and that can't be renewed.
  await page.evaluate(() => {
    const session = JSON.parse(localStorage.getItem('butler.auth')!);
    localStorage.setItem('butler.auth', JSON.stringify({ ...session, access_token: 'expired.token.value', refresh_token: 'revoked' }));
  });
  await page.reload();
  await expect(page).toHaveURL(/\/sign-in$/, { timeout: 15_000 });
  await expect(page.getByText('You’ve been signed out. Sign in again to carry on.')).toBeVisible();
});

test("an unreachable server shows a way back instead of a broken page", async ({ page }) => {
  await signUp(page);
  await page.route(API, (route) => route.abort('connectionrefused'));
  await page.reload();
  await expect(page.getByRole('heading', { name: 'Can’t reach the server' })).toBeVisible({ timeout: 15_000 });
  await expect(page.getByText('Your closet is safe on our servers.')).toBeVisible();

  await page.unroute(API);
  await page.getByRole('button', { name: 'Try again' }).click();
  await expect(page.getByRole('heading', { level: 1, name: /Good/ })).toBeVisible();
});

test('a server that is briefly busy is retried without the user noticing', async ({ page }) => {
  await signUp(page);
  let refused = 0;
  await page.route(/localhost:8798\/garments$/, async (route) => {
    if (route.request().method() === 'GET' && refused < 1) {
      refused++;
      return route.fulfill({ status: 503, body: 'busy' });
    }
    return route.fallback();
  });
  // Load from scratch: after sign-up the closet may already be cached, or its request already sent.
  await page.goto('/closet');
  // The empty state needs the closet's contents, so it only shows once the retry has succeeded.
  await expect(page.getByText('Your closet is empty')).toBeVisible();
  expect(refused).toBe(1);
});

test('settings explain that the closet syncs, and offer no export or import', async ({ page }) => {
  await signUp(page);
  await page.getByRole('link', { name: 'Settings' }).filter({ visible: true }).first().click();
  await expect(page.getByText('Your closet is saved to your account, on every device you sign in on.')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Export' })).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Import' })).toHaveCount(0);
});
