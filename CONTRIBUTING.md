# Contributing to IntakeLens

Source-backed accuracy and honest boundaries matter more than catalogue size.

## Adding a Requirement Profile

1. Use a **primary official source** for the exact application cycle (official portal instruction page, official PDF notice, or official FAQ). Secondary blogs, coaching sites, search snippets, social posts, and AI summaries are not acceptable evidence for `verified` status.
2. Open and inspect the exact official page, heading, or PDF page directly.
3. Record in `sources[]`:
   - exact canonical `https://` URL;
   - source `title` and `publisher`;
   - `retrievedAt` (ISO 8601 date-time with timezone);
   - exact `locator` (page number, section, heading, or table);
   - `supports[]` listing which requirement IDs/fields the source establishes.
4. Use a unique profile `id` and unique `requirements[].id` values.
5. Submit new profiles with `"status": "community"` until an independent maintainer checks every represented field against the cited primary source.
6. Never guess or infer missing byte limits, pixel dimensions, formats, or validity dates. If an official source is ambiguous or conflicting, document the ambiguity and do not mark it `verified`.
7. Never commit real personal documents, identity numbers, credentials, or private correspondence.

## Lifecycle Transitions

- `fictional` -> `community`: only after replacing all synthetic values with real primary-source-backed constraints and provenance.
- `community` -> `verified`: only after independent maintainer verification of every represented mechanical field against the cited primary source.
- `verified` -> `expired`: when `validUntil` passes or a newer official source supersedes the cycle.
- Any status -> `withdrawn`: when a material error, conflict, or source withdrawal is found.

## Code Contribution Rules

- Keep `src/core/` strictly framework-independent with zero DOM or UI imports.
- Keep runtime dependencies at zero unless a measurable requirement justifies otherwise.
- Preserve fail-closed pre-decode guards, resource caps, original-file immutability, XSS-safe text rendering, and local-only processing.
- Make minimal, deliberate diffs; add regression tests for every confirmed defect.
- Run and report exact outputs of:
  - `npm run typecheck`
  - `npm run validate:registry`
  - `npm test`
  - `npm run build`
  - `npm run test:browser`

## Pull Request Checklist

- Problem and user impact.
- Exact reproduction steps and expected vs. observed behavior.
- Changed files and public contract/schema impact.
- Exact commands run and observed results.
- Security, privacy, and accessibility implications.
- Primary source and provenance details (for profile PRs).
- Known limitations and skipped checks.
