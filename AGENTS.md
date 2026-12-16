# IntakeLens development guidance

Keep one accountable coordinator, inspect the actual workspace and current Git history, and define bounded acceptance criteria before making changes. This guidance is inspired by [LOOP](https://github.com/lowlevelbtw/LOOP), not a runtime dependency.

- Preserve the original Apache-2.0 license, zero runtime dependencies, profile trust boundaries, local-only processing and fail-closed resource guards.
- Keep changes small. Use one writer per scope; preserve baselines and do not overwrite unrelated work.
- Reopen saved outputs, inspect actual CI logs for the exact commit, and attempt a targeted falsification. Report commands and results separately from claims from other agents.
- Run affected regression tests during work, then the required validation gates on the final candidate. Do not treat formal model checking as proof of arbitrary implementation behavior.
- Stop when evidence-backed acceptance criteria pass, or when blocked. Two unproductive remediation attempts require reassessment. Record non-blocking suggestions for later rather than expanding a release.
- Do not publish packages, deploy a site, change access or bypass protection without applicable user authorization and passing gates. Preserve existing source history.

Canonical status: [docs/FINAL_RELEASE_READINESS.md](docs/FINAL_RELEASE_READINESS.md). Historical reports describe their own snapshots, not necessarily the current commit.
