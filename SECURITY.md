# Security Policy

## Scope and Security Model

**IntakeLens** (`v0.1.0-rc.3`) is a browser-local, zero-runtime-dependency toolkit for inspecting and validating local files against structured requirement profiles.

### Core Security Invariants

1. **Local-Only Execution (Zero Network Upload):** Application runtime code under `src/` makes zero network requests (`fetch`, `XMLHttpRequest`, `navigator.sendBeacon`, WebSockets). Verified statically by unit tests and dynamically by headless Chromium E2E (`0` non-blob network requests during inspection and transformation).
2. **Pre-Decode Resource & Signature Guards:** Before invoking any browser image decoder (`createImageBitmap` or `Image`), IntakeLens validates:
   - File byte size against `RESOURCE_LIMITS.MAX_FILE_BYTES` (`25 MiB`).
   - Binary magic bytes and container headers (`JPEG` SOI/SOF within bounded `64 KiB` scan window, `PNG` signature + 13-byte `IHDR`, `PDF` `%PDF-` header).
   - Decoded pixel budget against `RESOURCE_LIMITS.MAX_DECODED_PIXELS` (`25,000,000` px) to prevent decompression / pixel-bomb DoS.
   - Fail-closed rejection of malformed headers, `SOF` beyond scan window, zero/negative dimensions, and out-of-range JPEG quality (`< 0.10` or `> 1.00`).
3. **Untrusted Profile Hardening:** Imported JSON profiles are bounded (`MAX_PROFILE_JSON_BYTES = 262,144`), parsed with prototype-pollution key rejection (`__proto__`, `constructor`, `prototype`), validated against `schema/requirement-profile.schema.json`, restricted to safe `https:`/`http:` URLs without embedded credentials, and automatically downgraded to `status: "custom"` / `verificationStatus: "unverified"` via `sanitizeImportedProfile()`.
4. **XSS & Static Server Hardening:** DOM rendering uses `textContent`, `createElement`, and `replaceChildren` exclusively (zero `innerHTML`, `eval`, or `new Function`). The local development server (`scripts/serve.mjs`) binds to loopback, restricts methods to `GET`/`HEAD`, rejects path traversal, malformed percent-encoding, null bytes, and dotfiles, and emits `X-Frame-Options: DENY` and `Content-Security-Policy` headers.
5. **Supply-Chain Hygiene:** Zero runtime dependencies. Dev-only dependencies are pinned in `package-lock.json` (`lockfileVersion: 3`) with `0` install scripts and `0` `npm audit` vulnerabilities. CI workflows in `.github/workflows/ci.yml` pin all GitHub Actions to verified, signed 40-character commit SHAs.

## Supported Versions

| Version | Supported |
| --- | --- |
| `0.1.0-rc.3` (pre-release) | Yes (current release candidate) |

## Reporting a Vulnerability

Please **do not** open a public GitHub issue for security vulnerabilities.

1. Use GitHub's **Private Vulnerability Reporting** ("Report a vulnerability" under the repository's **Security** tab at `https://github.com/lowlevelbtw/IntakeLens/security/advisories/new`), or contact the repository maintainer privately via GitHub.
2. Include:
   - Affected file(s), function(s), or schema rule(s)
   - Reproduction steps or minimal proof-of-concept fixture/JSON
   - Observed impact and expected fail-closed behavior
3. We aim to acknowledge reports within 72 hours and provide a remediation plan or coordinated disclosure timeline after reproduction.

## Out-of-Scope / Known Non-Goals

- Semantic / visual inspection of photo content (e.g., face detection, background color, glasses, expression) is explicitly out of scope; IntakeLens performs mechanical checks only and reports subjective requirements as `not_checked`.
- PDF structural sanitization or rendering is not performed; PDF inspection checks byte signature and file size only.
