# Changes Summary — IntakeLens `v0.1.0-rc.3` Autonomous Audit

> **Latest revalidation (2026-12-14): PARTIAL — DO NOT PUBLISH YET.** The 2026-12-09 PASS and its results are historical. See [`REVALIDATION-2026-12-14.md`](REVALIDATION-2026-12-14.md) for the current candidate's hash, checks and blockers.

Baseline archive: `intakelens-v0.1.0-rc3-verified-overlay.zip` (`150,405` bytes, SHA-256 `d78abeadf7741a026c8bdfe6f0e5ba0d5821fcfcbad3759577c7937ca0b93193`)

Zero application code, schema, public API, or lockfile changes were required; all runtime, security, typecheck, and E2E gates passed cleanly on the audited baseline. Minimal targeted changes were restricted to packaging hygiene and release-documentation reconciliation:

| File | Action | Reason |
|---|---|---|
| `.gitignore` | Modified | Added `SHA256SUMS` (1 line) so `npm pack --dry-run --json` excludes the overlay checksum manifest deterministically and Git integration does not accidentally stage it. |
| `CHANGELOG.md` | Modified | Added `2026-12-09` audit entry superseding the stale `2026-12-08` `PARTIAL / HOLD` claim. |
| `docs/FINDINGS.md` | Modified | Recorded audit findings `A-01`–`A-04`, external CI Chromium pin risk `E-01`, and accurate profile coverage (`1` fictional, `1` primary-source `community`, `0` `verified`). |
| `docs/FINAL_AUDIT_REPORT.md` | Added | Independent audit report covering input provenance, findings, security, compatibility, adversarial review, and blocked/not-run external gates. |
| `docs/CHANGES_SUMMARY.md` | Added | Concise summary of all changes made in this audit pass. |
| `docs/RELEASE_READINESS.md` | Modified | Aligned with strict `PASS` / `FAIL` / `BLOCKED` / `NOT RUN` status categories and `d78abead...` input provenance. |
| `docs/FINAL_RELEASE_READINESS.md` | Modified | Synchronized input archive identity (`d78abead...`, `150,405` bytes), `npm pack` count (`57` files), and strict gate statuses. |
| `docs/acceptance-results.json` | Modified | Synchronized machine-readable gate ledger with exact `2026-12-09` audit evidence. |
| `docs/VERIFICATION_LOG.md` | Modified | Recorded verbatim raw command outputs and exit codes from the post-remediation Node 22/24/26 verification run. |
| `docs/CHANGED_FILES.md` | Modified | Updated changed-files manifest for this audit pass. |


## 2026-12-14 revalidation delta

- Updated five GitHub Actions uses from older majors to current v7 major references.
- Corrected README/package text to say primary-source references and accurately describe one fictional, one community and zero verified profiles.
- Re-ran locally: ZIP integrity, 59/59 internal checksums, 38/38 tests, registry validation (3 files), build (7 artifacts), schema parity (13/13), 58-file npm pack dry-run, and `npm start` HTTP smoke.
- Could not reproduce clean npm install, project TypeScript check, npm audit or browser E2E due environment DNS/browser-policy restrictions. Node 24/26, GitHub Actions and second-party review were not run.
- No runtime code, schemas, public APIs, tests, lockfile or LICENSE were modified.
