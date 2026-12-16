> **Status Update (2026-12-16):** Historical sandbox blockers E-05 (`npm ci`, `typecheck`, `npm audit`) and E-06 (browser E2E) are **RESOLVED** and verified passing across official Node `v22.23.5`, `v24.23.0`, and `v26.14.0` (see `docs/VERIFICATION_LOG.md`). R-03 (`<= 20:1` JPEG compression-ratio disclosure in `us-dos-visa-digital-photo`) and fail-closed JPEG quality bounds (`0.10`–`1.00`) are **RESOLVED** with regression tests (`40/40` passing). Only external GitHub PR/CI execution (R-04 / E-01) and independent human maintainer review (R-05) remain.

# Audit Findings & Dispositions — IntakeLens RC3

## Fixed in the 2026-12-09 Autonomous Audit

| ID | Severity | Location | Finding / Evidence | Disposition | Verification |
|---|---|---|---|---|---|
| A-01 | Medium | `CHANGELOG.md:3-8` | Top changelog entry still claimed `PARTIAL / HOLD`, missing `package-lock.json`, blocked loopback E2E, and unverified Node 24/26, contradicting `docs/RELEASE_READINESS.md` and `docs/VERIFICATION_LOG.md`. | **Fixed** — added `2026-12-09` release-audit entry and marked `2026-12-08` entry as historical/superseded. | Re-read and grepped across `CHANGELOG.md`, `README.md`, and `docs/`. |
| A-02 | Medium | `docs/FINAL_RELEASE_READINESS.md`, `docs/VERIFICATION_LOG.md`, `docs/acceptance-results.json`, `docs/CHANGED_FILES.md` | Referenced older archive `05ce8d0b...` instead of audited baseline `intakelens-v0.1.0-rc3-verified-overlay.zip` (`150,405` bytes, SHA-256 `d78abeadf7741a026c8bdfe6f0e5ba0d5821fcfcbad3759577c7937ca0b93193`). | **Fixed** — synchronized provenance across all release reports and added `docs/FINAL_AUDIT_REPORT.md` and `docs/CHANGES_SUMMARY.md`. | Verified hash consistency across all docs. |
| A-03 | Low-Medium | `.gitignore` / `npm pack --dry-run --json` | `npm pack` reported `56` files on extracted overlay vs `55` in docs because `SHA256SUMS` was not listed in `.gitignore`. | **Fixed** — added `SHA256SUMS` to `.gitignore` so `npm pack` excludes the overlay integrity manifest deterministically regardless of whether `SHA256SUMS` is present. | `npm pack --dry-run --json` verified identical count with and without `SHA256SUMS`. |
| A-04 | Low | `docs/FINDINGS.md:22` | Omitted the `1` primary-source `community` profile (`us-dos-visa-digital-photo`) when summarizing registry coverage. | **Fixed** — updated E-03 below to state exact counts (`1` fictional, `1` primary-source `community`, `0` `verified`). | Re-read and cross-checked with `registry/profiles/`. |

## Previously fixed (preserved from input RC3 overlay)

- **F-07:** Narrowed `buildSyntheticJpeg` JSDoc return type to `Uint8Array<ArrayBuffer>` in `tests/predecode-security.test.mjs` for `typescript@7.0.2`.
- **G-LOCK:** Generated genuine `package-lock.json` (`lockfileVersion: 3`, SHA-256 `c2d1da97d0c565df930cf702eebdb239e28c9e5993704d416057cd5dd9629a0c`) from `registry.npmjs.org`.
- **F-01:** `sanitizeImportedProfile()` strips self-asserted verification fields and downgrades imported JSON to `custom`/`unverified`.
- **F-02:** `scripts/serve.mjs` enforces `414`, `400`, `403`, `405` (`Allow: GET, HEAD`), and HTTP CSP/`X-Frame-Options: DENY`.
- **F-03 / F-06:** `.github/workflows/ci.yml` pinned to `ubuntu-24.04`, Node `[22, 24, 26]`, Python `3.12` + `jsonschema==4.23.0`, and fail-fast Chromium pin.
- **F-04 / F-05:** 1-to-1 `.d.ts` parity test, `tests/consumer-typecheck.ts`, and `Buffer.from(chunk)` in `scripts/browser-smoke.mjs`.

## Remaining external / non-code items

- **E-01 (External — `BLOCKED`):** GitHub repository integration, real GitHub Actions execution, and live `ubuntu-24.04` Chromium pin check (`EXPECTED_CHROMIUM_VERSION: '158.0.8127.0'`). Preserved fail-fast pin rather than weakening security; must be verified on the first real CI run.
- **E-02 (Governance — `NOT RUN`):** Independent second-party human or different-vendor review (same-agent adversarial review is not a substitute for second-party review).
- **E-03 (Product Scope):** Registry contains `1` fictional fixture (`example-fictional-photo`), `1` primary-source `community` profile (`us-dos-visa-digital-photo`), and `0` `verified` official profiles.
- **E-04 (License Preservation):** Overlay intentionally omits `LICENSE` so upstream Apache-2.0 `LICENSE` on GitHub `main` is preserved byte-for-byte during integration (must be verified byte-for-byte against `main` upon integration).


## Findings from the 2026-12-14 revalidation

| ID | Severity | Location | Finding / Evidence | Disposition | Verification |
|---|---|---|---|---|---|
| B-05 | Medium | `.github/workflows/ci.yml` | Action references were on older major versions (`checkout@v4`, `setup-node@v4`, `setup-python@v5`) despite current official action documentation using v7. | **Fixed** — pinned all five uses to full verified commit SHAs for the official v7.0.1/v7.1.0 releases; no workflow job logic or permissions changed. | GitHub API confirmed each commit as signature-verified (`reason: valid`); static grep and Ruby YAML parse passed. Hosted CI remains NOT RUN. |
| B-06 | Low | `README.md`, `package.json` | README version text claimed the public registry contained only the fictional fixture, although the bundled registry also contains one primary-source community profile; the description's "verified sources" wording could overstate current verification status. | **Fixed** — clarified primary-source references and exact registry counts (`1` fictional, `1` community, `0` verified). | Cross-checked `src/app/bundled-profiles.js` and both registry JSON files; 38 tests and registry validator passed. |

## Current environment and external gates (2026-12-14)

- **E-05 (Environment — `BLOCKED`):** Clean `npm ci` failed with `EAI_AGAIN registry.npmjs.org`; `npm run typecheck` could not access the locked TypeScript/Node types and the global TypeScript 5.8.3 diagnostic lacked `@types/node`; `npm audit` also failed on DNS.
- **E-06 (Environment — `BLOCKED`):** Browser E2E stopped because the sandbox browser policy blocked loopback navigation; this is not recorded as a test pass or an application defect.
- **E-07 (External — `NOT RUN`):** No GitHub branch, pull request or Actions run exists. The repository `main` still contains only its initial README and Apache-2.0 LICENSE.
- **E-08 (Governance — `NOT RUN`):** Independent second-party review is outstanding.
- **E-09 (License — `NOT RUN`):** The overlay omits LICENSE; preserve the existing upstream blob unchanged during integration. The connector reported upstream `main` LICENSE blob SHA `ed43975fbdc3084195eb94723b5f6df44eeeed1cdda7db0c7121edf5d84569ab`.

The current release decision is **PARTIAL — DO NOT PUBLISH YET**. See `docs/REVALIDATION-2026-12-14.md`.
