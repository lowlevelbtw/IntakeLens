# Formal Verification & Conformance Report — IntakeLens `v0.1.0-rc.3`

> Historical bounded model-checking results for the supplied formal candidate. The later pagehide fix and simulated-handler regressions are described in [current verification status](../docs/FINAL_RELEASE_READINESS.md). No new TLC execution is claimed.

- **Date (UTC):** `2026-12-16`
- **Model Checker:** TLC (`Version 2026.12.16.022133`, official `tla2tools.jar v1.8.0`) on OpenJDK `17.0.21.1`
- **Scope Boundary (Honest Classification):**
  - **Formally specified & bounded model checked (TLC):** Pre-decode security/transform pipeline (`formal/PredecodeGuardPipeline.tla`) and browser UI async concurrency / Blob-URL lifecycle (`formal/AppAsyncSession.tla`).
  - **Conformance tested (Level 2):** `tests/formal-conformance.test.mjs` (`120` randomized pipeline traces + `100`-step async interleaving trace + concrete `src/app/app.js` ClearFile race guard check).
  - **Operationally verified (Level 3):** Full Node `v22.23.5` / `v24.23.0` / `v26.14.0` matrix + headless Chromium E2E on `dist/` + packaged `.tgz` consumer install smoke.
  - **Not claimed:** Unbounded theorem proving (TLAPS) was not performed; finite TLC checks verify all reachable states within the declared model bounds, not arbitrary unbounded executions.

## 1. Level 1 — TLC Model-Checking Results

| Specification | Model Bounds | States Generated | Distinct States | Exit Code | Outcome |
| --- | --- | ---: | ---: | ---: | --- |
| `formal/PredecodeGuardPipeline.tla` | All `32` boolean/format init combinations | `518` | `326` | `0` | **PASS** (`8` safety invariants + `EventuallyTerminal` liveness) |
| `formal/AppAsyncSession.tla` (pre-fix baseline) | `MAX_SEQ = 3`, `FILES = {1, 2}` | `324` | `225` | `12` | **COUNTEREXAMPLE FOUND** (`NoActiveOutputWhenFileCleared` violated) |
| `formal/AppAsyncSession.tla` (fixed) | `MAX_SEQ = 3`, `FILES = {1, 2}` | `58,887` | `15,738` | `0` | **PASS** (`7` safety invariants, `0` errors) |

## 2. Counterexample-Driven Defect Caught & Closed

TLC discovered a real async race condition in `src/app/app.js` (`fileInput` `change` handler when `!selectedFile`):

- **Preserved counterexample trace:** `formal/counterexamples/AppAsyncSession_ClearFile_Race.log`
- **Minimal 5-state failure sequence:**
  1. `Init`
  2. `SelectFile` (`inspectionSeq = 1`)
  3. `StartTransform` (`transformSeq = 1, inspSeq = 1`)
  4. `ClearFile` (`selectedFile = 0`, revokes active URL, **but did not increment `inspectionSeq`**)
  5. `CompleteTransform` (`req.txSeq = transformSeq /\ req.inspSeq = inspectionSeq` still held → allocated a live Blob URL and committed stale output onto a cleared UI!)
- **Fix applied (`src/app/app.js` + `formal/AppAsyncSession.tla`):** On `!selectedFile`, increment `inspectionSequence++` and `transformSequence++`, clear `lastInspection`, `lastReport`, and `txResult.hidden = true`, and call `revokeActiveOutputUrl()`.
- **Re-verification:** TLC re-run on fixed `AppAsyncSession.tla` explored `58,887` states (`15,738` distinct) with `0` errors; `tests/formal-conformance.test.mjs` asserts the concrete guard in `src/app/app.js`.

## 3. Check-the-Checker Mutant Validation (`4/4` Caught)

Controlled defects were injected into separate mutant specs under `formal/mutants/` to verify TLC actually catches broken invariants:

| Mutant Spec | Planted Defect | TLC Exit | Violation Caught |
| --- | --- | ---: | --- |
| `PredecodeGuardPipeline_Mutant_SkipPixelCap` | Removed `~overPixelCap` before decode | `12` | `NeverDecodeOverPixelCap` |
| `PredecodeGuardPipeline_Mutant_BadQuality` | Removed JPEG quality range check (prior real bug) | `12` | `NeverTransformOutOfRangeQuality` |
| `AppAsyncSession_Mutant_NoSeqGuard` | Removed `req.inspSeq = inspectionSeq` guard | `12` | `NeverCommitStaleTransform` |
| `AppAsyncSession_Mutant_BlobLeak` | Omitted revoking prior blob URL before creating new one | `12` | `AtMostOneLiveBlobUrl` |

## 4. Refinement & Conformance Mapping (Model ↔ Implementation)

| Formal Element | Concrete Implementation |
| --- | --- |
| `CheckByteCap` | `src/browser/inspect.js` (`file.size > limits.MAX_FILE_BYTES` before `file.slice`) |
| `ScanHeader` | `src/core/signature.js` (`detectSignature`, bounded `64 KiB` window) |
| `PredecodeGateAndDecode` | `src/browser/inspect.js` (pixel-cap & header-status check before `createImageBitmap`) |
| `EvaluateDecoded` | `src/core/validate.js` (`evaluateRequirement`, `not_checked` when decode absent/failed) |
| `RequestTransform` / `ExecuteTransformAndRevalidate` | `src/browser/transform.js` (`transformAndRevalidateImage`, `0.10 <= quality <= 1.00`, `canvas.toBlob`, re-inspect + re-evaluate) |
| `SelectFile` / `CompleteInspect` / `StartTransform` / `CompleteTransform` / `FailTransform` / `ClearFile` / `PageHide` | `src/app/app.js` (`inspectionSequence`, `transformSequence`, `revokeActiveOutputUrl`, `pagehide` listener) |

## 5. Subsystems Not Formally Modeled in TLA+ (and Why)

Pure stateless functions (`formatBytes`, `isSafeHttpUrl`, `buildOutputFileName`, `computeDrawRect`, JSON Schema Draft 2020-12 structural rules) have no multi-step concurrency or state-transition interleavings; they are verified via `42` automated unit/security/conformance tests, `13/13` JSON Schema Draft 2020-12 parity tests, and `150`-case deterministic header fuzzing.
