import { expect, test } from '@playwright/test';
import {
  applyTimeSkip,
  attachConsoleProbe,
  firstUpgradeControl,
  freeGemsAdControl,
  readHudNumber,
  readTrackLevelFromHud,
  shopNavControl,
  waitForGameReady,
  waitForSavedTrackLevel,
} from './helpers.ts';

test.describe('phone smoke flows', () => {
  test('loads without console errors', async ({ page }) => {
    const probe = attachConsoleProbe(page);
    await page.goto('/');
    await waitForGameReady(page);
    await expect(page).toHaveTitle(/Ironline Tycoon/i);
    await page.waitForTimeout(750);
    expect(probe.errors, probe.errors.join('\n')).toEqual([]);
  });

  test('buys the first upgrade', async ({ page }) => {
    await page.goto('/');
    await waitForGameReady(page);

    const cashBefore = await readHudNumber(page, 'Cash balance');
    const levelBefore = (await readTrackLevelFromHud(page)) ?? 1;
    const upgrade = await firstUpgradeControl(page);
    await expect(upgrade).toBeEnabled();
    await upgrade.click();

    await expect
      .poll(async () => readHudNumber(page, 'Cash balance'))
      .toBeLessThan(cashBefore);

    const levelAfter = await readTrackLevelFromHud(page);
    if (levelAfter !== null) {
      expect(levelAfter).toBeGreaterThan(levelBefore);
    }
  });

  test('keeps a save after reload', async ({ page }) => {
    await page.goto('/');
    await waitForGameReady(page);

    const upgrade = await firstUpgradeControl(page);
    await upgrade.click();
    const levelAfterBuy = (await readTrackLevelFromHud(page)) ?? 2;
    await waitForSavedTrackLevel(page, levelAfterBuy);

    await page.reload();
    await waitForGameReady(page);

    const levelAfterReload = await readTrackLevelFromHud(page);
    if (levelAfterReload !== null) {
      expect(levelAfterReload).toBe(levelAfterBuy);
    }
    await expect.poll(async () => {
      return page.evaluate(() => {
        const raw = localStorage.getItem('ironline_save_v1');
        if (!raw) return null;
        const parsed = JSON.parse(raw) as { tracks?: { oak_t0?: { level?: number } } };
        return parsed.tracks?.oak_t0?.level ?? null;
      });
    }).toBe(levelAfterBuy);
  });

  test('shows the offline-earnings popup after a simulated time skip', async ({ page }) => {
    await page.goto('/');
    await waitForGameReady(page);

    const upgrade = await firstUpgradeControl(page);
    await upgrade.click();
    await waitForSavedTrackLevel(page, 2);

    await applyTimeSkip(page, 2 * 60 * 60 * 1000);
    await page.reload();
    await waitForGameReady(page);

    await expect(page.getByText(/Welcome Back/i)).toBeVisible();
    await expect(page.getByRole('button', { name: /Collect/i })).toBeVisible();
  });

  test('grants the rewarded-ad sandbox reward', async ({ page }) => {
    await page.goto('/');
    await waitForGameReady(page);

    const gemsBefore = await readHudNumber(page, 'Gems balance');
    const shop = await shopNavControl(page);
    await shop.click();

    const watch = await freeGemsAdControl(page);
    await expect(watch).toBeEnabled();
    await watch.click();

    await expect(page.getByText(/\+15 Free Gems earned/i)).toBeVisible({ timeout: 8_000 });
    await expect
      .poll(async () => readHudNumber(page, 'Gems balance'))
      .toBe(gemsBefore + 15);
  });
});
