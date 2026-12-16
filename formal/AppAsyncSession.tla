-------------------------- MODULE AppAsyncSession --------------------------
(*
 * Formal TLA+ Specification of IntakeLens Browser UI Async Concurrency,
 * Sequence-Guard Synchronization, and Blob-URL Lifecycle (src/app/app.js).
 *
 * Models arbitrary out-of-order completion of async inspectLocalFile() and
 * transformAndRevalidateImage() calls interleaved with rapid file selection,
 * file clearing, transform errors, and pagehide cleanup.
 *)

EXTENDS Naturals, FiniteSets

CONSTANTS
  MAX_SEQ,    \* Bounded max sequence number for finite state-space exploration
  FILES       \* Finite set of distinct file IDs (e.g., {1, 2})

VARIABLES
  selectedFile,        \* 0 (none) or element of FILES
  inspectionSeq,       \* Nat: monotonic inspectionSequence in src/app/app.js
  transformSeq,        \* Nat: monotonic transformSequence in src/app/app.js
  inFlightInspects,    \* Subset of [seq: 1..MAX_SEQ, file: FILES]
  inFlightTransforms,  \* Subset of [txSeq: 1..MAX_SEQ, inspSeq: 1..MAX_SEQ]
  renderedInspSeq,     \* 0 or inspectionSeq that produced current rendered report
  activeOutputUrlId,   \* 0 (none) or positive blob URL ID
  activeOutputInspSeq, \* 0 or inspectionSeq associated with activeOutputUrlId
  nextBlobId,          \* Nat: monotonic allocator for URL.createObjectURL
  liveBlobUrls,        \* Set of unrevoked blob URL IDs
  pageHidden           \* BOOLEAN: TRUE after window pagehide event

vars == <<
  selectedFile, inspectionSeq, transformSeq,
  inFlightInspects, inFlightTransforms,
  renderedInspSeq, activeOutputUrlId, activeOutputInspSeq,
  nextBlobId, liveBlobUrls, pageHidden
>>

SeqRange == 0..MAX_SEQ
PosSeq   == 1..MAX_SEQ

TypeOK ==
  /\ selectedFile \in ({0} \cup FILES)
  /\ inspectionSeq \in SeqRange
  /\ transformSeq \in SeqRange
  /\ inFlightInspects \subseteq [seq: PosSeq, file: FILES]
  /\ inFlightTransforms \subseteq [txSeq: PosSeq, inspSeq: PosSeq]
  /\ renderedInspSeq \in SeqRange
  /\ activeOutputUrlId \in Nat
  /\ activeOutputInspSeq \in SeqRange
  /\ nextBlobId \in Nat
  /\ liveBlobUrls \subseteq Nat
  /\ pageHidden \in BOOLEAN

Init ==
  /\ selectedFile = 0
  /\ inspectionSeq = 0
  /\ transformSeq = 0
  /\ inFlightInspects = {}
  /\ inFlightTransforms = {}
  /\ renderedInspSeq = 0
  /\ activeOutputUrlId = 0
  /\ activeOutputInspSeq = 0
  /\ nextBlobId = 1
  /\ liveBlobUrls = {}
  /\ pageHidden = FALSE

\* User selects or drops a file -> triggers runInspectionAndReport()
SelectFile ==
  /\ ~pageHidden
  /\ inspectionSeq < MAX_SEQ
  /\ \E f \in FILES:
       /\ selectedFile' = f
       /\ inspectionSeq' = inspectionSeq + 1
       /\ inFlightInspects' = inFlightInspects \cup {[seq |-> inspectionSeq + 1, file |-> f]}
       \* revokeActiveOutputUrl() called synchronously at start of runInspectionAndReport()
       /\ liveBlobUrls' = liveBlobUrls \ {activeOutputUrlId}
       /\ activeOutputUrlId' = 0
       /\ activeOutputInspSeq' = 0
  /\ UNCHANGED <<transformSeq, inFlightTransforms, renderedInspSeq, nextBlobId, pageHidden>>

\* Async inspectLocalFile() resolves (possibly out of order!)
CompleteInspect ==
  /\ ~pageHidden
  /\ \E req \in inFlightInspects:
       /\ inFlightInspects' = inFlightInspects \ {req}
       /\ IF req.seq = inspectionSeq
          THEN renderedInspSeq' = req.seq
          ELSE renderedInspSeq' = renderedInspSeq
  /\ UNCHANGED <<selectedFile, inspectionSeq, transformSeq, inFlightTransforms,
                 activeOutputUrlId, activeOutputInspSeq, nextBlobId, liveBlobUrls, pageHidden>>

