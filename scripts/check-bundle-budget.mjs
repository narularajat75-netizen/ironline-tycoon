#!/usr/bin/env node
/**
 * Production bundle budget for the GitHub Pages web build.
 * Limits sit above the current Three.js city gzip sizes so ordinary
 * compression noise does not fail CI, while a sudden runtime-size jump does.
 */
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';

const DIST = path.resolve('dist');
const BUDGETS = {
  jsGzipBytes: 320 * 1024,
  cssGzipBytes: 16 * 1024,
  largestJsGzipBytes: 300 * 1024,
};

function gzipSize(filePath) {
  return zlib.gzipSync(fs.readFileSync(filePath), { level: 9 }).length;
}

function formatKb(bytes) {
  return `${(bytes / 1024).toFixed(2)} kB`;
}

if (!fs.existsSync(DIST)) {
  console.error('dist/ is missing. Run npm run build before the bundle budget check.');
  process.exit(1);
}

const assetsDir = path.join(DIST, 'assets');
const files = fs.existsSync(assetsDir)
  ? fs.readdirSync(assetsDir).map((name) => path.join(assetsDir, name))
  : [];

const jsFiles = files.filter((file) => file.endsWith('.js'));
const cssFiles = files.filter((file) => file.endsWith('.css'));

if (jsFiles.length === 0 || cssFiles.length === 0) {
  console.error('Expected hashed JS and CSS assets in dist/assets.');
  process.exit(1);
}

const jsGzip = jsFiles.map((file) => ({ file, gzip: gzipSize(file) }));
const cssGzip = cssFiles.map((file) => ({ file, gzip: gzipSize(file) }));
const jsTotal = jsGzip.reduce((sum, item) => sum + item.gzip, 0);
const cssTotal = cssGzip.reduce((sum, item) => sum + item.gzip, 0);
const largestJs = jsGzip.reduce((max, item) => (item.gzip > max.gzip ? item : max), jsGzip[0]);

console.log('Bundle budget (gzip):');
for (const item of [...jsGzip, ...cssGzip]) {
  console.log(`  ${path.relative(DIST, item.file)}  ${formatKb(item.gzip)}`);
}
console.log(`  JS total     ${formatKb(jsTotal)} / ${formatKb(BUDGETS.jsGzipBytes)}`);
console.log(`  CSS total    ${formatKb(cssTotal)} / ${formatKb(BUDGETS.cssGzipBytes)}`);
console.log(`  Largest JS   ${formatKb(largestJs.gzip)} / ${formatKb(BUDGETS.largestJsGzipBytes)}`);

const failures = [];
if (jsTotal > BUDGETS.jsGzipBytes) {
  failures.push(`JS gzip ${formatKb(jsTotal)} exceeds ${formatKb(BUDGETS.jsGzipBytes)}`);
}
if (cssTotal > BUDGETS.cssGzipBytes) {
  failures.push(`CSS gzip ${formatKb(cssTotal)} exceeds ${formatKb(BUDGETS.cssGzipBytes)}`);
}
if (largestJs.gzip > BUDGETS.largestJsGzipBytes) {
  failures.push(
    `Largest JS chunk ${path.basename(largestJs.file)} gzip ${formatKb(largestJs.gzip)} exceeds ${formatKb(BUDGETS.largestJsGzipBytes)}`,
  );
}

if (failures.length > 0) {
  for (const failure of failures) console.error(`BUDGET FAIL: ${failure}`);
  process.exit(1);
}

console.log('Bundle budget PASS');
