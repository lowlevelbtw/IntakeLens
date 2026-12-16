# Changelog


## [0.1.0-rc.3-final] - 2026-12-15

### Fixed
- Enforced fail-closed JPEG quality bounds (`0.10`–`1.00`) in `src/browser/transform.js` before file inspection, matching its error contract, with regression coverage in `tests/predecode-security.test.mjs` (`39/39` -> `40/40` unit tests passing).
- Closed R-03: disclosed the U.S. Department of State `<= 20:1` JPEG compression-ratio limitation in `registry/profiles/us-dos-visa-digital-photo.json`, `src/app/bundled-profiles.js`, and `docs/ORIGINALITY_AND_PROVENANCE.md` with regression coverage in `tests/profile-and-registry.test.mjs`.
- Closed TLC counterexample-discovered `ClearFile` async race in `src/app/app.js` (incrementing `inspectionSequence` and `transformSequence` on file clear), added TLA+ specs (`formal/PredecodeGuardPipeline.tla`, `formal/AppAsyncSession.tla`), 4 check-the-checker mutants (`4/4` caught), preserved counterexample (`formal/counterexamples/AppAsyncSession_ClearFile_Race.log`), and Level 2 randomized conformance tests (`tests/formal-conformance.test.mjs`, `42/42` unit/conformance tests passing).

### Security & Governance
- Pinned all `.github/workflows/ci.yml` actions to verified, signed `@v7` 40-character commit SHAs.
- Added `SECURITY.md`, `THIRD_PARTY_NOTICES.md`, `docs/SBOM.spdx.json` (SPDX 2.3), `docs/ORIGINALITY_AND_PROVENANCE.md`, and `docs/PERFORMANCE_BENCHMARKS.md`.
- Recorded complete live Node `v22.23.5` / `v24.23.0` / `v26.14.0` verification logs (`docs/VERIFICATION_LOG.md`, `docs/acceptance-results.json`).

## 0.1.0-rc.3 — Revalidation and CI maintenance update (2026-12-14)

- **CI maintenance:** Updated `actions/checkout`, `actions/setup-node`, and `actions/setup-python` to full commit SHAs for their current official v7 releases; GitHub reports all three commits signature-verified. The Ubuntu 24.04 runner image manifest lists the workflow's Chromium `158.0.8127.0` pin; actual hosted CI remains unrun.
- **README accuracy:** Replaced wording that implied verified registry profiles and corrected the preview count to one fictional fixture, one primary-source community profile, and zero verified profiles. Updated the package description consistently.
- **Current audit decision:** Revalidated the newly uploaded `intakelens-v0.1.0-rc3-audited.zip` (154,258 bytes; SHA-256 `12b2329bb3ba684b733f797c297f8dd83337f79a7bd8d94f7d089ac39f094197`). Internal checksums passed 59/59; unit tests 38/38; registry validation; build; schema parity 13/13; npm pack dry-run 58 files; local `npm start` HTTP smoke passed.
- **Release status:** `PARTIAL — DO NOT PUBLISH YET`. Clean `npm ci`, actual TypeScript typecheck, npm audit and browser E2E were blocked by registry DNS or sandbox browser policy. Node 24/26, actual GitHub Actions and second-party review were not run. See `docs/REVALIDATION-2026-12-14.md`.
- **Preservation:** No application runtime code, schema, API declarations, tests, lockfile or upstream LICENSE content was modified in this revalidation. `package.json` remains `"private": true`; npm publication remains disabled.

## 0.1.0-rc.3 — Autonomous Audit & Release-Candidate Remediation (2026-12-09)

- **Audit & Provenance Reconciliation:** Audited `intakelens-v0.1.0-rc3-verified-overlay.zip` (`150,405` bytes, SHA-256 `d78abeadf7741a026c8bdfe6f0e5ba0d5821fcfcbad3759577c7937ca0b93193`), reconciled stale `PARTIAL / HOLD` status notes across `CHANGELOG.md` and `docs/`, and added `docs/FINAL_AUDIT_REPORT.md` and `docs/CHANGES_SUMMARY.md`.
- **Deterministic Packaging:** Added `SHA256SUMS` to `.gitignore` so `npm pack --dry-run --json` excludes the overlay checksum manifest deterministically regardless of whether `SHA256SUMS` is present in the working directory.
- **Independent Verification Reproduced:** Verified clean `npm ci` (lockfile SHA-256 `c2d1da97d0c565df930cf702eebdb239e28c9e5993704d416057cd5dd9629a0c` byte-identical), real `npm run typecheck` (`typescript@7.0.2`), `npm run validate:registry` (3 files), `python3 scripts/test-schema-parity.py` (13/13), `npm test` (38/38), `npm run build` (`dist/`), `npm run test:browser` (16/16 against `dist/` on Chromium `156.0.8078.73`), `npm audit --json` (0 vulnerabilities), and `npm pack --dry-run --json` across official Node `v22.23.5`, `v24.23.0`, and `v26.14.0` LTS runtimes.
- **External / Governance Items Remaining:** Real GitHub Actions execution (`BLOCKED` — offline from GitHub), independent second-party human/vendor review (`NOT RUN`), upstream GitHub `main` `LICENSE` byte-for-byte comparison on integration, and `0` `verified` official profiles (`1` primary-source `community` profile `us-dos-visa-digital-photo`, `1` fictional fixture).

