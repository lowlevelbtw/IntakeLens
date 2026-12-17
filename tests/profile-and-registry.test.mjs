// @ts-check
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { evaluateRequirement, parseProfileJson, validateProfile, sanitizeImportedProfile, PROFILE_STATUSES } from '../src/index.js';
import { validateRegistryDirectory } from '../scripts/validate-registry.mjs';

const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const fictionalJson = fs.readFileSync(
  path.join(rootDir, 'examples', 'fictional-photo-profile.json'),
  'utf8'
);

test('A-002: valid fictional example profile parses cleanly', () => {
  const res = parseProfileJson(fictionalJson);
  assert.equal(res.ok, true);
  assert.equal(res.profile?.id, 'example-fictional-photo');
  assert.equal(res.profile?.status, 'fictional');
});

test('A-002: malformed JSON, deeply nested JSON, and prototype-polluting keys fail closed', () => {
  assert.equal(parseProfileJson('{invalid').ok, false);
  const deep = '{"a":'.repeat(20) + '1' + '}'.repeat(20);
  const deepRes = parseProfileJson(deep);
  assert.equal(deepRes.ok, false);
  assert.equal(deepRes.errors[0].code, 'max_depth_exceeded');

  const protoRes = parseProfileJson('{"__proto__":{"polluted":true}}');
  assert.equal(protoRes.ok, false);
});

test('A-003: unknown schemaVersion, unknown keys, and unsupported formats fail closed', () => {
  const base = JSON.parse(fictionalJson);

  const badVer = validateProfile({ ...base, schemaVersion: '2.0' });
  assert.equal(badVer.ok, false);
  assert.ok(badVer.errors.some((e) => e.code === 'unsupported_schema_version'));

  const extraKey = validateProfile({ ...base, unexpectedRule: true });
  assert.equal(extraKey.ok, false);
  assert.ok(extraKey.errors.some((e) => e.code === 'unknown_property'));

  const badFmt = validateProfile({
    ...base,
    requirements: [{ ...base.requirements[0], allowedFormats: ['webp'] }],
  });
  assert.equal(badFmt.ok, false);
  assert.ok(badFmt.errors.some((e) => e.code === 'unsupported_format'));
});

test('A-004: all six lifecycle statuses are supported and fictional rejects sources', () => {
  assert.deepEqual(
    [...PROFILE_STATUSES],
    ['fictional', 'custom', 'community', 'verified', 'expired', 'withdrawn']
  );

  const base = JSON.parse(fictionalJson);
  const fictionalWithSource = validateProfile({
    ...base,
    status: 'fictional',
    sources: [
      {
        url: 'https://official.example.gov/rules',
        title: 'Notice',
        publisher: 'Agency',
        retrievedAt: '2026-12-07T00:00:00Z',
        locator: 'Page 1',
        supports: ['photo-main'],
      },
    ],
  });
  assert.equal(fictionalWithSource.ok, false);
  assert.ok(fictionalWithSource.errors.some((e) => e.code === 'fictional_must_not_have_sources'));
});

test('A-005: verified status requires primary sources, cycle, reviewer, and lastVerifiedAt', () => {
  const base = JSON.parse(fictionalJson);
  const missingProv = validateProfile({ ...base, status: 'verified', sources: [] });
  assert.equal(missingProv.ok, false);
  assert.ok(missingProv.errors.some((e) => e.code === 'verified_requires_sources'));
  assert.ok(missingProv.errors.some((e) => e.code === 'verified_status_mismatch'));

  const validVerified = validateProfile({
    ...base,
    status: 'verified',
    cycle: '2026-CYCLE-1',
    validFrom: '2026-01-01',
    validUntil: '2026-12-31',
    sources: [
      {
        url: 'https://official-authority.gov/instructions',
        title: 'Official Upload Guide',
        publisher: 'Example Agency',
        retrievedAt: '2026-12-07T09:00:00Z',
        locator: 'Section 3.2',
        supports: ['photo-main.allowedFormats', 'photo-main.maxBytes'],
      },
    ],
    provenance: {
      verificationStatus: 'verified',
      lastVerifiedAt: '2026-12-07T09:05:00Z',
      reviewer: 'maintainer-handle',
    },
  });
  assert.equal(validVerified.ok, true);
});

