# Integration Handoff — IntakeLens `v0.1.0-rc.3`

- **Status:** **READY FOR GITHUB DRAFT PR & HOSTED CI** (all local gates verified across Node `v22.23.5`, `v24.23.0`, and `v26.14.0`; npm publishing remains disabled with `"private": true`).
- **Target Repository:** `https://github.com/lowlevelbtw/IntakeLens`
- **Target Integration Branch:** `integration/rc3-verified-overlay` (currently at `53edbbdc4202c3355edf69e75b3a7c432c9d792159b15562f702b5164506c097`, identical to `main`, `0` open PRs).
- **Upstream License Preservation:** This overlay intentionally omits `LICENSE` so upstream `main`'s Apache-2.0 `LICENSE` (`11,357` bytes, SHA-256 `c71d239df91726fc519c6eb72d318ec65820627232b2f796219e87dcf35d0ab4`) remains untouched.

## Exact Integration Sequence

1. Check out `integration/rc3-verified-overlay` synced to `main` (`53edbbdc4202c3355edf69e75b3a7c432c9d792159b15562f702b5164506c097`).
2. Extract the verified release-ready overlay archive into the repo root (or apply `intakelens-v0.1.0-rc3-integration.patch`) and remove `SHA256SUMS` before staging.
3. Verify `git diff LICENSE` is empty and `package-lock.json` SHA-256 equals `c2d1da97d0c565df930cf702eebdb239e28c9e5993704d416057cd5dd9629a0c`.
4. Commit, push to `integration/rc3-verified-overlay`, and open a draft PR targeting `main` to run live hosted GitHub Actions (`.github/workflows/ci.yml` pinned to signed `@v7` SHAs).
5. Obtain independent human maintainer review (R-05) and explicit release approval before merging, tagging, or changing `"private": true`.
