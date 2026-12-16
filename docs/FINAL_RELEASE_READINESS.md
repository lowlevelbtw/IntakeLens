# IntakeLens v0.1.0-rc.3 — current verification status

**Status: release candidate; hosted verification pending for the new revision.** This is the canonical status record. Historical reports and `acceptance-results.json` describe previous candidates, not a current CI pass.

## Current candidate

- ClearFile and pagehide invalidate both async sequences; pending completions cannot recreate a cleared report or output. A restored page starts a new file session. Six handler-level regression tests use controlled promises and a simulated DOM, not a browser.
- Chromium smoke runner uses Chromium's assigned DevTools port, a bounded readiness deadline, HTTP timeout and stderr/exit diagnostics. The assertions and pinned browser requirement are preserved.
- Formal specifications and historical TLC evidence are included. The earlier bounded model checker results were reported by the supplying agent and not independently rerun. The model's terminal pagehide abstraction does not model browser back/forward-cache restoration.
- Local evidence: Node 22.16.0, npm 10.9.2; 48/48 automated tests; registry 3/3; schema parity 13/13; production build 7 artifacts. Supplemental type check used installed TypeScript 5.8.3 and available Node types, not the locked TypeScript 7.0.2. Local Chromium reached CDP readiness but sandbox policy blocked loopback navigation (exit 2); full browser E2E remains unverified here.
- Previous GitHub run [49911724064](https://github.com/lowlevelbtw/IntakeLens/actions/runs/49911724064): Node 22/24/26 verification passed; browser startup timed out. These results do not certify the new revision.
- Package remains private (`private: true`); upstream Apache-2.0 LICENSE is preserved. Zero independently verified registry profiles. No publication or deployment claimed.

## Remaining gates

Hosted CI against the exact new commit (including browser E2E), required maintainer review, and explicit release approval. No general audit, redesign or profile expansion is required to resolve these engineering checks.
