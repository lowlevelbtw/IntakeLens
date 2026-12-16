# ADR-001: Zero Runtime Dependencies with Native ESM + `.d.ts` + Dev-Only TypeScript

- **Status:** Accepted (Updated for IntakeLens `0.1.0-rc.2`)
- **Date:** 2026-12-07
- **Context:** IntakeLens needs a small, auditable, framework-independent validation core and a local-first static browser app with zero runtime supply-chain bloat, while still offering reproducible TypeScript typechecking (`npm run typecheck`) and `.d.ts` declarations for TypeScript consumers.

## Decision

1. Keep **zero runtime dependencies**: implement `src/core/`, `src/browser/`, `src/app/`, `scripts/`, and `tests/` as standard ES modules (`.js` / `.mjs`) with strict JSDoc (`// @ts-check`) and companion `.d.ts` TypeScript declarations (`src/core/types.d.ts`, `src/index.d.ts`, `src/browser/index.d.ts`).
2. Declare `typescript` and `@types/node` as **dev-only dependencies** in `package.json` with `"typecheck": "tsc --noEmit"` and explicit `lib` (`ES2022`, `DOM`, `DOM.Iterable`) + `types: ["node"]` in `tsconfig.json`.

## Alternatives Considered

1. **Migrate to Vite + React + compiled `.ts`:** Rejected for v0.1 because it adds build/runtime dependency complexity without solving any unmet user requirement.
2. **Omit TypeScript from `devDependencies` and rely on global `npx tsc`:** Rejected because `tsc --noEmit` is not reproducible without pinned devDependencies and `@types/node`.

## Consequences

- **Positive:** Zero runtime supply-chain surface, zero build transpile step required to execute core/app ESM in Node 18+ or modern browsers, full TypeScript developer ergonomics, and reproducible CI typechecking once `npm install` generates `package-lock.json` on an online host.
- **Verification Status:** `package-lock.json` (`lockfileVersion: 3`) was generated on official Node `v22.23.5` / npm `10.9.9` and verified via repeated clean `npm ci` and `npm run typecheck` (`typescript@7.0.2`, exit `0`) across Node `v22.23.5`, `v24.23.0`, and `v26.14.0`.
