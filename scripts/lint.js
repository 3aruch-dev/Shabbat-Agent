#!/usr/bin/env node
/**
 * Minimal lint: syntax-check every .js file with `node --check`.
 * Zero-dependency stand-in until ESLint is added.
 */
import { execFileSync } from 'node:child_process';
import { readdirSync, statSync } from 'node:fs';
import { join, resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const TARGET_DIRS = ['src', 'tests', 'scripts'];

function* walk(dir) {
  for (const entry of readdirSync(dir)) {
    const full = join(dir, entry);
    if (statSync(full).isDirectory()) yield* walk(full);
    else if (full.endsWith('.js')) yield full;
  }
}

let failed = 0;
let checked = 0;
for (const dir of TARGET_DIRS) {
  const abs = join(ROOT, dir);
  try {
    statSync(abs);
  } catch {
    continue;
  }
  for (const file of walk(abs)) {
    checked += 1;
    try {
      execFileSync(process.execPath, ['--check', file], { stdio: 'pipe' });
    } catch (err) {
      failed += 1;
      console.error(`✗ ${file}\n${err.stderr}`);
    }
  }
}

console.log(`Lint: ${checked} files checked, ${failed} failed`);
process.exit(failed ? 1 : 0);
