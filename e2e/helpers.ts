import { expect, type Page } from '@playwright/test';

/** No test touches the real weather service. */
export async function mockWeather(page: Page, options: { fail?: boolean; celsius?: number; code?: number } = {}) {
  const { fail = false, celsius = 8, code = 63 } = options;
  await page.route('https://geocoding-api.open-meteo.com/**', (route) =>
    fail ? route.abort() : route.fulfill({
      headers: { 'access-control-allow-origin': '*' },
      json: { results: [{ name: 'Testville', admin1: 'Test State', country: 'Testland', latitude: 45.1234, longitude: -93.5678 }] },
    }));
  await page.route('https://api.open-meteo.com/**', (route) => {
    if (fail) return route.abort();
    const start = new Date();
    const time = Array.from({ length: 16 * 24 }, (_, i) => {
      const at = new Date(start.getFullYear(), start.getMonth(), start.getDate(), i);
      const pad = (n: number) => String(n).padStart(2, '0');
      return `${at.getFullYear()}-${pad(at.getMonth() + 1)}-${pad(at.getDate())}T${pad(at.getHours())}:00`;
    });
    const all = (value: number) => time.map(() => value);
    return route.fulfill({
      headers: { 'access-control-allow-origin': '*' },
      json: {
        timezone: 'UTC',
        hourly: {
          time, temperature_2m: all(celsius), apparent_temperature: all(celsius - 2),
          precipitation_probability: all(80), weather_code: all(code), wind_speed_10m: all(12),
        },
      },
    });
  });
}

export async function signUp(page: Page) {
  await page.goto('/sign-up');
  await page.getByLabel('Name', { exact: true }).fill('Sam');
  await page.getByLabel('Email').fill('sam@example.com');
  await page.getByLabel('Password').fill('demo-only');
  await page.getByRole('button', { name: 'Create profile' }).click();
  await expect(page.getByText('Step 1 of 3')).toBeVisible();
}

export async function start(page: Page) {
  await signUp(page);
  await page.getByRole('button', { name: 'Skip setup' }).click();
  await expect(page.getByRole('heading', { level: 1, name: /Good/ })).toBeVisible();
}

export async function startWithSamples(page: Page) {
  await start(page);
  await page.getByRole('button', { name: 'Try a sample closet' }).click();
  await expect(page.getByRole('button', { name: 'Dress me' })).toBeVisible({ timeout: 25_000 });
}

export async function go(page: Page, name: string) {
  if (name === 'Settings') await page.getByRole('link', { name }).filter({ visible: true }).first().click();
  else await page.getByRole('navigation', { name: 'Main' }).filter({ visible: true }).getByRole('link', { name, exact: true }).click();
}

export async function photo(page: Page, color: string, type = 'image/jpeg', width = 600, height = 800) {
  const base64 = await page.evaluate(([fill, mime, w, h]) => {
    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const context = canvas.getContext('2d')!;
    context.fillStyle = fill;
    context.fillRect(0, 0, w, h);
    return canvas.toDataURL(mime).split(',')[1]!;
  }, [color, type, width, height] as const);
  return Buffer.from(base64, 'base64');
}

export async function expectNoSideScroll(page: Page) {
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  expect(overflow, `sideways scroll on ${page.url()}`).toBeLessThanOrEqual(0);
}

/** Reads a raw object store, for checking what was really saved. */
export function readStore<T>(page: Page, store: string) {
  return page.evaluate((name) => new Promise<unknown[]>((resolve, reject) => {
    const open = indexedDB.open('ai-butler');
    open.onerror = () => reject(open.error);
    open.onsuccess = () => {
      const all = open.result.transaction(name).objectStore(name).getAll();
      all.onsuccess = () => {
        resolve(all.result);
        open.result.close();
      };
    };
  }), store) as Promise<T[]>;
}

/** A white photo with a garment-colored block in the middle. */
export async function garmentPhoto(page: Page, color: string) {
  const base64 = await page.evaluate((fill) => {
    const canvas = document.createElement('canvas');
    canvas.width = 900;
    canvas.height = 1200;
    const context = canvas.getContext('2d')!;
    context.fillStyle = '#ffffff';
    context.fillRect(0, 0, 900, 1200);
    context.fillStyle = fill;
    context.fillRect(200, 260, 500, 680);
    return canvas.toDataURL('image/jpeg', 0.95).split(',')[1]!;
  }, color);
  return Buffer.from(base64, 'base64');
}

export function expectHexNear(actual: string, expected: string, tolerance = 3) {
  for (const at of [1, 3, 5]) {
    const off = Math.abs(parseInt(actual.slice(at, at + 2), 16) - parseInt(expected.slice(at, at + 2), 16));
    expect(off, `${actual} should be ${expected}`).toBeLessThanOrEqual(tolerance);
  }
}
