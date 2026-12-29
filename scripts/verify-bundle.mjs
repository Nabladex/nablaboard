#!/usr/bin/env node
/**
 * Build-manifest regression check for NablaBoard.
 *
 * Verifies that:
 * 1. The entry chunk (`index-*.js`) does not bundle unused simulation renderers
 *    (OscillatorCanvas, CalculusCanvas, EnergyBarPanel), unreachable placeholders,
 *    other simulation engines, or WorksheetExportModal / worksheet builders.
 * 2. Lazy simulation chunks (`OscillatorSimulation-*.js`, `CalculusSimulation-*.js`)
 *    remain isolated from each other and do not statically import WorksheetExportModal
 *    or any worksheet builder.
 * 3. `WorksheetExportModal-*.js` and per-simulation worksheet builders
 *    (`worksheetProjectile-*.js`, `worksheetOscillator-*.js`, `worksheetCalculus-*.js`)
 *    are emitted as separate lazy chunks with no cross-engine static imports.
 * 4. `katex-*.js` and `katex-*.css` are lazy-loaded on demand: `dist/index.html` must
 *    not include a `katex-*.css` stylesheet or `katex-*.js` modulepreload, and the
 *    entry chunk graph must not statically import `katex-*.js`.
 * 5. The `react-*.js` vendor chunk remains isolated: it must be emitted, may only
 *    statically import `rolldown-runtime-*.js` (or have no static imports), and no
 *    manual `lucide-*.js` chunk may be emitted in `dist/assets/`.
 * 6. KaTeX emits only WOFF2 fonts (0 `KaTeX_*.woff`, 0 `KaTeX_*.ttf`, 19 `KaTeX_*.woff2`)
 *    and `katex-*.css` declares 20 `@font-face` rules with `font-display:swap`, zero
 *    `font-display:block` rules, zero `.woff`/`.ttf` references, and an inlined
 *    `KaTeX_Size3` WOFF2 data URI.
 * 7. The build-time static MathML map is bundled into `index-*.js` with all 11
 *    landing formulas pre-rendered as `<math>` with `<annotation encoding="application/x-tex">`
 *    and minimal overhead (< 5 kB raw), while `katex` runtime/CSS remain lazy.
 */

import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';

const distDir = path.resolve(process.cwd(), 'dist');
const assetsDir = path.join(distDir, 'assets');

if (!fs.existsSync(assetsDir)) {
  console.error('ERROR: dist/assets not found. Run `npm run build` first.');
  process.exit(1);
}

const jsFiles = fs
  .readdirSync(assetsDir)
  .filter((name) => name.endsWith('.js'))
  .sort();

/** @type {Map<string, { rawBytes: number, gzipBytes: number, content: string, staticImports: string[] }>} */
const chunks = new Map();

