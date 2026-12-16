import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';
import { expectNoSideScroll, go, mockWeather, photo, signUp } from './helpers';

async function check(page: Page, where: string) {
  await page.evaluate(() => Promise.all(document.getAnimations().map((a) => a.finished.catch(() => {}))));
  const { violations } = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa']).analyze();
  expect.soft(violations.map((v) => `${v.id}: ${v.nodes.slice(0, 3).map((n) => `${n.target} ${n.failureSummary}`).join(' | ')}`), where).toEqual([]);
  await expectNoSideScroll(page);

  const small = await page.evaluate(() =>
    [...document.querySelectorAll<HTMLElement>('button, a[href]')]
      .filter((el) => el.checkVisibility() && !el.closest('.sr-only') && !el.classList.contains('sr-only'))
      .map((el) => ({ box: el.getBoundingClientRect(), name: el.getAttribute('aria-label') ?? el.textContent?.trim(), inline: getComputedStyle(el).display === 'inline' }))
      .filter(({ box, inline }) => !inline && box.width > 1 && (box.width < 43.5 || box.height < 43.5))
      .map(({ box, name }) => `${name} ${Math.round(box.width)}x${Math.round(box.height)}`));
  expect.soft(small, `touch targets: ${where}`).toEqual([]);
}

for (const scheme of ['light', 'dark'] as const) {
  test(`accessible in ${scheme}`, async ({ page }) => {
    test.setTimeout(150_000);
    await page.emulateMedia({ colorScheme: scheme, reducedMotion: 'reduce' });
    await page.addInitScript((theme) => localStorage.setItem('butler.theme', theme), scheme);
    await mockWeather(page);
    await page.goto('/sign-in');
    await check(page, 'sign in');
    await signUp(page);
    await check(page, 'onboarding');
    await page.getByRole('button', { name: 'Skip setup' }).click();
    await expect(page.getByText('Let’s fill your closet')).toBeVisible();
    await check(page, 'empty today');
    await page.getByRole('button', { name: 'Try a sample closet' }).click();
    await page.getByRole('button', { name: 'Dress me' }).click({ timeout: 25_000 });
    await expect(page.getByRole('article')).toHaveCount(3);
    await check(page, 'today');
    await go(page, 'Closet');
    await expect(page.getByRole('searchbox')).toBeVisible();
    await check(page, 'closet');
    await page.getByRole('button', { name: /^Filters/ }).click();
    await check(page, 'filters');
    await page.keyboard.press('Escape');
    await page.getByRole('list', { name: 'Clothes' }).getByRole('link').first().click();
    await expect(page.getByText('Times worn')).toBeVisible();
    await check(page, 'item');
    for (const name of ['Laundry', 'Looks', 'Settings', 'Add']) {
      await go(page, name);
      await check(page, name);
    }
    await page.getByTestId('library-input').setInputFiles({ name: 'a.jpg', mimeType: 'image/jpeg', buffer: await photo(page, '#336699') });
    await expect(page.getByRole('button', { name: /^Photo \d/ })).toHaveCount(1);
    await check(page, 'tagging');
  });
}
