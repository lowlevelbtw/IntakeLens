// @ts-check
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  RESOURCE_LIMITS,
  detectSignature,
  evaluateRequirement,
  parseProfileJson,
} from '../src/index.js';
import { computeDrawRect, inspectLocalFile, transformAndRevalidateImage } from '../src/browser/index.js';
import { startStaticServer } from '../scripts/serve.mjs';

const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const fixturesDir = path.join(rootDir, 'tests', 'fixtures');
const fictionalProfile = /** @type {import('../src/core/types.js').RequirementProfile} */ (
  parseProfileJson(
    fs.readFileSync(path.join(rootDir, 'examples', 'fictional-photo-profile.json'), 'utf8')
  ).profile
);

/**
 * Helper to build a synthetic JPEG byte stream with custom segments.
 *
 * @param {number} width
 * @param {number} height
 * @param {{ prefixBytes?: number[], extraComPayloadLen?: number }} [opts]
 * @returns {Uint8Array<ArrayBuffer>}
 */
function buildSyntheticJpeg(width, height, opts = {}) {
  const parts = [0xff, 0xd8]; // SOI
  if (opts.prefixBytes) {
    parts.push(...opts.prefixBytes);
  }
  if (opts.extraComPayloadLen && opts.extraComPayloadLen > 0) {
    // Split across 60,000-byte COM (0xFF 0xFE) segments so each segment length <= 65535
    let remaining = opts.extraComPayloadLen;
    while (remaining > 0) {
      const chunk = Math.min(remaining, 60000);
      const segLen = chunk + 2;
      parts.push(0xff, 0xfe, (segLen >> 8) & 0xff, segLen & 0xff);
      for (let i = 0; i < chunk; i++) parts.push(0x41);
      remaining -= chunk;
    }
  }
  // SOF0 marker: FF C0, length 11 (0x00 0x0B), precision 8, height (2B), width (2B), 1 component
  parts.push(
    0xff,
    0xc0,
    0x00,
    0x0b,
    0x08,
    (height >> 8) & 0xff,
    height & 0xff,
    (width >> 8) & 0xff,
    width & 0xff,
    0x01,
    0x01,
    0x11,
    0x00
  );
  // EOI
  parts.push(0xff, 0xd9);
  return new Uint8Array(parts);
}

/**
 * Install temporary decoder spies on globalThis.createImageBitmap and globalThis.Image.
 *
 * @param {() => Promise<void>} fn
 * @returns {Promise<{ bitmapCalls: number, imageCalls: number }>}
 */
async function withDecoderSpies(fn) {
  const g = /** @type {any} */ (globalThis);
  const origBitmap = g.createImageBitmap;
  const origImage = g.Image;
  let bitmapCalls = 0;
  let imageCalls = 0;

  g.createImageBitmap = async () => {
    bitmapCalls++;
    throw new Error('Spy: createImageBitmap should not have been called');
  };
  g.Image = class {
    constructor() {
      imageCalls++;
      throw new Error('Spy: Image should not have been called');
    }
  };

  try {
    await fn();
  } finally {
    if (origBitmap === undefined) delete g.createImageBitmap;
    else g.createImageBitmap = origBitmap;
    if (origImage === undefined) delete g.Image;
    else g.Image = origImage;
  }
  return { bitmapCalls, imageCalls };
}

test('G-06: JPEG with long COM metadata placing SOF beyond 64 KiB scan window fails closed BEFORE decode', async () => {
  const jpegBytes = buildSyntheticJpeg(200, 230, { extraComPayloadLen: 70_000 });
  const sig = detectSignature(
    jpegBytes.subarray(0, RESOURCE_LIMITS.SIGNATURE_READ_BYTES),
    RESOURCE_LIMITS.SIGNATURE_READ_BYTES
  );
  assert.equal(sig.detectedFormat, 'jpeg');
  assert.equal(sig.headerStatus, 'sof_beyond_window');
  assert.equal(sig.headerDimensions, undefined);

  const blob = new Blob([jpegBytes], { type: 'image/jpeg' });
  /** @type {import('../src/core/types.js').InspectedFile | undefined} */
  let inspected;
  const spies = await withDecoderSpies(async () => {
    inspected = await inspectLocalFile(blob, RESOURCE_LIMITS);
  });

  assert.equal(spies.bitmapCalls, 0, 'createImageBitmap must NOT be called when SOF is beyond scan window');
  assert.equal(spies.imageCalls, 0, 'Image constructor must NOT be called when SOF is beyond scan window');
  assert.ok(inspected?.preflightError);
  assert.equal(inspected?.width, undefined);

  const report = evaluateRequirement(
    fictionalProfile,
    'photo-main',
    /** @type {import('../src/core/types.js').InspectedFile} */ (inspected)
  );
  assert.equal(report.results.find((r) => r.ruleId === 'image-width')?.status, 'not_checked');
  assert.equal(report.results.find((r) => r.ruleId === 'image-height')?.status, 'not_checked');
});

