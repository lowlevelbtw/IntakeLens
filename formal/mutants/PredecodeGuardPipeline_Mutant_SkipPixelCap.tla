----------------------- MODULE PredecodeGuardPipeline_Mutant_SkipPixelCap -----------------------
(*
 * Formal TLA+ Specification of IntakeLens Pre-Decode Security, Evaluation,
 * and Image Transformation Pipeline.
 *
 * Maps to:
 *   - src/core/signature.js  (detectSignature, bounded 64 KiB header scan)
 *   - src/browser/inspect.js (inspectLocalFile, byte & pixel caps before decode)
 *   - src/core/validate.js   (evaluateRequirement, fail-closed dimension checks)
 *   - src/browser/transform.js (transformAndRevalidateImage, quality/pixel guards)
 *
 * Scope: Finite-state bounded verification of trust-boundary invariants and
 * fail-closed transitions. Does not model raw JPEG/PNG byte-level bitstreams
 * (covered by unit tests and deterministic fuzzing in tests/predecode-security.test.mjs).
 *)

EXTENDS Naturals

VARIABLES
  phase,             \* "idle" | "byte_checked" | "header_scanned" | "decoded" |
                     \* "evaluated" | "tx_validated" | "transformed_and_revalidated" | "rejected_transform"
  overByteCap,       \* BOOLEAN: file.size > RESOURCE_LIMITS.MAX_FILE_BYTES
  headerStatus,      \* "none" | "ok" | "sof_beyond_window" | "malformed_header" | "non_raster"
  overPixelCap,      \* BOOLEAN: headerWidth * headerHeight > RESOURCE_LIMITS.MAX_DECODED_PIXELS
  decodeCalled,      \* BOOLEAN: whether browser decoder (createImageBitmap / Image) was invoked
  decodeSucceeded,   \* BOOLEAN: whether browser decode returned valid dimensions
  dimEvalResult,     \* "none" | "pass" | "fail" | "not_checked"
  txRequested,       \* BOOLEAN: whether user submitted transformAndRevalidateImage
  txFormat,          \* "jpeg" | "png"
  txQualityValid,    \* BOOLEAN: 0.10 <= quality <= 1.00 (finite)
  txTargetOverCap,   \* BOOLEAN: targetWidth * targetHeight > MAX_DECODED_PIXELS
  transformEncoded,  \* BOOLEAN: whether canvas.toBlob() encoded an output image
  networkCalls       \* Nat: count of non-blob network requests emitted

vars == <<
  phase, overByteCap, headerStatus, overPixelCap,
  decodeCalled, decodeSucceeded, dimEvalResult,
  txRequested, txFormat, txQualityValid, txTargetOverCap,
  transformEncoded, networkCalls
>>

Phases == {
  "idle", "byte_checked", "header_scanned", "decoded",
  "evaluated", "tx_validated", "transformed_and_revalidated", "rejected_transform"
}

HeaderStatuses == {"none", "ok", "sof_beyond_window", "malformed_header", "non_raster"}
DimResults     == {"none", "pass", "fail", "not_checked"}
TxFormats      == {"jpeg", "png"}

TypeOK ==
  /\ phase \in Phases
  /\ overByteCap \in BOOLEAN
  /\ headerStatus \in HeaderStatuses
  /\ overPixelCap \in BOOLEAN
  /\ decodeCalled \in BOOLEAN
  /\ decodeSucceeded \in BOOLEAN
  /\ dimEvalResult \in DimResults
  /\ txRequested \in BOOLEAN
  /\ txFormat \in TxFormats
  /\ txQualityValid \in BOOLEAN
  /\ txTargetOverCap \in BOOLEAN
  /\ transformEncoded \in BOOLEAN
  /\ networkCalls \in Nat

Init ==
  /\ phase = "idle"
  /\ overByteCap \in BOOLEAN
  /\ headerStatus = "none"
  /\ overPixelCap \in BOOLEAN
  /\ decodeCalled = FALSE
  /\ decodeSucceeded = FALSE
  /\ dimEvalResult = "none"
  /\ txRequested = FALSE
  /\ txFormat \in TxFormats
  /\ txQualityValid \in BOOLEAN
  /\ txTargetOverCap \in BOOLEAN
  /\ transformEncoded = FALSE
  /\ networkCalls = 0

\* Step 1: Check file byte size before reading any slice (src/browser/inspect.js)
CheckByteCap ==
  /\ phase = "idle"
  /\ IF overByteCap
     THEN /\ phase' = "evaluated"
          /\ dimEvalResult' = "not_checked"
          /\ UNCHANGED <<overByteCap, headerStatus, overPixelCap, decodeCalled, decodeSucceeded,
                         txRequested, txFormat, txQualityValid, txTargetOverCap, transformEncoded, networkCalls>>
     ELSE /\ phase' = "byte_checked"
          /\ UNCHANGED <<overByteCap, headerStatus, overPixelCap, decodeCalled, decodeSucceeded, dimEvalResult,
                         txRequested, txFormat, txQualityValid, txTargetOverCap, transformEncoded, networkCalls>>

