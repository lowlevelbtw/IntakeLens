# IntakeLens `v0.1.0-rc.3` — Release Readiness

> Historical candidate evidence. For the current revision, see [FINAL_RELEASE_READINESS.md](FINAL_RELEASE_READINESS.md).

- **Release Candidate:** `v0.1.0-rc.3`
- **Status:** **READY FOR GITHUB DRAFT PR & HOSTED CI**
- **Package Policy:** `"private": true`, npm publication disabled, `0` runtime dependencies, `package-lock.json` preserved byte-for-byte (`c2d1da97d0c565df930cf702eebdb239e28c9e5993704d416057cd5dd9629a0c`).
- **License Policy:** Overlay intentionally omits `LICENSE` so upstream `lowlevelbtw/IntakeLens` `main` Apache-2.0 `LICENSE` (`11,357` bytes, SHA-256 `c71d239df91726fc519c6eb72d318ec65820627232b2f796219e87dcf35d0ab4`) remains untouched.

## Gate Status (Verified `2026-12-16`)

| Gate | Result | Evidence |
| --- | --- | --- |
| Clean install (`npm ci`) | PASS | Node `v22.23.5`, `v24.23.0`, `v26.14.0` |
| TypeScript check (`npm run typecheck`) | PASS | `typescript@7.0.2`, 0 errors |
| Registry validation | PASS | `3` profile files checked |
| JSON Schema parity (`scripts/test-schema-parity.py`) | PASS | `13/13` cases identical |
| Unit & security tests (`npm test`) | PASS | `42/42` passing, `0` skipped |
| Production build (`npm run build`) | PASS | `7` `dist/` artifacts verified |
| Browser E2E (`npm run test:browser`) | PASS | `16/16` checks against `dist/`, `0` non-blob network requests |
| Dependency audit (`npm audit --json`) | PASS | `0` vulnerabilities |
| Package dry run (`npm pack --dry-run --json`) | PASS | `77` entries |
| CI Supply-Chain Pins | PASS | 5 refs pinned to 3 signed `@v7` 40-char SHAs |
| Clean-Room Governance | PASS | `SECURITY.md`, `THIRD_PARTY_NOTICES.md`, `docs/SBOM.spdx.json`, `docs/ORIGINALITY_AND_PROVENANCE.md`, `docs/PERFORMANCE_BENCHMARKS.md` |
| Hosted GitHub Actions | PENDING | Runs after pushing integration branch to `lowlevelbtw/IntakeLens` |

## Integration Checklist

1. Extract this archive over a clean branch created from `lowlevelbtw/IntakeLens` `main`.
2. Verify `git diff LICENSE` is empty (upstream Apache-2.0 `LICENSE` untouched) and do **not** commit `SHA256SUMS`.
3. Push the branch and open a draft PR so hosted GitHub Actions executes `.github/workflows/ci.yml` on Node 22/24/26.
