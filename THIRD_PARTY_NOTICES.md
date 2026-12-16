# Third-Party Notices

**IntakeLens** (`v0.1.0-rc.3`) is licensed under the **Apache License, Version 2.0** (see repository root `LICENSE`).

## Runtime Dependencies

**None (`0` runtime dependencies).** All runtime code shipped in `src/` and built into `dist/` is original, self-contained ES module JavaScript with zero third-party runtime packages or vendored libraries.

## Development-Only Dependencies

The following 23 packages are locked in `package-lock.json` (`lockfileVersion: 3`) solely for offline TypeScript declaration generation and typechecking (`npm run typecheck`, `npm run build`). They are not bundled into the browser application or runtime library.

A machine-readable SPDX 2.3 Software Bill of Materials is provided in [`docs/SBOM.spdx.json`](docs/SBOM.spdx.json).

| Package | Version | License | Role |
| --- | --- | --- | --- |
| `@types/node` | `22.20.7` | `MIT` | Dev-only Node.js type definitions |
| `@typescript/typescript-aix-ppc64` | `7.0.2` | `Apache-2.0` | Dev-only optional platform binary for `typescript` |
| `@typescript/typescript-darwin-arm64` | `7.0.2` | `Apache-2.0` | Dev-only optional platform binary for `typescript` |
| `@typescript/typescript-darwin-x64` | `7.0.2` | `Apache-2.0` | Dev-only optional platform binary for `typescript` |
| `@typescript/typescript-freebsd-arm64` | `7.0.2` | `Apache-2.0` | Dev-only optional platform binary for `typescript` |
| `@typescript/typescript-freebsd-x64` | `7.0.2` | `Apache-2.0` | Dev-only optional platform binary for `typescript` |
| `@typescript/typescript-linux-arm` | `7.0.2` | `Apache-2.0` | Dev-only optional platform binary for `typescript` |
| `@typescript/typescript-linux-arm64` | `7.0.2` | `Apache-2.0` | Dev-only optional platform binary for `typescript` |
| `@typescript/typescript-linux-loong64` | `7.0.2` | `Apache-2.0` | Dev-only optional platform binary for `typescript` |
| `@typescript/typescript-linux-mips64el` | `7.0.2` | `Apache-2.0` | Dev-only optional platform binary for `typescript` |
| `@typescript/typescript-linux-ppc64` | `7.0.2` | `Apache-2.0` | Dev-only optional platform binary for `typescript` |
| `@typescript/typescript-linux-riscv64` | `7.0.2` | `Apache-2.0` | Dev-only optional platform binary for `typescript` |
| `@typescript/typescript-linux-s390x` | `7.0.2` | `Apache-2.0` | Dev-only optional platform binary for `typescript` |
| `@typescript/typescript-linux-x64` | `7.0.2` | `Apache-2.0` | Dev-only optional platform binary for `typescript` |
| `@typescript/typescript-netbsd-arm64` | `7.0.2` | `Apache-2.0` | Dev-only optional platform binary for `typescript` |
| `@typescript/typescript-netbsd-x64` | `7.0.2` | `Apache-2.0` | Dev-only optional platform binary for `typescript` |
| `@typescript/typescript-openbsd-arm64` | `7.0.2` | `Apache-2.0` | Dev-only optional platform binary for `typescript` |
| `@typescript/typescript-openbsd-x64` | `7.0.2` | `Apache-2.0` | Dev-only optional platform binary for `typescript` |
| `@typescript/typescript-sunos-x64` | `7.0.2` | `Apache-2.0` | Dev-only optional platform binary for `typescript` |
| `@typescript/typescript-win32-arm64` | `7.0.2` | `Apache-2.0` | Dev-only optional platform binary for `typescript` |
| `@typescript/typescript-win32-x64` | `7.0.2` | `Apache-2.0` | Dev-only optional platform binary for `typescript` |
| `typescript` | `7.0.2` | `Apache-2.0` | Dev-only typechecker & `.d.ts` emitter |
| `undici-types` | `6.21.0` | `MIT` | Dev-only transitive dependency of `@types/node` |

## CI / Workflow Tooling (Not Distributed in Package)

- `actions/checkout` (MIT) — pinned to commit `3d3c42e5aac5ba805825da76410c181273ba90b1` (`v7.0.1`)
- `actions/setup-node` (MIT) — pinned to commit `949feb2413d6458794dcd2491c4babbbce0c15c1` (`v7.1.0`)
- `actions/setup-python` (MIT) — pinned to commit `6d4fd22b20465ccc0f7354476588e8df7c9ca0e0` (`v7.1.0`)
- Python `jsonschema` (MIT) — installed only in CI/dev for JSON Schema Draft 2020-12 parity tests (`scripts/test-schema-parity.py`)