## 0.1.0-rc.3 — Revalidation Update (2026-12-08, Historical)

- Fixed a strict TypeScript diagnostic in the custom Chromium CDP WebSocket reader by normalizing incoming socket chunks with `Buffer.from(chunk)` before concatenation.
- Replaced the unpinned Ubuntu `apt-get install chromium` fallback with an explicit Chromium `158.0.8127.0` version assertion against the reviewed `ubuntu-24.04` hosted runner image. The workflow now fails visibly on browser-version drift instead of silently installing a moving Snap-backed package.
- Historical offline run on Node `v22.16.0` (superseded by the `2026-12-09` Node 22/24/26 online verification above).

## 0.1.0-rc.3 (Hard-Mode Release Candidate — 2026-12-07)

- **Profile Trust Boundary (`ADR-002`):** Added `sanitizeImportedProfile()` in `src/core/profile.js` and enforced it in `src/app/app.js` so user-imported JSON profiles can never impersonate a maintainer-verified registry entry; imported profiles downgrade to `custom`/`unverified` with self-asserted reviewer/verification fields stripped and a visible untrusted notice.
- **Schema & Runtime Alignment:** Updated `schemas/profile.schema.json` `$id` to the canonical `lowlevelbtw/IntakeLens` URL, added `^https?://` URI pattern, and aligned conditional `allOf` lifecycle rules for `verified`, `community` (now requires `sources.length >= 1`), `fictional`, and `custom` across both Draft 2020-12 JSON Schema and JS runtime. Added `sources[].supports[]` requirement-ID resolution and expanded reserved/placeholder domain checks (`.example`, `.test`, `.invalid`, `.localhost`, `localhost`, `127.0.0.1`, `0.0.0.0`).
- **Production `dist/` Browser E2E:** Updated `scripts/browser-smoke.mjs` to serve the built `dist/` artifact instead of the source root, verify zero failed asset loads, and assert forged `verified` profile import downgrade in Chromium (later expanded to 16/16 checks covering `us-dos-visa-digital-photo`).
- **Runtime Support & CI:** Updated `engines.node` to `^22.0.0 || ^24.0.0 || ^26.0.0` (dropping EOL Node 18/20), aligned `@types/node` to `^22.0.0`, added `npm run verify`, and updated `.github/workflows/ci.yml` to a Node `[22, 24, 26]` LTS matrix with strict `npm ci` and a `dist/` browser E2E job.
- **Security & Fuzz Hardening:** Added fast-fail string length guard before `TextEncoder` allocation in `parseProfileJson()`, caught `File.text()` read errors in `src/app/app.js`, and added a 150-case deterministic binary header fuzz test in `tests/predecode-security.test.mjs`.
- **Archive Hygiene:** Fixed `SHA256SUMS` generation to exclude itself and emit a detached `.sha256` digest outside the ZIP.

## 0.1.0-rc.2 (IntakeLens Release Candidate — 2026-12-07)

- Transitioned project identity from the earlier working title (`File Requirements Kit` / `0.1.0-rc.1`) to **IntakeLens** (`lowlevelbtw/IntakeLens`, Apache-2.0).
- **Security (Fail-Closed Pre-Decode Guard):** Hardened `src/core/signature.js` and `src/browser/inspect.js` so JPEG and PNG files whose header dimensions cannot be verified within the bounded 64 KiB scan window (including JPEGs with long metadata placing SOF past 64 KiB, malformed/truncated segments, or invalid PNG IHDR chunks) fail closed *before* invoking `createImageBitmap` or `Image`.
- **Numeric & Transform Safety:** Hardened `src/browser/transform.js` to reject `NaN`/`Infinity` JPEG quality values, invalid fit modes, and over-limit output dimensions before Canvas allocation; updated output filenames to `-intakelens-<W>x<H>.<ext>`.
- **TypeScript Configuration:** Added `typescript` and `@types/node` as `devDependencies`, added `npm run typecheck`, configured DOM + Node libraries in `tsconfig.json`, and fixed implicit-`any` diagnostics in `src/app/app.js`, `scripts/`, and `tests/`.
- **Browser E2E Hardening:** Reworked `scripts/browser-smoke.mjs` with OS-assigned CDP port allocation, polling readiness against `data-app-ready="true"`, blocked-loopback detection (`127.0.0.1 is blocked` / `This page is blocked` / `chrome-error://`), socket close/timeout cleanup, and 14-point E2E coverage.
- **Accessibility & UX:** Added focus management when opening custom/import panels or raising alert errors.
- **CI:** Updated `.github/workflows/ci.yml` with least-privilege `contents: read` permissions, `npm ci`, `npm run typecheck`, and a dedicated headless Chromium E2E job.
- **Tests:** Expanded test suite from 20 to 28 tests with dedicated fail-closed pre-decode decoder-spy and server security regressions (`tests/predecode-security.test.mjs`).

## 0.1.0-rc.1 (Historical Working-Title Candidate — 2026-12-07)

- Initial File Requirements Kit candidate with Draft 2020-12 profile schema, zero-dependency core, browser adapter, static reference app, fictional fixture, and registry validator.
