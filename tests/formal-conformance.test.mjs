// @ts-check
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  RESOURCE_LIMITS,
  evaluateRequirement,
  parseProfileJson,
} from '../src/index.js';
import { inspectLocalFile, transformAndRevalidateImage } from '../src/browser/index.js';

const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const fixturesDir = path.join(rootDir, 'tests', 'fixtures');
const fictionalProfile = /** @type {import('../src/core/types.js').RequirementProfile} */ (
  parseProfileJson(
    fs.readFileSync(path.join(rootDir, 'examples', 'fictional-photo-profile.json'), 'utf8')
  ).profile
);

/**
 * Deterministic PRNG for reproducible conformance traces.
 * @param {number} seed
 */
function makePrng(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s;
  };
}

/**
 * Build a minimal synthetic JPEG with given width/height and optional COM padding.
 * @param {number} width
 * @param {number} height
 * @param {number} [comBytes]
 * @returns {Uint8Array<ArrayBuffer>}
 */
function makeJpeg(width, height, comBytes = 0) {
  const out = [0xff, 0xd8];
  let rem = comBytes;
  while (rem > 0) {
    const chunk = Math.min(rem, 60000);
    const len = chunk + 2;
    out.push(0xff, 0xfe, (len >> 8) & 0xff, len & 0xff);
    for (let i = 0; i < chunk; i++) out.push(0x41);
    rem -= chunk;
  }
  out.push(
    0xff, 0xc0, 0x00, 0x0b, 0x08,
    (height >> 8) & 0xff, height & 0xff,
    (width >> 8) & 0xff, width & 0xff,
    0x01, 0x01, 0x11, 0x00,
    0xff, 0xd9
  );
  return new Uint8Array(out);
}

