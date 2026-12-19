import { expect, test } from '@playwright/test';
import { go, mockWeather, photo, start } from './helpers';

test.beforeEach(async ({ page }) => mockWeather(page));

test('500 items scroll, filter and restore position', async ({ page }, info) => {
  test.slow(!!process.env.CI, 'seeding and scrolling 500 items is slow on a shared runner');
  await start(page);
  const base64 = (await photo(page, '#25365a', 'image/jpeg', 300, 400)).toString('base64');
  await page.evaluate((data) => new Promise<void>((resolve) => {
    const open = indexedDB.open('ai-butler');
    open.onsuccess = () => {
      const userId = localStorage.getItem('butler.session');
      const bytes = Uint8Array.from(atob(data), (c) => c.charCodeAt(0)).buffer;
      const categories = ['top', 'bottom', 'one_piece', 'outerwear', 'footwear'];
      const tx = open.result.transaction(['garments', 'images'], 'readwrite');
      for (let i = 0; i < 500; i++) {
        const at = new Date(1_750_000_000_000 + i * 1000).toISOString();
        tx.objectStore('images').put({ id: `i${i}`, userId, type: 'image/jpeg', full: bytes, thumbType: 'image/jpeg', thumb: bytes });
        tx.objectStore('garments').put({
          id: `g${i}`, userId, createdAt: at, updatedAt: at, name: `Piece ${i}`, description: '', category: categories[i % 5],
          subcategory: null, colors: [], pattern: null, materials: [], brand: '', size: '', fit: null, formality: 3, warmth: 3,
          waterResistant: false, seasons: [], occasions: [], tags: [], preference: { level: 'normal', weight: 0.5 },
          pinned: false, status: 'available', imageId: `i${i}`, fieldSource: {}, isSample: false,
        });
      }
      tx.oncomplete = () => resolve();
    };
  }), base64);

  await page.goto('/closet');
  const tiles = page.getByRole('list', { name: 'Clothes' }).getByRole('listitem');
  await expect(tiles).toHaveCount(500);
  expect(await page.locator('main img').count(), 'photos load lazily').toBeLessThan(120);

  // A starved CI runner can stop producing frames altogether, and then requestAnimationFrame never calls back.
  // Stop waiting after 20 s and treat the missing frames as infinitely slow, so the test reports it instead of hanging.
  const frames = await page.evaluate(() => new Promise<number[]>((resolve) => {
    const times: number[] = [];
    let last = performance.now();
    const finish = () => resolve([...times, ...Array<number>(120 - times.length).fill(Infinity)].sort((a, b) => a - b));
    const deadline = setTimeout(finish, 20_000);
    const step = (now: number) => {
      times.push(now - last);
      last = now;
      window.scrollBy(0, 120);
      if (times.length < 120) requestAnimationFrame(step);
      else { clearTimeout(deadline); finish(); }
    };
    requestAnimationFrame(step);
  }));
  const median = frames[60]!;
  const p95 = frames[114]!;
  const stalled = frames.filter((t) => t === Infinity).length;
  if (stalled) console.log(`PERF ${info.project.name}: the page stopped rendering, ${stalled} of 120 frames never came`);

  await page.evaluate(() => window.scrollTo(0, 0));
  const started = Date.now();
  await page.getByRole('group', { name: 'Category' }).getByRole('button', { name: 'Shoes' }).click();
  await expect(tiles).toHaveCount(100);
  const filter = Date.now() - started;
  console.log(`PERF ${info.project.name}: frame median ${median.toFixed(1)}ms, p95 ${p95.toFixed(1)}ms, filter ${filter}ms`);
  // Speed budgets only mean something on a machine that isn't shared. CI runners have measured 33–455 ms
  // for the same code, so there the numbers are logged and not asserted.
  if (!process.env.CI) {
    expect(median).toBeLessThan(40);
    expect(filter).toBeLessThan(2000);
  }

  // Rows must not change size as they come into view: Safari doesn't compensate, so taps would miss.
  const height = () => page.evaluate(() => document.documentElement.scrollHeight);
  const before = await height();
  await tiles.last().scrollIntoViewIfNeeded();
  await page.waitForTimeout(300);
  expect(await height(), 'layout shift while scrolling').toBe(before);

  await tiles.nth(40).scrollIntoViewIfNeeded();
  await page.waitForTimeout(300);
  const y = await page.evaluate(() => window.scrollY);
  await tiles.nth(40).getByRole('link').click();
  await page.getByRole('button', { name: 'Back' }).click();
  await expect(tiles).toHaveCount(100);
  await expect.poll(async () => Math.abs((await page.evaluate(() => window.scrollY)) - y)).toBeLessThan(20);
});

test('typing then immediately switching, saving or reloading loses nothing', async ({ page }) => {
  await start(page);
  await go(page, 'Add');
  await page.getByTestId('library-input').setInputFiles([
    { name: 'a.jpg', mimeType: 'image/jpeg', buffer: await photo(page, '#111111') },
    { name: 'b.jpg', mimeType: 'image/jpeg', buffer: await photo(page, '#999999') },
  ]);
  const queue = page.getByRole('button', { name: /^Photo \d/ });
  await expect(queue).toHaveCount(2);

  const name = page.getByLabel('Name', { exact: true });
  await page.getByLabel('Category', { exact: true }).selectOption('top');
  await name.fill('Typed then switched');
  await queue.nth(1).click();
  await expect(name).toHaveValue('');
  await queue.nth(0).click();
  await expect(name).toHaveValue('Typed then switched');

  await name.fill('Typed then saved');
  await page.getByRole('button', { name: 'Save & next' }).click();
  await expect(queue).toHaveCount(1);
  await go(page, 'Closet');
  await page.getByRole('link', { name: /Typed then saved/ }).click();

  await name.fill('Typed then left');
  await go(page, 'Closet');
  await expect(page.getByRole('link', { name: /Typed then left/ })).toBeVisible();
});

test.describe('installed', () => {
  test.use({ serviceWorkers: 'allow' });
  test('works offline', async ({ page, context, browserName }) => {
    test.skip(browserName !== 'chromium', 'Playwright cannot test service workers offline in WebKit');
    await start(page);
    await page.evaluate(async () => void (await navigator.serviceWorker.ready));
    await page.reload();
    await context.setOffline(true);
    await page.reload();
    await go(page, 'Closet');
    await expect(page.getByText('Your closet is empty')).toBeVisible();

    await go(page, 'Settings');
    await page.getByLabel('Your name').fill('Offline Sam');
    await page.waitForTimeout(700);
    await page.reload();
    await expect(page.getByLabel('Your name')).toHaveValue('Offline Sam');
  });
});
