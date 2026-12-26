import { expect, type Locator, type Page } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';

export const PHONE_VIEWPORT = { width: 390, height: 844 } as const;
export const SAVE_STORAGE_KEY = 'ironline_save_v1';
export const VISUAL_ARTIFACT_DIR = path.join(process.cwd(), 'visual-artifacts');

export interface ConsoleProbe {
  errors: string[];
}

export function attachConsoleProbe(page: Page): ConsoleProbe {
  const probe: ConsoleProbe = { errors: [] };

  page.on('pageerror', (error) => {
    probe.errors.push(`pageerror: ${error.message}`);
  });

  page.on('console', (msg) => {
    if (msg.type() === 'error') {
      probe.errors.push(`console.error: ${msg.text()}`);
    }
  });

  return probe;
}

export async function waitForGameReady(page: Page): Promise<void> {
  await expect(page.getByLabel('Cash balance')).toBeVisible();
  await expect(page.getByLabel('Gems balance')).toBeVisible();
  await dismissDailyIfPresent(page);
}

async function dismissDailyIfPresent(page: Page): Promise<void> {
  const daily = page.getByText(/7-Day Login Streak/i);
  if (await daily.isVisible().catch(() => false)) {
    await page.locator('.modal-close').click();
    await expect(page.locator('#modal-backdrop')).not.toHaveClass(/open/);
  }
}

async function dismissCoachIfPresent(page: Page): Promise<void> {
  const skip = page.locator('#coach-skip');
  if (await skip.isVisible().catch(() => false)) {
    await skip.click();
  }
}

async function openBuildSheetIfNeeded(page: Page): Promise<void> {
  const upgrade = page.locator('[data-action="upgrade_track"]').first();
  if (await upgrade.isVisible().catch(() => false)) return;
  await dismissCoachIfPresent(page);
  const build = page.getByRole('navigation', { name: /Main navigation/i }).getByRole('button', { name: /Build/i });
  if (await build.isVisible().catch(() => false)) {
    await build.click();
  }
}

export async function firstAvailable(candidates: Locator[], timeoutMs = 10_000): Promise<Locator> {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    for (const candidate of candidates) {
      const target = candidate.first();
      if ((await target.count()) > 0 && (await target.isVisible().catch(() => false))) {
        return target;
      }
    }
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
  throw new Error('No resilient locator matched a visible control');
}

export async function firstUpgradeControl(page: Page): Promise<Locator> {
  await openBuildSheetIfNeeded(page);
  return firstAvailable([
    page.getByTestId('upgrade-track'),
    page.getByTestId('first-upgrade'),
    page.getByRole('button', { name: /UP \+|Upgrade/i }),
    page.locator('[data-action="upgrade_track"]'),
  ]);
}

export async function shopNavControl(page: Page): Promise<Locator> {
  await dismissCoachIfPresent(page);
  return firstAvailable([
    page.getByTestId('nav-shop'),
    page.getByRole('navigation', { name: /Main navigation/i }).getByRole('button', { name: /Shop/i }),
    page.getByRole('button', { name: /Shop/i }),
  ]);
}

export async function freeGemsAdControl(page: Page): Promise<Locator> {
  return firstAvailable([
    page.getByTestId('watch-ad-free-gems'),
    page.locator('[data-action="watch_ad"][data-id="free_gems_ad"]'),
    page.getByRole('button', { name: /WATCH( AD)?/i }),
  ]);
}

function parseHudAmount(text: string): number {
  const match = text.replace(/,/g, '').match(/([0-9]*\.?[0-9]+)\s*([KMBT])?/i);
  if (!match) {
    throw new Error(`Could not parse HUD amount from "${text}"`);
  }
  const base = Number(match[1]);
  const suffix = (match[2] ?? '').toUpperCase();
  const mult = suffix === 'K' ? 1_000 : suffix === 'M' ? 1_000_000 : suffix === 'B' ? 1_000_000_000 : suffix === 'T' ? 1_000_000_000_000 : 1;
  const value = base * mult;
  if (!Number.isFinite(value)) {
    throw new Error(`Could not parse HUD amount from "${text}"`);
  }
  return value;
}

export async function readHudNumber(page: Page, label: 'Cash balance' | 'Gems balance'): Promise<number> {
  return parseHudAmount(await page.getByLabel(label).innerText());
}

export async function readTrackLevelFromHud(page: Page): Promise<number | null> {
  const level = page.getByText(/Lv\s+\d+/i).first();
  if ((await level.count()) === 0) return null;
  const match = (await level.innerText()).match(/Lv\s+(\d+)/i);
  return match ? Number(match[1]) : null;
}

export async function readSavedTrackLevel(page: Page, trackId = 'oak_t0'): Promise<number | null> {
  return page.evaluate(
    ({ key, id }) => {
      const raw = localStorage.getItem(key);
      if (!raw) return null;
      try {
        const parsed = JSON.parse(raw) as { tracks?: Record<string, { level?: number }> };
        const level = parsed.tracks?.[id]?.level;
        return typeof level === 'number' ? level : null;
      } catch {
        return null;
      }
    },
    { key: SAVE_STORAGE_KEY, id: trackId },
  );
}

export async function waitForSavedTrackLevel(
  page: Page,
  expectedLevel: number,
  timeoutMs = 15_000,
): Promise<void> {
  await expect
    .poll(async () => readSavedTrackLevel(page), { timeout: timeoutMs })
    .toBe(expectedLevel);
}

export async function applyTimeSkip(page: Page, offsetMs: number): Promise<void> {
  await page.addInitScript((shiftMs) => {
    const realNow = Date.now.bind(Date);
    Date.now = () => realNow() + shiftMs;
  }, offsetMs);
}

export async function captureVisualSnapshot(page: Page, name: string): Promise<string> {
  fs.mkdirSync(VISUAL_ARTIFACT_DIR, { recursive: true });
  const filePath = path.join(VISUAL_ARTIFACT_DIR, `${name}.png`);
  await page.screenshot({ path: filePath, fullPage: false });
  return filePath;
}

export async function assertScreenshotLooksDrawn(page: Page): Promise<void> {
  const stats = await page.evaluate(() => {
    const canvas = document.querySelector('canvas');
    if (!(canvas instanceof HTMLCanvasElement) || canvas.width < 8 || canvas.height < 8) {
      return { kind: 'no-canvas' as const, unique: 0 };
    }
    const ctx = canvas.getContext('2d');
    if (!ctx) return { kind: 'no-context' as const, unique: 0 };
    const sample = ctx.getImageData(0, 0, Math.min(canvas.width, 64), Math.min(canvas.height, 64)).data;
    const colors = new Set<string>();
    for (let i = 0; i < sample.length; i += 16) {
      colors.add(`${sample[i]},${sample[i + 1]},${sample[i + 2]},${sample[i + 3]}`);
    }
    return { kind: 'canvas' as const, unique: colors.size };
  });

  if (stats.kind === 'canvas') {
    expect(stats.unique, 'game canvas should not be a blank frame').toBeGreaterThan(3);
  }
}
