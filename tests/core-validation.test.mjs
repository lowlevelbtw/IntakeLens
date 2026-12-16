// @ts-check
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  RESOURCE_LIMITS,
  detectSignature,
  evaluateRequirement,
  formatFromExtension,
  formatFromMime,
  parseProfileJson,
} from '../src/index.js';

const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const fixturesDir = path.join(rootDir, 'tests', 'fixtures');
const fictionalProfile = /** @type {import('../src/core/types.js').RequirementProfile} */ (
  parseProfileJson(
    fs.readFileSync(path.join(rootDir, 'examples', 'fictional-photo-profile.json'), 'utf8')
  ).profile
);

test('A-040: core runs in pure Node without DOM globals', () => {
  assert.equal(typeof globalThis.document, 'undefined');
  assert.equal(typeof evaluateRequirement, 'function');
  assert.equal(typeof detectSignature, 'function');
});

test('A-010 & A-014: detectSignature identifies real JPEG, PNG, and PDF bytes + header dimensions', () => {
  const jpgBytes = new Uint8Array(fs.readFileSync(path.join(fixturesDir, 'valid-200x230.jpg')));
  const jpgSig = detectSignature(jpgBytes);
  assert.equal(jpgSig.detectedFormat, 'jpeg');
  assert.deepEqual(jpgSig.headerDimensions, { width: 200, height: 230 });

  const pngBytes = new Uint8Array(fs.readFileSync(path.join(fixturesDir, 'valid-400x460.png')));
  const pngSig = detectSignature(pngBytes);
  assert.equal(pngSig.detectedFormat, 'png');
  assert.deepEqual(pngSig.headerDimensions, { width: 400, height: 460 });

  const pdfBytes = new Uint8Array(fs.readFileSync(path.join(fixturesDir, 'valid-minimal.pdf')));
  const pdfSig = detectSignature(pdfBytes);
  assert.equal(pdfSig.detectedFormat, 'pdf');
});

test('A-011 & A-017: empty, unknown, and corrupt files never return pass on unsupported/undecodable rules', () => {
  const emptyBytes = new Uint8Array(fs.readFileSync(path.join(fixturesDir, 'empty.bin')));
  assert.equal(detectSignature(emptyBytes).detectedFormat, 'unknown');

  const corruptReport = evaluateRequirement(fictionalProfile, 'photo-main', {
    name: 'corrupt.jpg',
    size: 40,
    declaredMime: 'image/jpeg',
    detectedFormat: 'jpeg',
    extensionFormat: 'jpeg',
    mimeFormat: 'jpeg',
    decodeError: 'Browser image decoder failed',
  });
  const widthRule = corruptReport.results.find((r) => r.ruleId === 'image-width');
  const heightRule = corruptReport.results.find((r) => r.ruleId === 'image-height');
  assert.equal(widthRule?.status, 'not_checked');
  assert.equal(heightRule?.status, 'not_checked');
});

test('A-012: extension and MIME spoofing is surfaced as warning while signature governs format rule', () => {
  const spoofedBytes = new Uint8Array(
    fs.readFileSync(path.join(fixturesDir, 'spoofed-png-as-jpg.jpg'))
  );
  const sig = detectSignature(spoofedBytes);
  assert.equal(sig.detectedFormat, 'png');

  const report = evaluateRequirement(fictionalProfile, 'photo-main', {
    name: 'spoofed-png-as-jpg.jpg',
    size: 25000,
    declaredMime: 'image/jpeg',
    detectedFormat: sig.detectedFormat,
    extensionFormat: formatFromExtension('spoofed-png-as-jpg.jpg'),
    mimeFormat: formatFromMime('image/jpeg'),
    width: 200,
    height: 230,
  });

  const mismatchRule = report.results.find((r) => r.ruleId === 'metadata-consistency');
  assert.equal(mismatchRule?.status, 'warning');
  assert.match(mismatchRule?.actual?.toString() || '', /jpeg/);
});

test('A-013: minBytes and maxBytes are strictly inclusive exact byte boundaries', () => {
  /** @param {number} size */
  const checkSize = (size) =>
    evaluateRequirement(fictionalProfile, 'photo-main', {
      name: 'photo.jpg',
      size,
      declaredMime: 'image/jpeg',
      detectedFormat: 'jpeg',
      extensionFormat: 'jpeg',
      mimeFormat: 'jpeg',
      width: 200,
      height: 230,
    }).results.find((r) => r.ruleId === 'size-bytes')?.status;

  assert.equal(checkSize(20479), 'fail'); // min - 1
  assert.equal(checkSize(20480), 'pass'); // exact min
  assert.equal(checkSize(20481), 'pass'); // min + 1
  assert.equal(checkSize(51199), 'pass'); // max - 1
  assert.equal(checkSize(51200), 'pass'); // exact max
  assert.equal(checkSize(51201), 'fail'); // max + 1
});

test('A-016: PDF checks remain limited to signature and byte size; dimensions return not_checked', () => {
  const report = evaluateRequirement(fictionalProfile, 'photo-main', {
    name: 'doc.pdf',
    size: 30000,
    declaredMime: 'application/pdf',
    detectedFormat: 'pdf',
    extensionFormat: 'pdf',
    mimeFormat: 'pdf',
  });

  assert.equal(report.results.find((r) => r.ruleId === 'format-signature')?.status, 'fail');
  assert.equal(report.results.find((r) => r.ruleId === 'image-width')?.status, 'not_checked');
  assert.equal(report.results.find((r) => r.ruleId === 'image-height')?.status, 'not_checked');
});

test('A-018: resource cap exceeded fails limit check and marks downstream checks not_checked', () => {
  const report = evaluateRequirement(fictionalProfile, 'photo-main', {
    name: 'huge.jpg',
    size: RESOURCE_LIMITS.MAX_FILE_BYTES + 1,
    declaredMime: 'image/jpeg',
    detectedFormat: 'unknown',
    extensionFormat: 'jpeg',
    mimeFormat: 'jpeg',
    capExceeded: {
      kind: 'file_bytes',
      actual: RESOURCE_LIMITS.MAX_FILE_BYTES + 1,
      limit: RESOURCE_LIMITS.MAX_FILE_BYTES,
      message: 'File exceeds 25 MiB cap.',
    },
  });

  assert.equal(report.results.find((r) => r.ruleId === 'resource-limit')?.status, 'fail');
  assert.equal(report.results.find((r) => r.ruleId === 'format-signature')?.status, 'not_checked');
  assert.equal(report.results.find((r) => r.ruleId === 'image-width')?.status, 'not_checked');
});
