# Changed Files Manifest (2026-12-09 Autonomous Audit vs. Input Overlay)

Baseline: `intakelens-v0.1.0-rc3-verified-overlay.zip` (`150,405` bytes, SHA-256 `d78abeadf7741a026c8bdfe6f0e5ba0d5821fcfcbad3759577c7937ca0b93193`)

See [`CHANGES_SUMMARY.md`](CHANGES_SUMMARY.md) for the narrative summary.

| File | Action | Rationale | Verification |
|---|---|---|---|
| `.gitignore` | Modified | Added `SHA256SUMS` so `npm pack --dry-run --json` excludes the overlay checksum manifest deterministically. | `npm pack --dry-run --json` (`57` files with or without `SHA256SUMS`) |
| `CHANGELOG.md` | Modified | Added `2026-12-09` audit entry superseding stale `2026-12-08` `PARTIAL / HOLD` note. | Consistency grep clean |
| `docs/FINDINGS.md` | Modified | Recorded `A-01`–`A-04`, external CI risk `E-01`, and exact registry coverage (`1` fictional, `1` primary-source `community`, `0` `verified`). | Cross-checked against `registry/profiles/` |
| `docs/FINAL_AUDIT_REPORT.md` | Added | Independent audit report required by Section 10. | Directly verified |
| `docs/CHANGES_SUMMARY.md` | Added | Concise changes summary required by Section 10. | Directly verified |
| `docs/RELEASE_READINESS.md` | Modified | Aligned with strict `PASS` / `FAIL` / `BLOCKED` / `NOT RUN` categories and `d78abead...` provenance. | Directly verified |
| `docs/FINAL_RELEASE_READINESS.md` | Modified | Synchronized input archive hash, `npm pack` count (`57`), and strict gate statuses. | Directly verified |
| `docs/acceptance-results.json` | Modified | Synchronized machine-readable gate JSON with strict status categories. | JSON parsed cleanly |
| `docs/VERIFICATION_LOG.md` | Modified | Recorded verbatim post-remediation Node 22/24/26 command outputs and exit codes. | Generated from live logs |
| `docs/CHANGED_FILES.md` | Modified | Updated manifest for this audit pass. | Directly verified |


## 2026-12-14 revalidation delta

- `.github/workflows/ci.yml` — update action majors to v7.
- `README.md` — correct source and bundled profile statements.
- `package.json` — correct project description wording.
- `CHANGELOG.md` — append revalidation result.
- `docs/FINDINGS.md` — record B-05/B-06 and current blocked/not-run gates.
- `docs/INTEGRATION_HANDOFF.md` — correct candidate name, source-only copy instructions, and release gate.
- `docs/RELEASE_READINESS.md` — current verdict changed to PARTIAL; 2026-12-09 PASS retained as historical.
- `docs/FINAL_AUDIT_REPORT.md`, `docs/FINAL_RELEASE_READINESS.md`, `docs/VERIFICATION_LOG.md` — add current-status warning.
- `docs/acceptance-results.json` — retain historical gate ledger and add latest PARTIAL revalidation data.
- `docs/REVALIDATION-2026-12-14.md` — new evidence-based audit record.