test('source and verification timestamps reject out-of-range timezone offsets', () => {
  const base = JSON.parse(fictionalJson);
  const source = {
    url: 'https://official-authority.gov/guide',
    title: 'Synthetic guide',
    publisher: 'Synthetic authority',
    locator: 'Page 1',
    supports: ['photo-main'],
  };
  for (const offset of ['+24:00', '-24:00', '+05:60', '-00:99', '+99:99']) {
    const timestamp = '2026-12-07T09:00:00' + offset;
    const result = validateProfile({
      ...base, status: 'community',
      sources: [{ ...source, retrievedAt: timestamp }],
      provenance: { verificationStatus: 'unverified', lastVerifiedAt: timestamp },
    });
    assert.equal(result.ok, false, offset);
    assert.ok(result.errors.some((e) => e.path === '$.sources[0].retrievedAt' && e.code === 'invalid_datetime'), offset);
    assert.ok(result.errors.some((e) => e.path === '$.provenance.lastVerifiedAt' && e.code === 'invalid_datetime'), offset);
  }
  for (const offset of ['Z', '+00:00', '-00:00', '+05:30', '-08:00', '+23:59', '-23:59']) {
    const timestamp = '2026-12-07T09:00:00' + offset;
    const result = validateProfile({
      ...base, status: 'community',
      sources: [{ ...source, retrievedAt: timestamp }],
      provenance: { verificationStatus: 'unverified', lastVerifiedAt: timestamp },
    });
    assert.equal(result.ok, true, offset);
  }
});

