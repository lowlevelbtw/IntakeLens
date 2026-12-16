// @ts-check
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { inspectLocalFile, buildOutputFileName, computeDrawRect } from '../src/browser/index.js';
import { RESOURCE_LIMITS } from '../src/index.js';

const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const fixturesDir = path.join(rootDir, 'tests', 'fixtures');

test('A-018: inspectLocalFile rejects pixel-bomb PNG from IHDR header BEFORE browser decode', async () => {
  const bombBytes = fs.readFileSync(path.join(fixturesDir, 'pixel-bomb-header.png'));
  const blob = new Blob([bombBytes], { type: 'image/png' });
  const inspected = await inspectLocalFile(blob, RESOURCE_LIMITS);
  assert.equal(inspected.detectedFormat, 'png');
  assert.equal(inspected.capExceeded?.kind, 'decoded_pixels');
  assert.equal(inspected.capExceeded?.actual, 100_000_000);
  assert.equal(inspected.width, undefined);
});

test('A-018: inspectLocalFile rejects oversize byte file BEFORE reading bytes', async () => {
  let sliceCalled = false;
  const fakeLargeFile = /** @type {any} */ ({
    name: 'oversize.jpg',
    size: RESOURCE_LIMITS.MAX_FILE_BYTES + 10,
    type: 'image/jpeg',
    slice() {
      sliceCalled = true;
      throw new Error('Should not read oversize file');
    },
  });
  const inspected = await inspectLocalFile(fakeLargeFile, RESOURCE_LIMITS);
  assert.equal(sliceCalled, false);
  assert.equal(inspected.capExceeded?.kind, 'file_bytes');
});

test('A-021: buildOutputFileName produces distinct sanitized filename and computeDrawRect handles fit modes', () => {
  const out = buildOutputFileName('my photo (1).png', 200, 230, 'jpeg');
  assert.equal(out, 'my_photo__1_-intakelens-200x230.jpg');
  assert.notEqual(out, 'my photo (1).png');

  const contain = computeDrawRect(400, 200, 200, 200, 'contain');
  assert.equal(contain.dw, 200);
  assert.equal(contain.dh, 100);
  assert.equal(contain.dy, 50);

  const cover = computeDrawRect(400, 200, 200, 200, 'cover');
  assert.equal(cover.sw, 200);
  assert.equal(cover.sx, 100);
  assert.equal(cover.dw, 200);
  assert.equal(cover.dh, 200);
});

test('G-15 / A-031-A-033: static source audit confirms no network upload and no innerHTML/eval', () => {
  const srcFiles = [
    'src/index.js',
    'src/core/limits.js',
    'src/core/profile.js',
    'src/core/signature.js',
    'src/core/validate.js',
    'src/browser/index.js',
    'src/browser/inspect.js',
    'src/browser/transform.js',
    'src/app/app.js',
    'src/app/bundled-profiles.js',
  ];

  for (const rel of srcFiles) {
    const content = fs.readFileSync(path.join(rootDir, rel), 'utf8');
    assert.equal(/\binnerHTML\b/.test(content), false, `${rel} must not use innerHTML`);
    assert.equal(/\beval\s*\(/.test(content), false, `${rel} must not use eval()`);
    assert.equal(/\bnew\s+Function\b/.test(content), false, `${rel} must not use new Function`);
    assert.equal(/\bfetch\s*\(/.test(content), false, `${rel} must not call fetch()`);
    assert.equal(/\bXMLHttpRequest\b/.test(content), false, `${rel} must not use XMLHttpRequest`);
    assert.equal(/\bsendBeacon\b/.test(content), false, `${rel} must not use sendBeacon`);
  }
});
