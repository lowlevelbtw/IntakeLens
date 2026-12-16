// @ts-check
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import * as coreApi from '../src/index.js';
import * as browserApi from '../src/browser/index.js';

const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

/**
 * Extract exported runtime value names declared in a .d.ts file.
 *
 * @param {string} dtsPath
 * @returns {string[]}
 */
function extractDeclaredExports(dtsPath) {
  const text = fs.readFileSync(dtsPath, 'utf8');
  const names = [];
  const re = /export\s+declare\s+(?:const|function|class|let|var)\s+([A-Za-z0-9_$]+)/g;
  let m;
  while ((m = re.exec(text)) !== null) {
    names.push(m[1]);
  }
  return names.sort();
}

test('Phase 2E: src/index.js runtime exports match src/index.d.ts declarations 1-to-1', () => {
  const runtimeExports = Object.keys(coreApi).sort();
  const declaredExports = extractDeclaredExports(path.join(rootDir, 'src', 'index.d.ts'));
  assert.deepEqual(runtimeExports, declaredExports);
});

test('Phase 2E: src/browser/index.js runtime exports match src/browser/index.d.ts declarations 1-to-1', () => {
  const runtimeExports = Object.keys(browserApi).sort();
  const declaredExports = extractDeclaredExports(path.join(rootDir, 'src', 'browser', 'index.d.ts'));
  assert.deepEqual(runtimeExports, declaredExports);
});
