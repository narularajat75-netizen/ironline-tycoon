import type { SimResult } from './simulate.ts';

function esc(text: string): string {
  return text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

export function renderCpsChart(results: SimResult[], title: string): string {
  const width = 860;
  const height = 360;
  const pad = { l: 64, r: 20, t: 36, b: 44 };
  const colors: Record<string, string> = {
    active: '#0f766e',
    casual: '#b45309',
    adwatcher: '#7c3aed',
  };

  const maxWall = Math.max(
    1,
    ...results.flatMap((r) => r.samples.map((s) => s.wallSec)),
    ...results.map((r) => r.reached.neotokyo ?? r.endWallSec),
  );
  const maxCps = Math.max(1, ...results.flatMap((r) => r.samples.map((s) => s.cps)));
  const logMax = Math.log10(maxCps + 1);

  const x = (wall: number) => pad.l + ((width - pad.l - pad.r) * wall) / maxWall;
  const y = (cps: number) => {
    const t = Math.log10(Math.max(cps, 0.1) + 1) / logMax;
    return height - pad.b - t * (height - pad.t - pad.b);
  };

  const paths = results
    .map((result) => {
      if (result.samples.length === 0) return '';
      const d = result.samples
        .map((s, i) => `${i === 0 ? 'M' : 'L'} ${x(s.wallSec).toFixed(1)} ${y(s.cps).toFixed(1)}`)
        .join(' ');
      return `<path d="${d}" fill="none" stroke="${colors[result.profileId] ?? '#334155'}" stroke-width="2.2" />`;
    })
    .join('\n');

  const legend = results
    .map((result, i) => {
      const lx = pad.l + i * 160;
      return `<rect x="${lx}" y="12" width="12" height="12" fill="${colors[result.profileId] ?? '#334155'}" /><text x="${lx + 18}" y="22" font-size="12" fill="#0f172a">${esc(result.profileId)}</text>`;
    })
    .join('');

  const xLabel = maxWall > 86400 ? 'Wall-clock days' : 'Wall-clock hours';
  const xDiv = maxWall > 86400 ? 86400 : 3600;

  return `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">
  <rect width="100%" height="100%" fill="#f8fafc"/>
  <text x="${pad.l}" y="22" font-size="14" font-family="ui-sans-serif, system-ui" fill="#0f172a">${esc(title)}</text>
  ${legend}
  <line x1="${pad.l}" y1="${height - pad.b}" x2="${width - pad.r}" y2="${height - pad.b}" stroke="#94a3b8"/>
  <line x1="${pad.l}" y1="${pad.t}" x2="${pad.l}" y2="${height - pad.b}" stroke="#94a3b8"/>
  ${paths}
  <text x="${width / 2}" y="${height - 12}" text-anchor="middle" font-size="12" fill="#334155">${xLabel} (max ${(maxWall / xDiv).toFixed(1)})</text>
  <text x="16" y="${height / 2}" transform="rotate(-90 16 ${height / 2})" text-anchor="middle" font-size="12" fill="#334155">Cash / sec (log)</text>
</svg>
`;
}

export function renderMilestoneChart(
  rows: { label: string; active: number | null; casual: number | null; adwatcher: number | null }[],
  title: string,
): string {
  const width = 860;
  const height = 80 + rows.length * 36;
  const padL = 180;
  const max = Math.max(
    1,
    ...rows.flatMap((r) => [r.active ?? 0, r.casual ?? 0, r.adwatcher ?? 0]),
  );
  const barW = (v: number | null) => (v === null ? 0 : ((width - padL - 80) * v) / max);
  const colors = ['#0f766e', '#b45309', '#7c3aed'];

  const body = rows
    .map((row, i) => {
      const y = 48 + i * 36;
      const vals = [row.active, row.casual, row.adwatcher];
      const bars = vals
        .map((v, j) => {
          const yy = y + j * 8;
          return `<rect x="${padL}" y="${yy}" width="${barW(v).toFixed(1)}" height="7" fill="${colors[j]}" />`;
        })
        .join('');
      return `<text x="12" y="${y + 14}" font-size="12" fill="#0f172a">${esc(row.label)}</text>${bars}`;
    })
    .join('\n');

  return `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">
  <rect width="100%" height="100%" fill="#f8fafc"/>
  <text x="12" y="22" font-size="14" font-family="ui-sans-serif, system-ui" fill="#0f172a">${esc(title)}</text>
  <text x="12" y="38" font-size="11" fill="#0f766e">Active</text>
  <text x="70" y="38" font-size="11" fill="#b45309">Casual</text>
  <text x="128" y="38" font-size="11" fill="#7c3aed">Ad-watcher</text>
  ${body}
</svg>
`;
}
