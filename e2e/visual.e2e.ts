import { expect, test } from '@playwright/test';
import {
  applyTimeSkip,
  assertScreenshotLooksDrawn,
  captureVisualSnapshot,
  firstUpgradeControl,
  freeGemsAdControl,
  shopNavControl,
  waitForGameReady,
  waitForSavedTrackLevel,
} from './helpers.ts';

test.describe('visual snapshots', () => {
  test('captures phone screenshots for CI review', async ({ page }) => {
    await page.goto('/');
    await waitForGameReady(page);
    await firstUpgradeControl(page);
    await assertScreenshotLooksDrawn(page);
    const launchPath = await captureVisualSnapshot(page, '01-launch-390x844');
    expect(launchPath).toContain('01-launch-390x844.png');

    const upgrade = await firstUpgradeControl(page);
    await upgrade.click();
    await waitForSavedTrackLevel(page, 2);
    await captureVisualSnapshot(page, '02-after-first-upgrade-390x844');

    const shop = await shopNavControl(page);
    await shop.click();
    const watchPreview = await freeGemsAdControl(page);
    await watchPreview.scrollIntoViewIfNeeded();
    await expect(watchPreview).toBeVisible();
    await captureVisualSnapshot(page, '03-shop-rewarded-ads-390x844');

    const watch = await freeGemsAdControl(page);
    await watch.click();
    await expect(page.getByText(/\+15 Free Gems earned/i)).toBeVisible({ timeout: 8_000 });
    await captureVisualSnapshot(page, '04-after-sandbox-ad-reward-390x844');

    await applyTimeSkip(page, 2 * 60 * 60 * 1000);
    await page.reload();
    await waitForGameReady(page);
    await expect(page.getByText(/Welcome Back/i)).toBeVisible();
    await captureVisualSnapshot(page, '05-offline-earnings-390x844');
  });
});
