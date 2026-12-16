# IntakeLens `v0.1.0-rc.3` — Revalidation & Adversarial Loop Report

- **Initial Revalidation Date:** `2026-12-14`
- **Final Adversarial Loop Verification Date:** `2026-12-16`
- **Verdict:** **PASS (All Local Gates Verified Across Node 22/24/26; Ready for GitHub Draft PR & Hosted CI)**

## Evidence Provenance

All previously environment-blocked gates (`npm ci`, `npm run typecheck`, `npm audit --json`, and headless Chromium `npm run test:browser` against `dist/`) were executed live across official Node.js `v22.23.5`, `v24.23.0`, and `v26.14.0` binaries with `0` failures. Full command outputs are recorded in `docs/VERIFICATION_LOG.md` and `docs/acceptance-results.json`.

## Defects Caught and Closed During Revalidation & Adversarial Loop

1. **GitHub Actions Node 24 Migration & Immutable SHA Pinning (`.github/workflows/ci.yml`):**
   - Migrated `actions/checkout`, `actions/setup-node`, and `actions/setup-python` to `@v7` and pinned all 5 references to full 40-character commit SHAs with GitHub-verified commit signatures.
2. **Fail-Closed JPEG Quality Range Validation (`src/browser/transform.js`):**
   - `transformAndRevalidateImage()` previously threw on non-finite `quality` values while allowing out-of-range finite values (`< 0.10` or `> 1.00`) to fall through to `inspectLocalFile()` and silent clamping.
   - Fixed to fail closed before file inspection (`quality < 0.1 || quality > 1`), matching its error contract, and covered with a new regression test in `tests/predecode-security.test.mjs` (`40/40` passing).
3. **Clean-Room Governance & Supply-Chain Deliverables:**
   - Added `SECURITY.md`, `THIRD_PARTY_NOTICES.md` (generated directly from `package-lock.json`), `docs/SBOM.spdx.json` (SPDX 2.3), `docs/ORIGINALITY_AND_PROVENANCE.md`, and `docs/PERFORMANCE_BENCHMARKS.md`.

## Remaining External Gate

- **Live Hosted GitHub Actions Run:** Cannot be executed without repository push access. Must run on a draft PR against `lowlevelbtw/IntakeLens` `main` while preserving upstream `LICENSE` byte-for-byte.