test('G-06: over-limit JPEG (6000x6000 = 36 MP) is rejected before browser decode', async () => {
  const bombJpeg = buildSyntheticJpeg(6000, 6000);
  const blob = new Blob([bombJpeg], { type: 'image/jpeg' });
  /** @type {import('../src/core/types.js').InspectedFile | undefined} */
  let inspected;
  const spies = await withDecoderSpies(async () => {
    inspected = await inspectLocalFile(blob, RESOURCE_LIMITS);
  });
  assert.equal(spies.bitmapCalls, 0);
  assert.equal(spies.imageCalls, 0);
  assert.equal(inspected?.capExceeded?.kind, 'decoded_pixels');
  assert.equal(inspected?.capExceeded?.actual, 36_000_000);
});

test('G-06: JPEG with repeated 0xFF fill bytes and legal standalone markers parses SOF cleanly', () => {
  const jpegWithFill = buildSyntheticJpeg(320, 240, {
    prefixBytes: [0xff, 0xff, 0xff, 0xd0, 0xff, 0x01],
  });
  const sig = detectSignature(jpegWithFill);
  assert.equal(sig.detectedFormat, 'jpeg');
  assert.equal(sig.headerStatus, 'ok');
  assert.deepEqual(sig.headerDimensions, { width: 320, height: 240 });
});

test('G-06: malformed JPEG segment length (< 2), SOS before SOF, and truncated JPEG fail closed before decode', async () => {
  const badLenJpeg = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x01, 0xff, 0xd9]);
  const sosBeforeSof = new Uint8Array([0xff, 0xd8, 0xff, 0xda, 0x00, 0x08, 0x01, 0x02]);
  const truncatedJpeg = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x20, 0x4a, 0x46]);

  for (const bytes of [badLenJpeg, sosBeforeSof, truncatedJpeg]) {
    const spies = await withDecoderSpies(async () => {
      const inspected = await inspectLocalFile(new Blob([bytes], { type: 'image/jpeg' }), RESOURCE_LIMITS);
      assert.equal(inspected.detectedFormat, 'jpeg');
      assert.ok(inspected.preflightError);
      assert.equal(inspected.width, undefined);
    });
    assert.equal(spies.bitmapCalls, 0);
    assert.equal(spies.imageCalls, 0);
  }
});

test('G-06: PNG with missing/truncated IHDR or invalid IHDR length fails closed before decode', async () => {
  const truncatedPng = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00]);
  const badLenPng = new Uint8Array(33);
  badLenPng.set([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00, 0x00, 0x0c, 0x49, 0x48, 0x44, 0x52]);

  for (const bytes of [truncatedPng, badLenPng]) {
    const spies = await withDecoderSpies(async () => {
      const inspected = await inspectLocalFile(new Blob([bytes], { type: 'image/png' }), RESOURCE_LIMITS);
      assert.equal(inspected.detectedFormat, 'png');
      assert.ok(inspected.preflightError);
      assert.equal(inspected.width, undefined);
    });
    assert.equal(spies.bitmapCalls, 0);
    assert.equal(spies.imageCalls, 0);
  }
});