\* User submits transformForm -> starts async transformAndRevalidateImage()
StartTransform ==
  /\ ~pageHidden
  /\ selectedFile /= 0
  /\ inspectionSeq > 0
  /\ transformSeq < MAX_SEQ
  /\ transformSeq' = transformSeq + 1
  /\ inFlightTransforms' = inFlightTransforms \cup {[txSeq |-> transformSeq + 1, inspSeq |-> inspectionSeq]}
  /\ UNCHANGED <<selectedFile, inspectionSeq, inFlightInspects, renderedInspSeq,
                 activeOutputUrlId, activeOutputInspSeq, nextBlobId, liveBlobUrls, pageHidden>>

\* Async transformAndRevalidateImage() resolves (possibly out of order!)
CompleteTransform ==
  /\ ~pageHidden
  /\ \E req \in inFlightTransforms:
       /\ inFlightTransforms' = inFlightTransforms \ {req}
       /\ IF req.txSeq = transformSeq /\ req.inspSeq = inspectionSeq
          THEN \* revokeActiveOutputUrl() then URL.createObjectURL()
               /\ liveBlobUrls' = (liveBlobUrls \ {activeOutputUrlId}) \cup {nextBlobId}
               /\ activeOutputUrlId' = nextBlobId
               /\ activeOutputInspSeq' = req.inspSeq
               /\ nextBlobId' = nextBlobId + 1
          ELSE \* Stale transform discarded cleanly without allocating/leaking a blob URL
               /\ UNCHANGED <<liveBlobUrls, activeOutputUrlId, activeOutputInspSeq, nextBlobId>>
  /\ UNCHANGED <<selectedFile, inspectionSeq, transformSeq, inFlightInspects, renderedInspSeq, pageHidden>>

\* Async transformAndRevalidateImage() throws an error
FailTransform ==
  /\ ~pageHidden
  /\ \E req \in inFlightTransforms:
       /\ inFlightTransforms' = inFlightTransforms \ {req}
       /\ IF req.txSeq = transformSeq /\ req.inspSeq = inspectionSeq
          THEN /\ liveBlobUrls' = liveBlobUrls \ {activeOutputUrlId}
               /\ activeOutputUrlId' = 0
               /\ activeOutputInspSeq' = 0
          ELSE UNCHANGED <<liveBlobUrls, activeOutputUrlId, activeOutputInspSeq>>
  /\ UNCHANGED <<selectedFile, inspectionSeq, transformSeq, inFlightInspects, renderedInspSeq, nextBlobId, pageHidden>>

\* User clears file input
ClearFile ==
  /\ ~pageHidden
  /\ selectedFile /= 0
  /\ inspectionSeq < MAX_SEQ
  /\ selectedFile' = 0
  /\ inspectionSeq' = inspectionSeq + 1
  /\ liveBlobUrls' = liveBlobUrls \ {activeOutputUrlId}
  /\ activeOutputUrlId' = 0
  /\ activeOutputInspSeq' = 0
  /\ UNCHANGED <<transformSeq, inFlightInspects, inFlightTransforms, renderedInspSeq, nextBlobId, pageHidden>>

\* Browser fires pagehide -> revokeActiveOutputUrl()
PageHide ==
  /\ ~pageHidden
  /\ pageHidden' = TRUE
  /\ liveBlobUrls' = liveBlobUrls \ {activeOutputUrlId}
  /\ activeOutputUrlId' = 0
  /\ activeOutputInspSeq' = 0
  /\ UNCHANGED <<selectedFile, inspectionSeq, transformSeq, inFlightInspects, inFlightTransforms, renderedInspSeq, nextBlobId>>

\* Terminal stutter after pagehide
StutterHidden ==
  /\ pageHidden
  /\ UNCHANGED vars

Next ==
  \/ SelectFile
  \/ CompleteInspect
  \/ StartTransform
  \/ CompleteTransform
  \/ FailTransform
  \/ ClearFile
  \/ PageHide
  \/ StutterHidden

Spec == Init /\ [][Next]_vars

\* ---------------- SAFETY INVARIANTS ----------------

\* Zero blob-URL leaks: at most 1 unrevoked object URL exists at any instant
AtMostOneLiveBlobUrl ==
  Cardinality(liveBlobUrls) <= 1

\* Active output URL is always in liveBlobUrls (no dangling revoked URL)
ActiveUrlAlwaysLive ==
  (activeOutputUrlId /= 0) => (activeOutputUrlId \in liveBlobUrls)

\* Rendered inspection never jumps ahead of current inspectionSeq
NeverRenderFutureInspection ==
  renderedInspSeq <= inspectionSeq

\* Active transform output ALWAYS belongs to the current inspectionSeq (never stale)
NeverCommitStaleTransform ==
  (activeOutputUrlId /= 0) => (activeOutputInspSeq = inspectionSeq)

\* Zero leaked blob URLs after pagehide
CleanOnPageHide ==
  pageHidden => (liveBlobUrls = {} /\ activeOutputUrlId = 0)


\* No active output or leaked blob URL after user clears the selected file
NoActiveOutputWhenFileCleared ==
  (selectedFile = 0) => (activeOutputUrlId = 0 /\ liveBlobUrls = {})

=============================================================================
