import { expect, test } from '@playwright/test';
import { fileURLToPath } from 'node:url';
import { go, mockWeather, photo, readStore, start, startWithSamples } from './helpers';

test('empty closet', async ({ page }) => {
  await mockWeather(page);
  await start(page);
  await expect(page.getByText('Let’s fill your closet')).toBeVisible();
});

test('everything in laundry', async ({ page }) => {
  await mockWeather(page);
  await startWithSamples(page);
  await go(page, 'Closet');
  await page.getByRole('button', { name: 'Select', exact: true }).click();
  await page.getByRole('button', { name: 'Select all' }).click();
  await page.getByRole('button', { name: 'Change…' }).click();
  await page.getByRole('dialog').getByLabel('Status', { exact: true }).selectOption('laundry');
  await page.getByRole('button', { name: 'Apply changes' }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await go(page, 'Today');
  await expect(page.getByRole('button', { name: 'Dress me' })).toBeDisabled();
  await expect(page.getByText(/Nothing is available/)).toBeVisible();
});

test('weather down: manual entry still works', async ({ page }) => {
  await mockWeather(page, { fail: true });
  await startWithSamples(page);
  await page.getByRole('button', { name: 'Add location' }).click();
  await page.getByRole('dialog').getByLabel('City', { exact: true }).fill('Testville');
  await page.getByRole('button', { name: 'Search for city' }).click();
  await expect(page.getByText(/City search isn’t reachable/)).toBeVisible();
  await page.getByRole('button', { name: 'Close', exact: true }).click();

  await page.getByRole('button', { name: 'Enter weather' }).click();
  await page.getByLabel(/^Temperature/).fill('20');
  await page.getByRole('radio', { name: 'Snow' }).click();
  await page.getByRole('button', { name: 'Use this weather' }).click();
  await expect(page.getByRole('region', { name: 'Weather' })).toContainText('snow');
  await page.getByRole('button', { name: 'Dress me' }).click();
  await expect(page.getByRole('article')).toHaveCount(3);
});

test('location denied', async ({ page }) => {
  await mockWeather(page);
  await page.addInitScript(() => {
    navigator.geolocation.getCurrentPosition = (_, fail) =>
      fail?.({ code: 1, PERMISSION_DENIED: 1, POSITION_UNAVAILABLE: 2, TIMEOUT: 3, message: 'denied' });
  });
  await startWithSamples(page);
  await page.getByRole('button', { name: 'Add location' }).click();
  await page.getByRole('button', { name: 'Use my location' }).click();
  await expect(page.getByText(/Location access was declined/)).toBeVisible();
});

test('a bad file is reported and the good one is kept', async ({ page }) => {
  await mockWeather(page);
  await start(page);
  await go(page, 'Add');
  await page.getByTestId('library-input').setInputFiles([
    { name: 'broken.jpg', mimeType: 'image/jpeg', buffer: Buffer.from('not an image') },
    { name: 'good.png', mimeType: 'image/png', buffer: await photo(page, '#336699', 'image/png') },
  ]);
  await expect(page.getByRole('alert').filter({ hasText: 'broken.jpg' })).toBeVisible();
  await expect(page.getByRole('button', { name: /^Photo \d/ })).toHaveCount(1);
});

test('storage full is explained', async ({ page }) => {
  await mockWeather(page);
  await start(page);
  await go(page, 'Add');
  await page.evaluate(() => {
    IDBObjectStore.prototype.add = () => {
      throw new DOMException('Quota exceeded', 'QuotaExceededError');
    };
  });
  await page.getByTestId('library-input').setInputFiles({ name: 'a.jpg', mimeType: 'image/jpeg', buffer: await photo(page, '#333333') });
  await expect(page.getByText(/out of storage/)).toBeVisible();
});

test('a real iPhone-format photo is converted', async ({ page }) => {
  await mockWeather(page);
  await start(page);
  await go(page, 'Add');
  await page.getByTestId('library-input').setInputFiles(fileURLToPath(new URL('./fixtures/garment.heic', import.meta.url)));
  await expect(page.getByRole('button', { name: /^Photo \d/ })).toHaveCount(1, { timeout: 30_000 });
  const [image] = await readStore<{ type: string }>(page, 'images');
  expect(image?.type).toBe('image/jpeg');
});

test('orientation is applied, size capped, GPS stripped', async ({ page }) => {
  await mockWeather(page);
  await start(page);
  await go(page, 'Add');

  const jpeg = await photo(page, '#884422', 'image/jpeg', 2400, 1200);
  // EXIF: orientation 6 (rotate 90°) plus a GPS block.
  const tiff = Buffer.from(
    '4d4d002a00000008' + '0002' + '011200030000000100060000' + '882500040000000100000026' + '00000000'
    + '0001' + '0001000200000002' + '4e000000' + '00000000',
    'hex',
  );
  const body = Buffer.concat([Buffer.from('Exif\0\0'), tiff]);
  const length = Buffer.alloc(2);
  length.writeUInt16BE(body.length + 2);
  const tagged = Buffer.concat([jpeg.subarray(0, 2), Buffer.from([0xff, 0xe1]), length, body, jpeg.subarray(2)]);

  await page.getByTestId('camera-input').setInputFiles({ name: 'rotated.jpg', mimeType: 'image/jpeg', buffer: tagged });
  await expect(page.getByRole('button', { name: /^Photo \d/ })).toHaveCount(1);

  const stored = await page.evaluate(() => new Promise<{ width: number; height: number; gps: boolean }>((resolve) => {
    const open = indexedDB.open('ai-butler');
    open.onsuccess = () => {
      const all = open.result.transaction('images').objectStore('images').getAll();
      all.onsuccess = () => {
        const { full, type } = all.result[0];
        const bytes = new Uint8Array(full);
        // GPS IFD pointer, tag 0x8825, inside the first kilobyte where EXIF lives.
        const head = [...bytes.slice(0, 1024)].map((b) => b.toString(16).padStart(2, '0')).join('');
        const image = new Image();
        image.onload = () => resolve({ width: image.naturalWidth, height: image.naturalHeight, gps: head.includes('882500040000') });
        image.src = URL.createObjectURL(new Blob([full], { type }));
      };
    };
  }));
  expect(stored).toEqual({ width: 800, height: 1600, gps: false });
});

test('works over plain HTTP, without randomUUID', async ({ page }) => {
  await mockWeather(page);
  await page.addInitScript(() => Object.defineProperty(crypto, 'randomUUID', { value: undefined, configurable: true }));
  await startWithSamples(page);
});