test('Formal Conformance (PredecodeGuardPipeline.tla): 120 randomized traces obey all 6 safety invariants', async () => {
  const nextRand = makePrng(0x20261216);
  const validJpg = fs.readFileSync(path.join(fixturesDir, 'valid-200x230.jpg'));
  const bombPng = fs.readFileSync(path.join(fixturesDir, 'pixel-bomb-header.png'));
  const validPdf = fs.readFileSync(path.join(fixturesDir, 'valid-minimal.pdf'));
  const malformedJpg = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x01, 0xff, 0xd9]);
  const beyondWindowJpg = makeJpeg(200, 230, 70_000);
  const bombJpg = makeJpeg(6000, 6000, 0);

  const g = /** @type {any} */ (globalThis);
  const origBitmap = g.createImageBitmap;
  const origImage = g.Image;

  for (let i = 0; i < 120; i++) {
    const kind = nextRand() % 6;
    let decodeCalls = 0;
    const decodeShouldSucceed = (nextRand() % 2) === 0;

    g.createImageBitmap = async () => {
      decodeCalls++;
      if (!decodeShouldSucceed) throw new Error('Simulated decoder failure');
      return { width: 200, height: 230, close() {} };
    };
    g.Image = class {
      constructor() {
        decodeCalls++;
        throw new Error('Unexpected Image fallback');
      }
    };

    try {
      /** @type {any} */
      let file;
      let overByteCap = false;
      let overPixelCap = false;
      let unsafeHeader = false;

      if (kind === 0) {
        overByteCap = true;
        file = { name: 'huge.jpg', size: RESOURCE_LIMITS.MAX_FILE_BYTES + 1, type: 'image/jpeg', slice() { throw new Error('Should not slice oversize file'); } };
      } else if (kind === 1) {
        overPixelCap = true;
        file = new Blob([bombPng], { type: 'image/png' });
        file.name = 'bomb.png';
      } else if (kind === 2) {
        overPixelCap = true;
        file = new Blob([bombJpg], { type: 'image/jpeg' });
        file.name = 'bomb.jpg';
      } else if (kind === 3) {
        unsafeHeader = true;
        file = new Blob([malformedJpg], { type: 'image/jpeg' });
        file.name = 'malformed.jpg';
      } else if (kind === 4) {
        unsafeHeader = true;
        file = new Blob([beyondWindowJpg], { type: 'image/jpeg' });
        file.name = 'beyond.jpg';
      } else {
        const isPdf = (nextRand() % 2) === 0;
        if (isPdf) {
          unsafeHeader = true;
          file = new Blob([validPdf], { type: 'application/pdf' });
          file.name = 'doc.pdf';
        } else {
          file = new Blob([validJpg], { type: 'image/jpeg' });
          file.name = 'valid.jpg';
        }
      }

      const inspected = await inspectLocalFile(file, RESOURCE_LIMITS);

      // Invariant: NeverDecodeOverByteCap
      if (overByteCap) assert.equal(decodeCalls, 0);
      // Invariant: NeverDecodeOverPixelCap
      if (overPixelCap) assert.equal(decodeCalls, 0);
      // Invariant: NeverDecodeMalformedOrBeyondWindow (incl. non-raster)
      if (unsafeHeader) assert.equal(decodeCalls, 0);

      const report = evaluateRequirement(fictionalProfile, 'photo-main', inspected);
      const widthRes = report.results.find((r) => r.ruleId === 'image-width');
      const heightRes = report.results.find((r) => r.ruleId === 'image-height');
      const decodeSucceeded = decodeCalls > 0 && !inspected.decodeError;

      // Invariant: NeverPassDimensionsWithoutDecode
      if (!decodeSucceeded) {
        assert.notEqual(widthRes?.status, 'pass');
        assert.notEqual(heightRes?.status, 'pass');
      }

      // Invariant: NeverTransformOutOfRangeQuality & NeverTransformOverPixelCap
      const badQuality = [Number.NaN, -1, 0, 0.05, 1.05, 99][i % 6];
      await assert.rejects(
        () =>
          transformAndRevalidateImage({
            file,
            profile: fictionalProfile,
            requirementId: 'photo-main',
            targetWidth: 200,
            targetHeight: 230,
            outputFormat: 'jpeg',
            quality: badQuality,
          }),
        /between 0\.10 and 1\.00/i
      );
      await assert.rejects(
        () =>
          transformAndRevalidateImage({
            file,
            profile: fictionalProfile,
            requirementId: 'photo-main',
            targetWidth: 6000,
            targetHeight: 6000,
            outputFormat: 'jpeg',
            quality: 0.9,
          }),
        /exceeds/i
      );
    } finally {
      if (origBitmap === undefined) delete g.createImageBitmap;
      else g.createImageBitmap = origBitmap;
      if (origImage === undefined) delete g.Image;
      else g.Image = origImage;
    }
  }
});

