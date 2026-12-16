# ADR-002: Profile Trust Boundary, Import Downgrade, and Schema Identifier

- **Status:** Accepted (IntakeLens `0.1.0-rc.3`)
- **Date:** 2026-12-07
- **Context:** Requirement profiles are plain JSON documents with no cryptographic signatures in v0.1. Allowing a user-imported JSON file to retain `"status": "verified"` merely because it asserts a URL and reviewer name lets any untrusted file forge a trusted `VERIFIED` badge in the UI. In addition, the earlier schema `$id` retained the obsolete `example.invalid/file-requirements-kit` placeholder.

## Decision

1. **Trust boundary on import (`sanitizeImportedProfile`):** Only profiles bundled in the reviewed project registry may display `verified` status. Any JSON profile imported by a user in the browser is unconditionally downgraded to `status: "custom"` with `provenance.verificationStatus = "unverified"`, self-asserted `reviewer`/`lastVerifiedAt` fields stripped, and an explicit UI notice (`"Imported local profile — not independently verified."`). All mechanical rule values are preserved.
2. **Lifecycle & source alignment:** Both `schemas/profile.schema.json` and `src/core/profile.js` enforce identical lifecycle rules:
   - `community` requires at least one source (`sources.length >= 1`) and cannot claim `verificationStatus: "verified"`.
   - `verified` requires `cycle`, `sources` (`>= 1`), `provenance` (`verificationStatus: "verified"`, `lastVerifiedAt`, non-empty `reviewer`), non-reserved/non-placeholder source hosts, and complete `sources[].supports[]` coverage of every `requirements[].id`.
   - A domain denylist (`.example`, `.test`, `.invalid`, `.localhost`, `example.com/org/net`, `localhost`, `127.0.0.1`, `0.0.0.0`) rejects obvious placeholder URLs, but never substitutes for human primary-source verification.
3. **Canonical Schema `$id`:** Updated `schemas/profile.schema.json` `$id` to `https://github.com/lowlevelbtw/IntakeLens/blob/main/schemas/profile.schema.json`, using the real project repository URL rather than an unowned or placeholder domain.

## Consequences

- **Positive:** Eliminates forged `VERIFIED` badges from untrusted JSON imports, guarantees schema/runtime parity, and ties every `sources[].supports[]` entry to an actual requirement ID.
- **Future path:** If signed third-party verified profiles are ever desired in a future release, they require a dedicated cryptographic signing ADR and key-distribution threat model—never unsigned JSON self-assertions.