\* Step 2: Bounded 64 KiB signature + container header scan (src/core/signature.js)
ScanHeader ==
  /\ phase = "byte_checked"
  /\ \E hs \in {"ok", "sof_beyond_window", "malformed_header", "non_raster"}:
       /\ headerStatus' = hs
       /\ phase' = "header_scanned"
  /\ UNCHANGED <<overByteCap, overPixelCap, decodeCalled, decodeSucceeded, dimEvalResult,
                 txRequested, txFormat, txQualityValid, txTargetOverCap, transformEncoded, networkCalls>>

\* Step 3: Pre-decode pixel-cap and header-integrity gate (src/browser/inspect.js)
PredecodeGateAndDecode ==
  /\ phase = "header_scanned"
  /\ IF headerStatus = "ok"
     THEN /\ decodeCalled' = TRUE
          /\ \E ok \in BOOLEAN:
               /\ decodeSucceeded' = ok
               /\ phase' = "decoded"
          /\ UNCHANGED <<overByteCap, headerStatus, overPixelCap, dimEvalResult,
                         txRequested, txFormat, txQualityValid, txTargetOverCap, transformEncoded, networkCalls>>
     ELSE /\ phase' = "evaluated"
          /\ dimEvalResult' = "not_checked"
          /\ UNCHANGED <<overByteCap, headerStatus, overPixelCap, decodeCalled, decodeSucceeded,
                         txRequested, txFormat, txQualityValid, txTargetOverCap, transformEncoded, networkCalls>>

\* Step 4: Pure core requirement evaluation (src/core/validate.js)
EvaluateDecoded ==
  /\ phase = "decoded"
  /\ IF decodeSucceeded
     THEN \E res \in {"pass", "fail"}: dimEvalResult' = res
     ELSE dimEvalResult' = "not_checked"
  /\ phase' = "evaluated"
  /\ UNCHANGED <<overByteCap, headerStatus, overPixelCap, decodeCalled, decodeSucceeded,
                 txRequested, txFormat, txQualityValid, txTargetOverCap, transformEncoded, networkCalls>>

\* Step 5: Optional transformAndRevalidateImage parameter guard (src/browser/transform.js)
RequestTransform ==
  /\ phase = "evaluated"
  /\ ~txRequested
  /\ txRequested' = TRUE
  /\ IF txTargetOverCap \/ (txFormat = "jpeg" /\ ~txQualityValid)
     THEN phase' = "rejected_transform"
     ELSE IF ~overByteCap /\ headerStatus = "ok" /\ ~overPixelCap /\ decodeSucceeded
          THEN phase' = "tx_validated"
          ELSE phase' = "rejected_transform"
  /\ UNCHANGED <<overByteCap, headerStatus, overPixelCap, decodeCalled, decodeSucceeded, dimEvalResult,
                 txFormat, txQualityValid, txTargetOverCap, transformEncoded, networkCalls>>

\* Step 6: Encode via HTML5 Canvas and re-validate locally (src/browser/transform.js)
ExecuteTransformAndRevalidate ==
  /\ phase = "tx_validated"
  /\ transformEncoded' = TRUE
  /\ phase' = "transformed_and_revalidated"
  /\ UNCHANGED <<overByteCap, headerStatus, overPixelCap, decodeCalled, decodeSucceeded, dimEvalResult,
                 txRequested, txFormat, txQualityValid, txTargetOverCap, networkCalls>>

\* Terminal stutter for deadlock-free model checking
Terminated ==
  /\ phase \in {"evaluated", "transformed_and_revalidated", "rejected_transform"}
  /\ UNCHANGED vars

Next ==
  \/ CheckByteCap
  \/ ScanHeader
  \/ PredecodeGateAndDecode
  \/ EvaluateDecoded
  \/ RequestTransform
  \/ ExecuteTransformAndRevalidate
  \/ Terminated

Spec == Init /\ [][Next]_vars /\ WF_vars(CheckByteCap \/ ScanHeader \/ PredecodeGateAndDecode \/ EvaluateDecoded \/ ExecuteTransformAndRevalidate)

\* ---------------- SAFETY INVARIANTS ----------------

NeverDecodeOverByteCap ==
  overByteCap => ~decodeCalled

NeverDecodeOverPixelCap ==
  overPixelCap => ~decodeCalled

NeverDecodeMalformedOrBeyondWindow ==
  (headerStatus \in {"sof_beyond_window", "malformed_header", "non_raster"}) => ~decodeCalled

NeverPassDimensionsWithoutDecode ==
  (~decodeSucceeded) => (dimEvalResult /= "pass")

NeverTransformOutOfRangeQuality ==
  (txFormat = "jpeg" /\ ~txQualityValid) => ~transformEncoded

NeverTransformOverPixelCap ==
  txTargetOverCap => ~transformEncoded

NoNetworkUpload ==
  networkCalls = 0

\* ---------------- LIVENESS PROPERTY ----------------

EventuallyTerminal ==
  <>(phase \in {"evaluated", "transformed_and_revalidated", "rejected_transform"})

=============================================================================