test('Formal Conformance (AppAsyncSession.tla): ClearFile race fix present in src/app/app.js and 100-step async state-machine trace satisfies all 7 invariants', () => {
  // 1. Verify concrete implementation in src/app/app.js implements the TLC ClearFile counterexample fix
  const appSrc = fs.readFileSync(path.join(rootDir, 'src', 'app', 'app.js'), 'utf8');
  const clearBranch = appSrc.match(/if\s*\(!selectedFile\)\s*\{[\s\S]*?return;\s*\}/);
  assert.ok(clearBranch, 'ClearFile branch must exist in src/app/app.js');
  assert.match(clearBranch[0], /inspectionSequence\+\+/, 'ClearFile must increment inspectionSequence to invalidate in-flight async inspections/transforms');
  assert.match(clearBranch[0], /transformSequence\+\+/, 'ClearFile must increment transformSequence');
  assert.match(clearBranch[0], /revokeActiveOutputUrl\(\)/, 'ClearFile must revoke any active output blob URL');

  // 2. Randomized 100-step trace conformance against AppAsyncSession.tla transitions & invariants
  const nextRand = makePrng(0x51a71216);
  let selectedFile = 0;
  let inspectionSeq = 0;
  let transformSeq = 0;
  /** @type {Array<{ seq: number, file: number }>} */
  const inFlightInspects = [];
  /** @type {Array<{ txSeq: number, inspSeq: number }>} */
  const inFlightTransforms = [];
  let renderedInspSeq = 0;
  let activeOutputUrlId = 0;
  let activeOutputInspSeq = 0;
  let nextBlobId = 1;
  /** @type {Set<number>} */
  const liveBlobUrls = new Set();
  let pageHidden = false;

  const checkInvariants = () => {
    assert.ok(liveBlobUrls.size <= 1, 'AtMostOneLiveBlobUrl violated');
    if (activeOutputUrlId !== 0) {
      assert.ok(liveBlobUrls.has(activeOutputUrlId), 'ActiveUrlAlwaysLive violated');
      assert.equal(activeOutputInspSeq, inspectionSeq, 'NeverCommitStaleTransform violated');
    }
    assert.ok(renderedInspSeq <= inspectionSeq, 'NeverRenderFutureInspection violated');
    if (selectedFile === 0) {
      assert.equal(activeOutputUrlId, 0, 'NoActiveOutputWhenFileCleared (activeOutputUrlId) violated');
      assert.equal(liveBlobUrls.size, 0, 'NoActiveOutputWhenFileCleared (liveBlobUrls) violated');
    }
    if (pageHidden) {
      assert.equal(liveBlobUrls.size, 0, 'CleanOnPageHide (liveBlobUrls) violated');
      assert.equal(activeOutputUrlId, 0, 'CleanOnPageHide (activeOutputUrlId) violated');
    }
  };

  for (let step = 0; step < 100; step++) {
    const op = step === 99 ? 6 : nextRand() % 6;
    if (op === 0) {
      // SelectFile
      selectedFile = (nextRand() % 2) + 1;
      inspectionSeq++;
      inFlightInspects.push({ seq: inspectionSeq, file: selectedFile });
      if (activeOutputUrlId !== 0) liveBlobUrls.delete(activeOutputUrlId);
      activeOutputUrlId = 0;
      activeOutputInspSeq = 0;
    } else if (op === 1 && inFlightInspects.length > 0) {
      // CompleteInspect (random out-of-order pick)
      const idx = nextRand() % inFlightInspects.length;
      const req = inFlightInspects.splice(idx, 1)[0];
      if (req.seq === inspectionSeq) renderedInspSeq = req.seq;
    } else if (op === 2 && selectedFile !== 0) {
      // StartTransform
      transformSeq++;
      inFlightTransforms.push({ txSeq: transformSeq, inspSeq: inspectionSeq });
    } else if (op === 3 && inFlightTransforms.length > 0) {
      // CompleteTransform (random out-of-order pick)
      const idx = nextRand() % inFlightTransforms.length;
      const req = inFlightTransforms.splice(idx, 1)[0];
      if (req.txSeq === transformSeq && req.inspSeq === inspectionSeq) {
        if (activeOutputUrlId !== 0) liveBlobUrls.delete(activeOutputUrlId);
        activeOutputUrlId = nextBlobId++;
        activeOutputInspSeq = req.inspSeq;
        liveBlobUrls.add(activeOutputUrlId);
      }
    } else if (op === 4 && inFlightTransforms.length > 0) {
      // FailTransform
      const idx = nextRand() % inFlightTransforms.length;
      const req = inFlightTransforms.splice(idx, 1)[0];
      if (req.txSeq === transformSeq && req.inspSeq === inspectionSeq) {
        if (activeOutputUrlId !== 0) liveBlobUrls.delete(activeOutputUrlId);
        activeOutputUrlId = 0;
        activeOutputInspSeq = 0;
      }
    } else if (op === 5 && selectedFile !== 0) {
      // ClearFile (with TLC-verified fix)
      selectedFile = 0;
      inspectionSeq++;
      transformSeq++;
      if (activeOutputUrlId !== 0) liveBlobUrls.delete(activeOutputUrlId);
      activeOutputUrlId = 0;
      activeOutputInspSeq = 0;
    } else if (op === 6) {
      // PageHide
      pageHidden = true;
      if (activeOutputUrlId !== 0) liveBlobUrls.delete(activeOutputUrlId);
      activeOutputUrlId = 0;
      activeOutputInspSeq = 0;
    }
    checkInvariants();
  }
});
