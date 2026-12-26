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
const oscillatorChunk = findChunk('OscillatorSimulation-');
const calculusChunk = findChunk('CalculusSimulation-');
const exportModalChunk = findChunk('WorksheetExportModal-');
const worksheetCoreChunk = findChunk('worksheetCore-');
const worksheetProjectileChunk = findChunk('worksheetProjectile-');
const worksheetOscillatorChunk = findChunk('worksheetOscillator-');
const worksheetCalculusChunk = findChunk('worksheetCalculus-');

for (const [label, chunk] of [
  ['index-*', indexChunk],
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
      imp.startsWith('OscillatorSimulation-') ||
      imp.startsWith('CalculusSimulation-') ||
      imp.startsWith('WorksheetExportModal-') ||
      imp.startsWith('worksheet')
    ) {
      errors.push(`Entry chunk ${indexChunk.name} statically imports lazy chunk ${imp}`);
    }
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
    initialRaw += chunks.get(name).rawBytes;
    initialGzip += chunks.get(name).gzipBytes;
  }
  console.log(
    `  Initial cold-load JS (${initialSet.size} chunks): ${(initialRaw / 1000).toFixed(2)} kB raw | ${(initialGzip / 1000).toFixed(2)} kB gzip`,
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
