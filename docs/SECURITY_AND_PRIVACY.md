# Security and Privacy Threat Model — IntakeLens

## Local Processing Architecture

- Selected files are inspected and transformed exclusively in browser memory using standard `File`, `Blob`, `createImageBitmap` / `Image`, and `<canvas>` APIs.
- `index.html` enforces a strict Content-Security-Policy including `connect-src 'none'`, `script-src 'self'`, `object-src 'none'`, and `base-uri 'none'`.
- The bundled fictional profile is imported as a static ES module; no runtime `fetch()`, `XMLHttpRequest`, `WebSocket`, analytics, telemetry, account system, or upload backend exists.
- The local static server (`scripts/serve.mjs`) allows `GET` and `HEAD` only (returning `405 Method Not Allowed` for all other methods) and enforces root-prefix containment against path traversal.

> **Important distinction:** If hosted on a web server, loading the static HTML, JS, and CSS assets requires initial HTTP `GET` requests. The measured privacy property is that **selected user file bytes and transformed outputs are never transmitted over the network**.

## Trust Boundaries and Documented Limits

All user-selected files and imported profile JSON are treated as untrusted inputs:

| Boundary | Control |
|---|---|
| Oversize files | `RESOURCE_LIMITS.MAX_FILE_BYTES` = **25 MiB** (`26,214,400` bytes), enforced before reading any bytes. |
| Pre-decode raster safety | `RESOURCE_LIMITS.SIGNATURE_READ_BYTES` = **64 KiB** (`65,536` bytes). PNG `IHDR` and JPEG `SOF` dimensions must be parsed and verified within this bounded window; if missing, truncated, malformed, or beyond the window, IntakeLens **fails closed before calling `createImageBitmap` or `Image`**. |
| Pixel-bomb images | `RESOURCE_LIMITS.MAX_DECODED_PIXELS` = **25,000,000 px**, enforced on verified header dimensions before browser decode, re-checked after decode, and enforced before Canvas allocation. |
| Spoofed extension/MIME | Format rules evaluate raw byte signatures (`FF D8 FF`, `89 50 4E 47 0D 0A 1A 0A`, `%PDF-`); disagreements are surfaced as warnings. |
| Malicious profile JSON | `MAX_PROFILE_JSON_BYTES` = 256 KiB, `MAX_PROFILE_JSON_DEPTH` = 12, prototype-polluting keys (`__proto__`, `constructor`, `prototype`) rejected, unknown properties rejected. |
| Profile XSS / script injection | Zero `innerHTML`, zero `eval`, zero `Function`, zero expression language; all profile text rendered via `textContent`; source links restricted to `http:`/`https:` with `rel="noopener noreferrer"`. |
| Resource leaks | `ImageBitmap.close()` and `URL.revokeObjectURL()` called in `finally` blocks, on replacement, on transform failure, and on `pagehide`. |

## Security Claim Boundary

This document records concrete implemented controls and observed tests; it is **not** a formal third-party security audit, nor a guarantee against vulnerabilities inside an unpatched browser engine's native image decoders.
