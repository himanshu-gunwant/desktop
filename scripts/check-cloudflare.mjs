import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';

const root = path.resolve(import.meta.dirname, '..');
const distDir = path.join(root, 'dist');

if (!fs.existsSync(distDir)) {
  console.error('dist/ directory missing. Run `pnpm build` first.');
  process.exit(1);
}

const MAX_FILE_BYTES = 25 * 1024 * 1024; // Cloudflare Pages 25 MiB limit per asset
const MAX_TOTAL_FILES = 20000; // Cloudflare Pages Free plan file count limit
const MAX_CORE_JS_GZIP_KB = 150;

const files = [];
function walk(dir) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) walk(full);
    else files.push(full);
  }
}
walk(distDir);

let totalBytes = 0;
let oversizedFiles = [];
for (const file of files) {
  const stat = fs.statSync(file);
  totalBytes += stat.size;
  if (stat.size >= MAX_FILE_BYTES) {
    oversizedFiles.push({ file: path.relative(distDir, file), size: stat.size });
  }
}

const indexHtml = fs.readFileSync(path.join(distDir, 'index.html'), 'utf8');
const entryJsMatch = indexHtml.match(/src="(\/assets\/index-[^"]+\.js)"/);
const entryCssMatch = indexHtml.match(/href="(\/assets\/index-[^"]+\.css)"/);
if (!entryJsMatch || !entryCssMatch) {
  console.error('Could not locate entry JS/CSS bundles in dist/index.html');
  process.exit(1);
}

const entryJsBuf = fs.readFileSync(path.join(distDir, entryJsMatch[1].slice(1)));
const entryCssBuf = fs.readFileSync(path.join(distDir, entryCssMatch[1].slice(1)));
const entryJsGzipKb = zlib.gzipSync(entryJsBuf).length / 1024;
const entryCssGzipKb = zlib.gzipSync(entryCssBuf).length / 1024;

const headersPath = path.join(distDir, '_headers');
const robotsPath = path.join(distDir, 'robots.txt');
const hasHeaders = fs.existsSync(headersPath);
const hasRobots = fs.existsSync(robotsPath);
const has404 = fs.existsSync(path.join(distDir, '404.html'));

console.log('Cloudflare Pages Static Bundle Audit:');
console.log(`  Total files: ${files.length} / ${MAX_TOTAL_FILES}`);
console.log(`  Total dist size: ${(totalBytes / (1024 * 1024)).toFixed(2)} MiB`);
console.log(`  Entry JS (${entryJsMatch[1]}): ${entryJsGzipKb.toFixed(2)} KB gzip (budget <= ${MAX_CORE_JS_GZIP_KB} KB)`);
console.log(`  Entry CSS (${entryCssMatch[1]}): ${entryCssGzipKb.toFixed(2)} KB gzip`);
console.log(`  _headers present: ${hasHeaders}, robots.txt present: ${hasRobots}, SPA fallback (no 404.html): ${!has404}`);

const errors = [];
if (files.length >= MAX_TOTAL_FILES) errors.push(`Too many files: ${files.length}`);
if (oversizedFiles.length > 0) errors.push(`Oversized files (>=25 MiB): ${JSON.stringify(oversizedFiles)}`);
if (entryJsGzipKb > MAX_CORE_JS_GZIP_KB) errors.push(`Entry JS gzip (${entryJsGzipKb.toFixed(2)} KB) exceeds ${MAX_CORE_JS_GZIP_KB} KB`);
if (!hasHeaders) errors.push('Missing dist/_headers');
if (!hasRobots) errors.push('Missing dist/robots.txt');
if (has404) errors.push('dist/404.html exists — remove it so Cloudflare Pages uses SPA index.html fallback cleanly');

if (errors.length > 0) {
  console.error('Audit FAILED:\n - ' + errors.join('\n - '));
  process.exit(1);
}
console.log('Cloudflare Pages audit PASSED.');