test('A-006 & A-005 (registry): duplicate IDs, stale verified profiles, and placeholder domains are rejected', () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'intakelens-reg-test-'));
  try {
    // Duplicate IDs
    fs.writeFileSync(path.join(tmpDir, 'a.json'), fictionalJson);
    fs.writeFileSync(path.join(tmpDir, 'b.json'), fictionalJson);
    const dupRes = validateRegistryDirectory(tmpDir);
    assert.equal(dupRes.ok, false);
    assert.ok(dupRes.errors.some((e) => e.code === 'duplicate_profile_id'));

    // Stale verified + placeholder host
    fs.rmSync(path.join(tmpDir, 'a.json'));
    fs.rmSync(path.join(tmpDir, 'b.json'));
    const staleVerified = {
      ...JSON.parse(fictionalJson),
      id: 'stale-verified-test',
      status: 'verified',
      cycle: '2024',
      validUntil: '2024-12-31',
      sources: [
        {
          url: 'https://official-authority.gov/doc',
          title: 'Expired Official Guide',
          publisher: 'Authority',
          retrievedAt: '2024-01-01T00:00:00Z',
          locator: 'p.1',
          supports: ['photo-main'],
        },
      ],
      provenance: {
        verificationStatus: 'verified',
        lastVerifiedAt: '2024-01-01T00:00:00Z',
        reviewer: 'rev',
      },
    };
    const placeholderVerified = {
      ...staleVerified,
      id: 'placeholder-verified-test',
      validUntil: '2027-12-31',
      sources: [{ ...staleVerified.sources[0], url: 'https://example.invalid/doc' }],
    };
    fs.writeFileSync(path.join(tmpDir, 'stale.json'), JSON.stringify(staleVerified));
    fs.writeFileSync(path.join(tmpDir, 'placeholder.json'), JSON.stringify(placeholderVerified));
    const staleRes = validateRegistryDirectory(tmpDir, { referenceDate: '2026-12-07' });
    assert.equal(staleRes.ok, false);
    assert.ok(staleRes.errors.some((e) => e.code === 'stale_verified_profile'));
    assert.ok(staleRes.errors.some((e) => e.code === 'placeholder_source_url'));
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('A-015 & A-006: inverted ranges, contradictory dimensions, PDF dimensions, and duplicate requirement IDs fail', () => {
  const base = JSON.parse(fictionalJson);

  const invertedBytes = validateProfile({
    ...base,
    requirements: [{ id: 'r1', label: 'R', allowedFormats: ['jpeg'], minBytes: 500, maxBytes: 100 }],
  });
  assert.equal(invertedBytes.ok, false);
  assert.ok(invertedBytes.errors.some((e) => e.code === 'inverted_byte_range'));

  const invertedDims = validateProfile({
    ...base,
    requirements: [{ id: 'r1', label: 'R', allowedFormats: ['png'], minWidth: 500, maxWidth: 200 }],
  });
  assert.equal(invertedDims.ok, false);
  assert.ok(invertedDims.errors.some((e) => e.code === 'inverted_dimension_range'));

  const pdfDims = validateProfile({
    ...base,
    requirements: [{ id: 'r1', label: 'R', allowedFormats: ['pdf'], exactWidth: 200 }],
  });
  assert.equal(pdfDims.ok, false);
  assert.ok(pdfDims.errors.some((e) => e.code === 'dimensions_on_non_raster'));

  const dupReqs = validateProfile({
    ...base,
    requirements: [base.requirements[0], base.requirements[0]],
  });
  assert.equal(dupReqs.ok, false);
  assert.ok(dupReqs.errors.some((e) => e.code === 'duplicate_requirement_id'));
});

test('A-032: javascript: source URLs are rejected by schema validator', () => {
  const base = JSON.parse(fictionalJson);
  const xssUrl = validateProfile({
    ...base,
    status: 'community',
    sources: [
      {
        url: 'javascript:alert(1)',
        title: 'Bad link',
        publisher: 'Attacker',
        retrievedAt: '2026-12-07T00:00:00Z',
        locator: 'x',
        supports: ['photo-main'],
      },
    ],
  });
  assert.equal(xssUrl.ok, false);
  assert.ok(xssUrl.errors.some((e) => e.code === 'invalid_uri'));
});

import { BUNDLED_PROFILES } from '../src/app/bundled-profiles.js';

test('Regression: all bundled profiles match registry/profiles/*.json 1-to-1', () => {
  const regDir = path.join(rootDir, 'registry', 'profiles');
  const regFiles = fs.readdirSync(regDir).filter((f) => f.endsWith('.json')).sort();
  assert.equal(BUNDLED_PROFILES.length, regFiles.length);
  for (const fn of regFiles) {
    const regJson = JSON.parse(fs.readFileSync(path.join(regDir, fn), 'utf8'));
    const bundled = BUNDLED_PROFILES.find((p) => p.id === regJson.id);
    assert.deepEqual(bundled, regJson, `Bundled profile ${regJson.id} drifted from registry/profiles/${fn}`);
  }
});

test('Hard-Mode 4.1: community profile without sources or with verified provenance is rejected', () => {
  const base = JSON.parse(fictionalJson);
  const noSrc = validateProfile({ ...base, status: 'community', sources: [] });
  assert.equal(noSrc.ok, false);
  assert.ok(noSrc.errors.some((e) => e.code === 'community_requires_sources'));

  const noSupports = validateProfile({
    ...base,
    status: 'community',
    sources: [
      {
        url: 'https://official-authority.gov/rules',
        title: 'Rules',
        publisher: 'Agency',
        retrievedAt: '2026-12-07T00:00:00Z',
        locator: 'Sec 1',
        supports: [],
      },
    ],
  });
  assert.equal(noSupports.ok, false);
  assert.ok(noSupports.errors.some((e) => e.code === 'invalid_supports'));
});

test('Hard-Mode 4.1: forged verified profile with reserved/example domain or unmapped supports is rejected', () => {
  const base = JSON.parse(fictionalJson);
  const forged = validateProfile({
    ...base,
    status: 'verified',
    cycle: '2026',
    sources: [
      {
        url: 'https://unofficial-blog.example/some-page',
        title: 'Blog post',
        publisher: 'Pretend Authority',
        retrievedAt: '2026-12-07T00:00:00Z',
        locator: 'Top',
        supports: ['photo-main'],
      },
    ],
    provenance: {
      verificationStatus: 'verified',
      lastVerifiedAt: '2026-12-07T00:00:00Z',
      reviewer: 'self',
    },
  });
  assert.equal(forged.ok, false);
  assert.ok(forged.errors.some((e) => e.code === 'placeholder_source_url'));

  const badSupportRef = validateProfile({
    ...base,
    status: 'verified',
    cycle: '2026',
    sources: [
      {
        url: 'https://official-authority.gov/rules',
        title: 'Guide',
        publisher: 'Authority',
        retrievedAt: '2026-12-07T00:00:00Z',
        locator: 'p.2',
        supports: ['nonexistent-req-id'],
      },
    ],
    provenance: {
      verificationStatus: 'verified',
      lastVerifiedAt: '2026-12-07T00:00:00Z',
      reviewer: 'maintainer',
    },
  });
  assert.equal(badSupportRef.ok, false);
  assert.ok(badSupportRef.errors.some((e) => e.code === 'unknown_support_requirement'));
});

test('Hard-Mode 4.1: sanitizeImportedProfile downgrades imported verified profiles to untrusted custom', () => {
  const base = JSON.parse(fictionalJson);
  const validVerified = validateProfile({
    ...base,
    status: 'verified',
    cycle: '2026-CYCLE-1',
    sources: [
      {
        url: 'https://official-authority.gov/instructions',
        title: 'Official Guide',
        publisher: 'Authority',
        retrievedAt: '2026-12-07T09:00:00Z',
        locator: 'Section 3.2',
        supports: ['photo-main'],
      },
    ],
    provenance: {
      verificationStatus: 'verified',
      lastVerifiedAt: '2026-12-07T09:05:00Z',
      reviewer: 'self-asserted',
    },
  });
  assert.equal(validVerified.ok, true);
  const sanitized = sanitizeImportedProfile(
    /** @type {import('../src/core/types.js').RequirementProfile} */ (validVerified.profile)
  );
  assert.equal(sanitized.wasDowngraded, true);
  assert.equal(sanitized.originalStatus, 'verified');
  assert.equal(sanitized.profile.status, 'custom');
  assert.equal(sanitized.profile.provenance?.verificationStatus, 'unverified');
  assert.equal(sanitized.profile.provenance?.reviewer, undefined);
  assert.equal(sanitized.profile.provenance?.lastVerifiedAt, undefined);
  assert.equal(sanitized.profile.cycle, undefined);
  assert.equal(sanitized.profile.issuingAuthority, undefined);
  assert.match(sanitized.profile.provenance?.reviewNotes || '', /Imported local profile — not independently verified/);
  assert.deepEqual(sanitized.profile.requirements, validVerified.profile?.requirements);
});

test('Hard-Mode 5.4: expired and withdrawn profiles reject verified provenance and emit warning in reports', () => {
  const base = JSON.parse(fictionalJson);
  for (const st of ['expired', 'withdrawn']) {
    const conflict = validateProfile({
      ...base,
      status: st,
      provenance: { verificationStatus: 'verified' },
    });
    assert.equal(conflict.ok, false);
    assert.ok(conflict.errors.some((e) => e.code === 'unverified_status_conflict'));

    const valid = validateProfile({
      ...base,
      status: st,
      provenance: { verificationStatus: st },
    });
    assert.equal(valid.ok, true);
    const rep = evaluateRequirement(
      /** @type {import('../src/core/types.js').RequirementProfile} */ (valid.profile),
      'photo-main',
      {
        name: 'p.jpg',
        size: 30000,
        declaredMime: 'image/jpeg',
        detectedFormat: 'jpeg',
        extensionFormat: 'jpeg',
        mimeFormat: 'jpeg',
        width: 200,
        height: 230,
      }
    );
    const stRule = rep.results.find((r) => r.ruleId === 'profile-status');
    assert.equal(stRule?.status, 'warning');
  }
});

test('R-03 regression: us-dos-visa-digital-photo discloses <= 20:1 compression ratio limitation in registry and bundle', () => {
  const reg = JSON.parse(
    fs.readFileSync(path.join(rootDir, 'registry', 'profiles', 'us-dos-visa-digital-photo.json'), 'utf8')
  );
  const bundled = BUNDLED_PROFILES.find((p) => p.id === 'us-dos-visa-digital-photo');
  assert.ok(bundled, 'us-dos-visa-digital-photo must exist in BUNDLED_PROFILES');
  assert.deepEqual(bundled, reg);
  assert.match(reg.description, /20:1.*compression ratio/i);
  assert.match(reg.requirements[0].description, /20:1.*compression ratio/i);
  assert.match(reg.sources[0].notes, /compression ratio.*20:1/i);
});
