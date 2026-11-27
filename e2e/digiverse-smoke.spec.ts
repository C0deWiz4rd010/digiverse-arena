import { expect, test, type Page } from '@playwright/test';

test.describe('DigiVerse Arena 2.0 smoke', () => {
  test('hatch → digivice → dex → battle → arcade → gate run → roster', async ({ page }) => {
    test.setTimeout(240_000);
    const pageErrors: string[] = [];
    const consoleErrors: string[] = [];
    page.on('pageerror', (error) => pageErrors.push(error.message));
    page.on('console', (message) => {
      if (message.type() === 'error') consoleErrors.push(message.text());
    });

    // Onboarding: signal → name → egg → hatch cinematic
    await page.goto('/');
    await expect(page).toHaveURL(/\/welcome/);
    await page.getByRole('button', { name: 'Answer the call' }).click();
    await page.getByPlaceholder('Tamer name').fill('Smoke');
    await page.getByRole('button', { name: 'Continue' }).click();
    await page.getByRole('radio').first().click();
    await page.getByRole('button', { name: /Hatch/ }).click();
    await expect(page.locator('.cine__name')).toBeVisible();
    await page.locator('.cine').getByRole('button', { name: 'Continue' }).click();

    // Digivice home
    await expect(page.getByRole('heading', { name: 'Your Digivice' })).toBeVisible();
    await expect(page.locator('.partner__name')).toBeVisible();
    await page.getByRole('button', { name: /Scan/ }).click();
    await expect(page.getByText('Scanned today ✓')).toBeVisible();

    // DigiDex + detail
    await page.goto('/dex');
    await expect(page.locator('digi-dex-card').first()).toBeVisible();
    await page.getByRole('button', { name: /Spoilers off/ }).click();
    await page.goto('/dex/1');
    await expect(page.getByRole('heading', { name: 'Agumon', level: 1 })).toBeVisible();
    await expect(page.locator('digi-stat-radar')).toBeVisible();
    await expect(page.locator('digi-evo-tree')).toBeVisible();
    await expectNoBrokenVisibleImages(page);

    // Quick battle: use a move, then let auto finish
    await page.goto('/gate');
    await page.getByRole('button', { name: 'Find a battle' }).click();
    await expect(page).toHaveURL(/\/battle/);
    await page.locator('.skill').first().click();
    await page.getByRole('button', { name: 'AUTO' }).click();
    await page.getByRole('button', { name: /^Speed/ }).click();
    await expect(page.locator('.result__card')).toBeVisible({ timeout: 60_000 });
    await page.locator('.result__card').getByRole('button', { name: 'Continue' }).click();
    await expect(page).toHaveURL(/\/gate$/);

    // Arcade round
    await page.goto('/play/silhouette');
    await page.getByRole('button', { name: /Start/ }).click();
    await page.locator('.cab-choice').first().click();
    await expect(page.locator('.cab-feedback')).toBeVisible();

    // Gate run: start and enter the first node
    await page.goto('/gate');
    await page.getByRole('button', { name: /Enter the Gate|Continue run/ }).click();
    await expect(page).toHaveURL(/\/gate\/run/);
    await expect(page.locator('.node[data-state="open"]').first()).toBeVisible();
    await page.locator('.node[data-state="open"]').first().click();
    await expect(page).toHaveURL(/\/battle/);
    await page.getByRole('button', { name: 'AUTO' }).click();
    await expect(page.locator('.result__card')).toBeVisible({ timeout: 60_000 });
    await page.locator('.result__card').getByRole('button', { name: 'Continue' }).click();
    await expect(page).toHaveURL(/\/gate\/run/);

    // Roster & tamer
    await page.goto('/roster');
    await expect(page.getByRole('heading', { name: 'Your Digimon' })).toBeVisible();
    await page.goto('/tamer');
    await expect(page.locator('.tc__name')).toHaveText('Smoke');

    expect(pageErrors).toEqual([]);
    expect(consoleErrors.filter((entry) => !entry.includes('favicon'))).toEqual([]);
  });
});

async function expectNoBrokenVisibleImages(page: Page): Promise<void> {
  await expect
    .poll(
      () =>
        page.evaluate(() =>
          Array.from(document.images)
            .filter((img) => {
              const rect = img.getBoundingClientRect();
              return rect.width > 0 && rect.height > 0 && rect.bottom >= 0 && rect.top <= window.innerHeight;
            })
            .filter((img) => !img.complete || img.naturalWidth === 0)
            .map((img) => img.alt || img.currentSrc || img.src),
        ),
      { timeout: 10_000 },
    )
    .toEqual([]);
}