for (const file of jsFiles) {
  const buf = fs.readFileSync(path.join(assetsDir, file));
  const content = buf.toString('utf8');
  const staticImports = [...content.matchAll(/from\s*["'](\.\/[^"']+)["']/g)].map((m) =>
    m[1].replace(/^\.\//, ''),
  );
  chunks.set(file, {
    rawBytes: buf.length,
    gzipBytes: zlib.gzipSync(buf).length,
    content,
    staticImports,
  });
}

function findChunk(prefix) {
  const match = jsFiles.find((name) => name.startsWith(prefix));
  return match ? { name: match, ...chunks.get(match) } : null;
}

const errors = [];

const indexChunk = findChunk('index-');
const reactChunk = findChunk('react-');
const lucideChunk = findChunk('lucide-');
const katexChunk = findChunk('katex-');
const oscillatorChunk = findChunk('OscillatorSimulation-');
const calculusChunk = findChunk('CalculusSimulation-');
const exportModalChunk = findChunk('WorksheetExportModal-');
const worksheetCoreChunk = findChunk('worksheetCore-');
const worksheetProjectileChunk = findChunk('worksheetProjectile-');
const worksheetOscillatorChunk = findChunk('worksheetOscillator-');
const worksheetCalculusChunk = findChunk('worksheetCalculus-');

const cssFiles = fs
  .readdirSync(assetsDir)
  .filter((name) => name.endsWith('.css'))
  .sort();

/** @type {Map<string, { rawBytes: number, gzipBytes: number, content: string }>} */
const cssAssets = new Map();
for (const file of cssFiles) {
  const buf = fs.readFileSync(path.join(assetsDir, file));
  cssAssets.set(file, {
    rawBytes: buf.length,
    gzipBytes: zlib.gzipSync(buf).length,
    content: buf.toString('utf8'),
  });
}

const allAssetFiles = fs.readdirSync(assetsDir).sort();
const katexWoffFiles = allAssetFiles.filter((name) => /^KaTeX_.*\.woff$/.test(name));
const katexTtfFiles = allAssetFiles.filter((name) => /^KaTeX_.*\.ttf$/.test(name));
const katexWoff2Files = allAssetFiles.filter((name) => /^KaTeX_.*\.woff2$/.test(name));

const katexCssFile = cssFiles.find((name) => name.startsWith('katex-')) ?? null;

for (const [label, chunk] of [
  ['index-*', indexChunk],
  ['react-*', reactChunk],
  ['katex-*', katexChunk],
  ['OscillatorSimulation-*', oscillatorChunk],
  ['CalculusSimulation-*', calculusChunk],
  ['WorksheetExportModal-*', exportModalChunk],
  ['worksheetCore-*', worksheetCoreChunk],
  ['worksheetProjectile-*', worksheetProjectileChunk],
  ['worksheetOscillator-*', worksheetOscillatorChunk],
  ['worksheetCalculus-*', worksheetCalculusChunk],
]) {
  if (!chunk) {
    errors.push(`Missing expected chunk matching ${label}.js in dist/assets/`);
  }
}

if (!katexCssFile) {
  errors.push('Missing expected lazy stylesheet matching katex-*.css in dist/assets/');
}

if (katexWoffFiles.length !== 0) {
  errors.push(
    `Expected 0 KaTeX_*.woff files in dist/assets/, found ${katexWoffFiles.length} (${katexWoffFiles.slice(0, 3).join(', ')})`,
  );
}

if (katexTtfFiles.length !== 0) {
  errors.push(
    `Expected 0 KaTeX_*.ttf files in dist/assets/, found ${katexTtfFiles.length} (${katexTtfFiles.slice(0, 3).join(', ')})`,
  );
}

if (katexWoff2Files.length !== 19) {
  errors.push(
    `Expected 19 KaTeX_*.woff2 files in dist/assets/, found ${katexWoff2Files.length}`,
  );
}

if (katexCssFile) {
  const katexCss = cssAssets.get(katexCssFile).content;
  const fontFaceBlocks = katexCss.match(/@font-face\s*\{[^}]*\}/g) ?? [];

  if (fontFaceBlocks.length !== 20) {
    errors.push(
      `Expected 20 @font-face rules in ${katexCssFile}, found ${fontFaceBlocks.length}`,
    );
  }

  const swapCount = fontFaceBlocks.filter((block) =>
    /font-display\s*:\s*swap\b/.test(block),
  ).length;
  if (swapCount !== 20) {
    errors.push(
      `Expected 20 @font-face rules with font-display:swap in ${katexCssFile}, found ${swapCount}`,
    );
  }

  const blockCount = (katexCss.match(/font-display\s*:\s*block\b/g) ?? []).length;
  if (blockCount !== 0) {
    errors.push(
      `Expected 0 font-display:block rules in ${katexCssFile}, found ${blockCount}`,
    );
  }

  if (/\.woff(?!2)\b/i.test(katexCss) || /\.ttf\b/i.test(katexCss)) {
    errors.push(
      `${katexCssFile} must not reference legacy .woff or .ttf font files`,
    );
  }

  const size3Block = fontFaceBlocks.find((block) =>
    /font-family\s*:\s*["']?KaTeX_Size3["']?/.test(block),
  );
  if (!size3Block || !size3Block.includes('data:font/woff2;base64,')) {
    errors.push(
      `${katexCssFile} must inline KaTeX_Size3 as a WOFF2 base64 data URI`,
    );
  }
}

if (lucideChunk) {
  errors.push(
    `Unexpected manual lucide chunk ${lucideChunk.name} emitted in dist/assets/ (icons must colocate with their owning chunks)`,
  );
}

if (reactChunk) {
  for (const imp of reactChunk.staticImports) {
    if (!imp.startsWith('rolldown-runtime-')) {
      errors.push(
        `React vendor chunk ${reactChunk.name} must not statically import ${imp} (only rolldown-runtime-* is allowed)`,
      );
    }
  }
}

const indexHtmlPath = path.join(distDir, 'index.html');
let indexHtml = '';
if (!fs.existsSync(indexHtmlPath)) {
  errors.push('Missing dist/index.html');
} else {
  indexHtml = fs.readFileSync(indexHtmlPath, 'utf8');
  if (/<link\b[^>]*rel=["']stylesheet["'][^>]*href=["'][^"']*katex-[^"']*\.css["']/i.test(indexHtml) ||
      /<link\b[^>]*href=["'][^"']*katex-[^"']*\.css["'][^>]*rel=["']stylesheet["']/i.test(indexHtml)) {
    errors.push('dist/index.html must not include a render-blocking katex-*.css stylesheet link');
  }
  if (/<link\b[^>]*rel=["']modulepreload["'][^>]*href=["'][^"']*katex-[^"']*\.js["']/i.test(indexHtml) ||
      /<link\b[^>]*href=["'][^"']*katex-[^"']*\.js["'][^>]*rel=["']modulepreload["']/i.test(indexHtml)) {
    errors.push('dist/index.html must not include a katex-*.js modulepreload link');
  }
}

if (indexChunk) {
  const forbiddenInEntry = [
    { label: 'OscillatorCanvas', marker: 'Animazione massa-molla' },
    { label: 'CalculusCanvas', marker: 'Punto di tangenza x' },
    { label: 'EnergyBarPanel', marker: 'Bilancio Energetico' },
    { label: 'CanvasStagePlaceholder', marker: 'CanvasStagePlaceholder' },
    { label: 'ControlsPanelPlaceholder', marker: 'ControlsPanelPlaceholder' },
    { label: 'WorksheetExportModal', marker: 'Esporta Scheda di Esercizi' },
    { label: 'worksheetCore', marker: 'nablaboard-moto-parabolico.tex' },
    { label: 'worksheetOscillator', marker: 'Scheda Esercizi — Oscillatore Armonico Smorzato' },
    { label: 'worksheetCalculus', marker: 'Scheda Esercizi — Derivate e Integrali' },
    { label: 'oscillator engine presets', marker: 'Smorzamento sovracritico' },
    { label: 'calculus engine presets', marker: 'Sinusoide: area netta su' },
  ];

  for (const { label, marker } of forbiddenInEntry) {
    if (indexChunk.content.includes(marker)) {
      errors.push(`Entry chunk ${indexChunk.name} unexpectedly contains ${label} ("${marker}")`);
    }
  }

  for (const imp of indexChunk.staticImports) {
    if (
      imp.startsWith('katex-') ||
      imp.startsWith('OscillatorSimulation-') ||
      imp.startsWith('CalculusSimulation-') ||
      imp.startsWith('WorksheetExportModal-') ||
      imp.startsWith('worksheet')
    ) {
      errors.push(`Entry chunk ${indexChunk.name} statically imports lazy chunk ${imp}`);
    }
  }

  const mathmlMatches =
    indexChunk.content.match(
      /<math xmlns=\\?"http:\/\/www\.w3\.org\/1998\/Math\/MathML\\?"[\s\S]*?<\/math>/g,
    ) ?? [];
  const expectedStaticMathCount = 11;
  if (mathmlMatches.length !== expectedStaticMathCount) {
    errors.push(
      `Expected ${expectedStaticMathCount} pre-rendered static <math> formulas in ${indexChunk.name}, found ${mathmlMatches.length}`,
    );
  }

  const annotationCount = mathmlMatches.filter((markup) =>
    markup.includes('application/x-tex'),
  ).length;
  if (annotationCount !== expectedStaticMathCount) {
    errors.push(
      `Expected ${expectedStaticMathCount} pre-rendered <math> formulas with application/x-tex annotation in ${indexChunk.name}, found ${annotationCount}`,
    );
  }

  const staticMathmlBytes = mathmlMatches.reduce(
    (sum, markup) => sum + Buffer.byteLength(markup, 'utf8'),
    0,
  );
  const maxStaticMathmlBytes = 5000;
  if (staticMathmlBytes >= maxStaticMathmlBytes) {
    errors.push(
      `Pre-rendered static MathML payload in ${indexChunk.name} is ${(staticMathmlBytes / 1000).toFixed(2)} kB raw (must be < ${(maxStaticMathmlBytes / 1000).toFixed(2)} kB raw)`,
    );
  }

  if (indexChunk.content.includes('KaTeX parse error:')) {
    errors.push(`Entry chunk ${indexChunk.name} unexpectedly bundles KaTeX runtime parser`);
  }
}

if (oscillatorChunk) {
  for (const imp of oscillatorChunk.staticImports) {
    if (
      imp.startsWith('CalculusSimulation-') ||
      imp.startsWith('WorksheetExportModal-') ||
      imp.startsWith('worksheet')
    ) {
      errors.push(
        `Oscillator chunk ${oscillatorChunk.name} must not statically import ${imp}`,
      );
    }
  }
  if (oscillatorChunk.content.includes('Esporta Scheda di Esercizi')) {
    errors.push(`Oscillator chunk ${oscillatorChunk.name} bundles WorksheetExportModal`);
  }
  if (oscillatorChunk.content.includes('Sinusoide: area netta su')) {
    errors.push(`Oscillator chunk ${oscillatorChunk.name} bundles calculus engine`);
  }
}

if (calculusChunk) {
  for (const imp of calculusChunk.staticImports) {
    if (
      imp.startsWith('OscillatorSimulation-') ||
      imp.startsWith('WorksheetExportModal-') ||
      imp.startsWith('worksheet')
    ) {
      errors.push(`Calculus chunk ${calculusChunk.name} must not statically import ${imp}`);
    }
  }
  if (calculusChunk.content.includes('Esporta Scheda di Esercizi')) {
    errors.push(`Calculus chunk ${calculusChunk.name} bundles WorksheetExportModal`);
  }
  if (calculusChunk.content.includes('Smorzamento sovracritico')) {
    errors.push(`Calculus chunk ${calculusChunk.name} bundles oscillator engine`);
  }
}

if (exportModalChunk) {
  for (const imp of exportModalChunk.staticImports) {
    if (
      imp.startsWith('OscillatorSimulation-') ||
      imp.startsWith('CalculusSimulation-') ||
      imp.startsWith('worksheetProjectile-') ||
      imp.startsWith('worksheetOscillator-') ||
      imp.startsWith('worksheetCalculus-')
    ) {
      errors.push(
        `WorksheetExportModal chunk ${exportModalChunk.name} must not statically import ${imp}`,
      );
    }
  }
}

if (worksheetProjectileChunk) {
  for (const imp of worksheetProjectileChunk.staticImports) {
    if (imp.startsWith('OscillatorSimulation-') || imp.startsWith('CalculusSimulation-')) {
      errors.push(
        `worksheetProjectile chunk ${worksheetProjectileChunk.name} must not import ${imp}`,
      );
    }
  }
}

if (worksheetOscillatorChunk) {
  for (const imp of worksheetOscillatorChunk.staticImports) {
    if (imp.startsWith('CalculusSimulation-')) {
      errors.push(
        `worksheetOscillator chunk ${worksheetOscillatorChunk.name} must not import ${imp}`,
      );
    }
  }
}

if (worksheetCalculusChunk) {
  for (const imp of worksheetCalculusChunk.staticImports) {
    if (imp.startsWith('OscillatorSimulation-')) {
      errors.push(
        `worksheetCalculus chunk ${worksheetCalculusChunk.name} must not import ${imp}`,
      );
    }
  }
}

console.log('=== Bundle Verification Summary ===');
for (const [name, info] of chunks.entries()) {
  console.log(
    `  ${name.padEnd(38)} ${(info.rawBytes / 1000).toFixed(2).padStart(7)} kB raw | ${(info.gzipBytes / 1000).toFixed(2).padStart(6)} kB gzip`,
  );
}

if (indexChunk) {
  const initialSet = new Set([indexChunk.name]);
  const queue = [indexChunk.name];
  while (queue.length > 0) {
    const current = queue.shift();
    const info = chunks.get(current);
    if (!info) continue;
    for (const dep of info.staticImports) {
      if (!initialSet.has(dep) && chunks.has(dep)) {
        initialSet.add(dep);
        queue.push(dep);
      }
    }
  }
  let initialRaw = 0;
  let initialGzip = 0;
  for (const name of initialSet) {
    if (name.startsWith('katex-')) {
      errors.push(`Initial cold-load JS graph unexpectedly includes lazy chunk ${name}`);
    }
    initialRaw += chunks.get(name).rawBytes;
    initialGzip += chunks.get(name).gzipBytes;
  }
  console.log(
    `  Initial cold-load JS (${initialSet.size} chunks): ${(initialRaw / 1000).toFixed(2)} kB raw | ${(initialGzip / 1000).toFixed(2)} kB gzip`,
  );
  const staticMathMatches =
    indexChunk.content.match(
      /<math xmlns=\\?"http:\/\/www\.w3\.org\/1998\/Math\/MathML\\?"[\s\S]*?<\/math>/g,
    ) ?? [];
  const staticMathBytes = staticMathMatches.reduce(
    (sum, markup) => sum + Buffer.byteLength(markup, 'utf8'),
    0,
  );
  console.log(
    `  Static landing MathML (${staticMathMatches.length} formulas): ${(staticMathBytes / 1000).toFixed(2)} kB raw`,
  );
}

if (indexHtml) {
  const linkedCssFiles = [
    ...indexHtml.matchAll(/<link\b[^>]*rel=["']stylesheet["'][^>]*href=["'][^"']*\/([^/"']+\.css)["']|<link\b[^>]*href=["'][^"']*\/([^/"']+\.css)["'][^>]*rel=["']stylesheet["']/gi),
  ]
    .map((m) => m[1] || m[2])
    .filter((name) => cssAssets.has(name));

  let blockingCssRaw = 0;
  let blockingCssGzip = 0;
  for (const name of linkedCssFiles) {
    blockingCssRaw += cssAssets.get(name).rawBytes;
    blockingCssGzip += cssAssets.get(name).gzipBytes;
  }
  console.log(
    `  Render-blocking CSS (${linkedCssFiles.length} files): ${(blockingCssRaw / 1000).toFixed(2)} kB raw | ${(blockingCssGzip / 1000).toFixed(2)} kB gzip`,
  );
}

if (katexCssFile) {
  const katexCssInfo = cssAssets.get(katexCssFile);
  console.log(
    `  KaTeX CSS (${katexCssFile}): ${(katexCssInfo.rawBytes / 1000).toFixed(2)} kB raw | ${(katexCssInfo.gzipBytes / 1000).toFixed(2)} kB gzip | fonts: ${katexWoff2Files.length} woff2, ${katexWoffFiles.length} woff, ${katexTtfFiles.length} ttf`,
  );
}

if (errors.length > 0) {
  console.error('\nBundle verification FAILED:');
  for (const err of errors) {
    console.error(`  - ${err}`);
  }
  process.exit(1);
}

console.log('\nBundle verification PASSED.');