test('G-06: valid header whose browser decoder throws sets decodeError and never passes dimensions', async () => {
  const validJpg = fs.readFileSync(path.join(fixturesDir, 'valid-200x230.jpg'));
  /** @type {import('../src/core/types.js').InspectedFile | undefined} */
  let inspected;
  const spies = await withDecoderSpies(async () => {
    inspected = await inspectLocalFile(new Blob([validJpg], { type: 'image/jpeg' }), RESOURCE_LIMITS);
  });
  assert.equal(spies.bitmapCalls, 1, 'Valid preflight should proceed to browser decoder');
  assert.ok(inspected?.decodeError);
  assert.equal(inspected?.width, undefined);

  const report = evaluateRequirement(
    fictionalProfile,
    'photo-main',
    /** @type {import('../src/core/types.js').InspectedFile} */ (inspected)
  );
  assert.equal(report.results.find((r) => r.ruleId === 'image-width')?.status, 'not_checked');
  assert.equal(report.results.find((r) => r.ruleId === 'image-height')?.status, 'not_checked');
});

test('G-07: transformAndRevalidateImage rejects NaN/Infinity quality, invalid fitMode, and pixel-cap overflow', async () => {
  const dummyFile = /** @type {any} */ (new Blob([new Uint8Array([1, 2, 3])], { type: 'image/jpeg' }));
  dummyFile.name = 'test.jpg';

  await assert.rejects(
    () =>
      transformAndRevalidateImage({
        file: dummyFile,
        profile: fictionalProfile,
        requirementId: 'photo-main',
        targetWidth: 200,
        targetHeight: 230,
        outputFormat: 'jpeg',
        quality: Number.NaN,
      }),
    /finite number/i
  );

  await assert.rejects(
    () =>
      transformAndRevalidateImage({
        file: dummyFile,
        profile: fictionalProfile,
        requirementId: 'photo-main',
        targetWidth: 200,
        targetHeight: 230,
        outputFormat: 'jpeg',
        quality: Number.POSITIVE_INFINITY,
      }),
    /finite number/i
  );

  await assert.rejects(
    () =>
      transformAndRevalidateImage({
        file: dummyFile,
        profile: fictionalProfile,
        requirementId: 'photo-main',
        targetWidth: 200,
        targetHeight: 230,
        outputFormat: 'jpeg',
        fitMode: /** @type {any} */ ('crop'),
      }),
    /Unsupported fit mode/i
  );

  await assert.rejects(
    () =>
      transformAndRevalidateImage({
        file: dummyFile,
        profile: fictionalProfile,
        requirementId: 'photo-main',
        targetWidth: 6000,
        targetHeight: 6000,
        outputFormat: 'jpeg',
      }),
    /exceeds/i
  );
});

test('G-15 / Server security: static server allows GET/HEAD, rejects POST/PUT (405), and blocks path traversal', async () => {
  const { server, url } = await startStaticServer({ rootDir, host: '127.0.0.1', port: 0 });
  /** @param {string} p @param {string} m */
  const reqStatus = (p, m) =>
    new Promise((resolve, reject) => {
      const req = http.request(`${url}${p}`, { method: m }, (res) => {
        res.resume();
        resolve(res.statusCode || 0);
      });
      req.on('error', reject);
      req.end();
    });

  try {
    assert.equal(await reqStatus('/', 'GET'), 200);
    assert.equal(await reqStatus('/', 'HEAD'), 200);
    assert.equal(await reqStatus('/', 'POST'), 405);
    assert.equal(await reqStatus('/', 'PUT'), 405);
    const trav = await reqStatus('/..%2Fpackage.json', 'GET');
    assert.ok(trav === 403 || trav === 404);
  } finally {
    server.close();
  }
});

test('Regression #4: preflight-blocked JPEG still surfaces image-integrity not_checked when requirement has no dimension rules', () => {
  const sizeOnlyProfile = {
    ...fictionalProfile,
    requirements: [
      {
        id: 'size-only',
        label: 'JPEG size only',
        allowedFormats: /** @type {('jpeg')[]} */ (['jpeg']),
        maxBytes: 100000,
      },
    ],
  };
  const report = evaluateRequirement(sizeOnlyProfile, 'size-only', {
    name: 'bad.jpg',
    size: 5000,
    declaredMime: 'image/jpeg',
    detectedFormat: 'jpeg',
    extensionFormat: 'jpeg',
    mimeFormat: 'jpeg',
    preflightError: 'JPEG Start-of-Frame (SOF) marker was not found within the bounded scan window.',
  });
  const integrityRule = report.results.find((r) => r.ruleId === 'image-integrity');
  assert.equal(integrityRule?.status, 'not_checked');
  assert.ok(report.summary.notChecked >= 1);
});

