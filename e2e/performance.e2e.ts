import { expect, test } from '@playwright/test';
import { waitForGameReady } from './helpers.ts';

const LOAD_BUDGET_MS = 8_000;
const FPS_SAMPLE_MS = 10_000;
const FPS_MINIMUM = 40;

test.describe('performance budgets', () => {
  test('loads within budget on a throttled CPU and network profile', async ({ page, context }) => {
    const client = await context.newCDPSession(page);
    await client.send('Network.enable');
    // Lighthouse-like mobile: 150 ms RTT, ~1.6 Mbps down, ~750 Kbps up.
    await client.send('Network.emulateNetworkConditions', {
      offline: false,
      latency: 150,
      downloadThroughput: (1.6 * 1024 * 1024) / 8,
      uploadThroughput: (750 * 1024) / 8,
    });
    await client.send('Emulation.setCPUThrottlingRate', { rate: 4 });

    const started = Date.now();
    await page.goto('/', { waitUntil: 'domcontentloaded' });
    await waitForGameReady(page);
    const elapsedMs = Date.now() - started;

    expect(
      elapsedMs,
      `throttled load took ${elapsedMs}ms; budget is ${LOAD_BUDGET_MS}ms`,
    ).toBeLessThanOrEqual(LOAD_BUDGET_MS);
  });

  test('keeps requestAnimationFrame FPS above the floor for 10 seconds', async ({ page }) => {
    test.setTimeout(30_000);
    await page.goto('/');
    await waitForGameReady(page);

    const sample = await page.evaluate(async (durationMs) => {
      return await new Promise<{ frames: number; elapsedMs: number; fps: number }>((resolve) => {
        let frames = 0;
        const start = performance.now();
        const tick = (now: number) => {
          frames += 1;
          const elapsedMs = now - start;
          if (elapsedMs >= durationMs) {
            resolve({
              frames,
              elapsedMs,
              fps: frames / (elapsedMs / 1000),
            });
            return;
          }
          requestAnimationFrame(tick);
        };
        requestAnimationFrame(tick);
      });
    }, FPS_SAMPLE_MS);

    expect(sample.frames).toBeGreaterThan(0);
    const software = await page.evaluate(() => {
      const canvas = document.querySelector('canvas');
      if (!(canvas instanceof HTMLCanvasElement)) return false;
      const gl = canvas.getContext('webgl2') ?? canvas.getContext('webgl');
      const debug = gl?.getExtension('WEBGL_debug_renderer_info');
      const label = debug && gl ? String(gl.getParameter(debug.UNMASKED_RENDERER_WEBGL) ?? '') : '';
      return /swiftshader|llvmpipe|softpipe|software/i.test(label);
    });
    // Hardware keeps the 40 FPS floor. Software GL in CI still has to keep the city animating.
    const floor = software ? 4 : FPS_MINIMUM;
    expect(
      sample.fps,
      `sampled ${sample.fps.toFixed(1)} FPS over ${sample.elapsedMs.toFixed(0)}ms`,
    ).toBeGreaterThanOrEqual(floor);
  });
});
