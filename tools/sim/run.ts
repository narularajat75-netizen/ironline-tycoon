/**
 * Run with:
 *   node --experimental-strip-types tools/sim/run.ts
 *   node --experimental-strip-types tools/sim/run.ts --overlay tools/sim/recommended.json
 */

import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { renderCpsChart, renderMilestoneChart } from './charts.ts';
import { loadCatalog, type EconomyOverlay } from './overlay.ts';
import { PROFILES, type ProfileId } from './profiles.ts';
import { formatDuration, simulate, startingSnapshot, type SimResult } from './simulate.ts';

const here = dirname(fileURLToPath(import.meta.url));
const outDir = resolve(here, 'output');

function parseArgs(argv: string[]) {
  const overlayFlag = argv.indexOf('--overlay');
  const overlayPath = overlayFlag >= 0 ? argv[overlayFlag + 1] : null;
  const nameFlag = argv.indexOf('--name');
  const name = nameFlag >= 0 ? argv[nameFlag + 1] : overlayPath ? 'recommended' : 'live';
  return {
    overlayPath,
    name,
    noPrestige: argv.includes('--no-prestige'),
    noDaily: argv.includes('--no-daily'),
    noTaps: argv.includes('--no-taps'),
  };
}

function loadOverlay(path: string | null): EconomyOverlay | null {
  if (!path) return null;
  const raw = JSON.parse(readFileSync(resolve(path), 'utf8')) as EconomyOverlay & {
    values?: EconomyOverlay;
  };
  return raw.values ?? raw;
}

function cell(sec: number | null): string {
  return sec === null ? 'not reached' : formatDuration(sec);
}

function printResult(result: SimResult): void {
  console.log(`\n=== ${result.profileId} / ${result.overlayName} ===`);
  console.log(`first upgrade     ${cell(result.reached.first_upgrade)}`);
  console.log(`Clara             ${cell(result.reached.clara)}`);
  console.log(`Millbrook         ${cell(result.reached.oak_t1)}`);
  console.log(`Sawmill           ${cell(result.reached.oak_sawmill)}`);
  console.log(`Redrock           ${cell(result.reached.redrock)}`);
  console.log(`Alpine            ${cell(result.reached.alpine)}`);
  console.log(`Neo-Tokyo         ${cell(result.reached.neotokyo)}`);
  console.log(`first IPO         ${cell(result.reached.first_ipo)}`);
  console.log(`dead zones        ${result.deadZones.length}`);
  console.log(`10m median gap    ${result.firstTenMinMedianGapSec?.toFixed(1) ?? 'n/a'}s`);
  console.log(`10m choice share  ${(result.firstTenMinChoiceShare * 100).toFixed(0)}%`);
  console.log(`ads watched       ${result.adsWatched}`);
  console.log(`IPO count         ${result.ipoCount}`);
  for (const note of result.notes) console.log(`- ${note}`);
  for (const zone of result.deadZones.slice(0, 8)) {
    console.log(
      `  dead ${formatDuration(zone.durationSec)} at ${formatDuration(zone.startWallSec)} waiting on ${zone.cheapestLabel} (${zone.cheapestCost.toFixed(0)})`,
    );
  }
}

function main(): void {
  const { overlayPath, name, noPrestige, noDaily, noTaps } = parseArgs(process.argv.slice(2));
  const overlay = loadOverlay(overlayPath);
  const catalog = loadCatalog(overlay);
  const snap = startingSnapshot(catalog);
  mkdirSync(outDir, { recursive: true });

  console.log('Starting snapshot', snap);

  const ids: ProfileId[] = ['active', 'casual', 'adwatcher'];
  const results = ids.map((id) => {
    const profile = {
      ...PROFILES[id],
      prestige: noPrestige ? false : PROFILES[id].prestige,
      claimDaily: noDaily ? false : PROFILES[id].claimDaily,
      tapsPerSec: noTaps ? 0 : PROFILES[id].tapsPerSec,
    };
    return simulate(catalog, profile, name);
  });
  for (const result of results) printResult(result);

  const payload = {
    overlayName: name,
    generatedAt: new Date().toISOString(),
    starting: snap,
    results,
  };
  writeFileSync(resolve(outDir, `${name}-results.json`), JSON.stringify(payload, null, 2));
  writeFileSync(resolve(outDir, `${name}-cps.svg`), renderCpsChart(results, `Cash/sec — ${name}`));
  writeFileSync(
    resolve(outDir, `${name}-milestones.svg`),
    renderMilestoneChart(
      [
        { label: 'First upgrade', active: results[0].reached.first_upgrade, casual: results[1].reached.first_upgrade, adwatcher: results[2].reached.first_upgrade },
        { label: 'Redrock', active: results[0].reached.redrock, casual: results[1].reached.redrock, adwatcher: results[2].reached.redrock },
        { label: 'Alpine', active: results[0].reached.alpine, casual: results[1].reached.alpine, adwatcher: results[2].reached.alpine },
        { label: 'Neo-Tokyo', active: results[0].reached.neotokyo, casual: results[1].reached.neotokyo, adwatcher: results[2].reached.neotokyo },
      ],
      `Milestone wall-clock — ${name}`,
    ),
  );
  console.log(`\nWrote ${outDir}/${name}-results.json`);
}

main();