test('Regression #14 & #15: JPEG 0xFF00 stuffed byte before SOF fails closed; computeDrawRect rejects <=0 dimensions', () => {
  const stuffed = new Uint8Array([0xff, 0xd8, 0xff, 0x00, 0x00, 0x04, 0xff, 0xd9]);
  const sig = detectSignature(stuffed);
  assert.equal(sig.headerStatus, 'malformed_header');
  assert.throws(() => computeDrawRect(0, 100, 100, 100, 'contain'), /positive finite/i);
  assert.throws(() => computeDrawRect(100, Number.NaN, 100, 100, 'contain'), /positive finite/i);
});

test('Regression #1 & #6: static server handles malformed percent-encoding, null bytes, dotfiles, and security headers without crashing', async () => {
  const { server, url } = await startStaticServer({ rootDir, host: '127.0.0.1', port: 0 });
  /** @param {string} p @param {string} m */
  const reqInfo = (p, m) =>
    new Promise((resolve, reject) => {
      const req = http.request(`${url}${p}`, { method: m }, (res) => {
        res.resume();
        resolve({ status: res.statusCode || 0, headers: res.headers });
      });
      req.on('error', reject);
      req.end();
    });
  try {
    const badUri = await reqInfo('/%E0%A4%A', 'GET');
    assert.equal(badUri.status, 400);
    const longUri = await reqInfo('/' + 'a'.repeat(2100), 'GET');
    assert.equal(longUri.status, 414);
    const dblTrav = await reqInfo('/%252e%252e/package.json', 'GET');
    assert.ok(dblTrav.status === 403 || dblTrav.status === 404);
    const nullByte = await reqInfo('/%00', 'GET');
    assert.equal(nullByte.status, 400);
    const dotfile = await reqInfo('/.gitignore', 'GET');
    assert.equal(dotfile.status, 403);
    const postRes = await reqInfo('/', 'POST');
    assert.equal(postRes.status, 405);
    assert.equal(postRes.headers['allow'], 'GET, HEAD');
    const okRes = await reqInfo('/', 'GET');
    assert.equal(okRes.status, 200);
    assert.equal(okRes.headers['x-frame-options'], 'DENY');
    assert.match(String(okRes.headers['content-security-policy'] || ''), /frame-ancestors 'none'/);
  } finally {
    server.close();
  }
});

test('Hard-Mode 4.3: deterministic fuzzing of detectSignature across 150 synthetic malformed JPEG/PNG headers never throws or loops', () => {
  let seed = 0x51a7c0de;
  const nextByte = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return (seed >>> 24) & 0xff;
  };
  for (let i = 0; i < 150; i++) {
    const len = 4 + (i % 96);
    const buf = new Uint8Array(len);
    for (let j = 0; j < len; j++) buf[j] = nextByte();
    if (i % 3 === 0) {
      buf[0] = 0xff; buf[1] = 0xd8; buf[2] = 0xff;
    } else if (i % 3 === 1 && len >= 8) {
      buf.set([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a], 0);
    }
    const res = detectSignature(buf, 64);
    assert.ok(['jpeg', 'png', 'pdf', 'unknown'].includes(res.detectedFormat));
    if (res.headerStatus === 'ok') {
      assert.ok(res.headerDimensions && res.headerDimensions.width >= 1 && res.headerDimensions.height >= 1);
    }
  }
});

test('Loop Regression: transformAndRevalidateImage fails closed on out-of-range JPEG quality (<0.10 or >1.00)', async () => {
  const dummyFile = /** @type {any} */ (new Blob([new Uint8Array([1, 2, 3])], { type: 'image/jpeg' }));
  dummyFile.name = 'test.jpg';

  for (const badQuality of [-5, 0, 0.09, 1.01, 50]) {
    await assert.rejects(
      () =>
        transformAndRevalidateImage({
          file: dummyFile,
          profile: fictionalProfile,
          requirementId: 'photo-main',
          targetWidth: 200,
          targetHeight: 230,
          outputFormat: 'jpeg',
          quality: badQuality,
        }),
      /between 0\.10 and 1\.00/i
    );
  }
});
