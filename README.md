# IntakeLens

> An open-source toolkit that helps you check document requirements, validate files, and prepare them for submission. Built around primary-source references, transparent rules, and privacy-first local processing.

**Verify before you submit.**  
**Version:** `0.1.0-rc.3` (preview release candidate — the bundled registry contains one fictional fixture and one primary-source community profile; no profiles have verified status; see [Registry Status](#requirement-profiles-and-lifecycle)).

## What Works Today

- **Versioned Profile Schema (`schemas/profile.schema.json`):** Draft 2020-12 JSON Schema (`schemaVersion: "1.0"`) with strict key rejection, numeric/dimension consistency checks, and provenance metadata.
- **Framework-Independent Core (`src/index.js`, `src/index.d.ts`):** Pure ES modules with zero runtime dependencies and zero DOM imports. Detects JPEG, PNG, and PDF from raw header bytes, surfaces extension/MIME mismatches, evaluates inclusive exact byte bounds and raster dimensions, and produces per-rule `pass`, `fail`, `warning`, and `not_checked` results.
- **Fail-Closed Browser Adapter (`src/browser/`):** Enforces conservative byte-size (25 MiB) and pixel-area (25 MP) caps *before* browser decoding. If JPEG SOF or PNG IHDR dimensions cannot be verified inside the bounded 64 KiB scan window, browser decoding is skipped safely.
- **Local Image Transformation:** Creates a separate resized JPEG or PNG copy (`contain`, `cover`, or `stretch`) in browser memory without mutating the original file, then re-runs the same inspection and core validator before offering download.
- **Accessible Static Browser App (`index.html`, `src/app/`):** Select bundled profiles, create custom local profiles, import/export profile JSON, inspect local files, view per-rule results, and export validation reports as JSON.

## Supported Formats and PDF Limitations

- **JPEG and PNG:** Raw byte signature detection, inclusive byte-size checks, bounded pre-decode header verification, browser-native pixel dimension checks, and optional local resizing to a separate output file.
- **PDF:** Raw byte signature (`%PDF-`) and inclusive byte-size checks **only**. Page count, embedded text, OCR, form fields, PDF/A compliance, encryption status, and PDF editing/compression are not implemented.
- **Unknown, corrupt, truncated, or unsafe-header files:** Never return `pass` for checks that cannot be evaluated.

> **Mechanical checks only:** A passing IntakeLens report confirms only the mechanical rules encoded in the active profile. It does **not** guarantee portal acceptance, document authenticity, legal eligibility, or semantic correctness.

## Privacy and Local Processing

- Selected files and transformed images remain in browser memory and are **never uploaded** to an IntakeLens server or third-party service.
- `index.html` sets a strict Content-Security-Policy with `connect-src 'none'`, `script-src 'self'`, `object-src 'none'`, and `base-uri 'none'`.
- No accounts, login, analytics, telemetry, tracking cookies, third-party scripts, remote fonts, or upload backend exist.
- **Hosting distinction:** If served from a static web host, loading the initial HTML, JS, and CSS assets requires ordinary HTTP `GET` requests. The measured privacy boundary is that selected user file bytes and transformed outputs are never transmitted over the network.

## Prerequisites and Commands

Requires **Node.js 22, 24, or 26 LTS** (`^22.0.0 || ^24.0.0 || ^26.0.0`; Node 18 and 20 are EOL). Runtime dependencies are **zero**; TypeScript and `@types/node` are development-only dependencies for `npm run typecheck`.

```bash
# Install development dependencies strictly from package-lock.json
npm ci

# Typecheck source, scripts, and tests (strict + checkJs)
npm run typecheck

# Validate requirement profile registry and examples
npm run validate:registry

# Run unit, integration, and fail-closed security regression tests
npm test

# Build static production bundle into dist/
npm run build

# Run registry validation, unit/security tests, and static build
npm run check:all

# Serve the static browser app locally (default http://127.0.0.1:4173)
npm start

# Run headless Chromium E2E against the built dist/ artifact (run npm run build first)
npm run test:browser

# Run the full local verification pipeline (typecheck + registry + tests + build + dist/ browser E2E)
npm run verify
```

## Using the Core Without UI

```js
import {
  parseProfileJson,
  detectSignature,
  formatFromExtension,
  formatFromMime,
  evaluateRequirement,
} from './src/index.js';

const parsed = parseProfileJson(profileJsonString);
if (!parsed.ok || !parsed.profile) {
  throw new Error(parsed.errors.map((e) => `${e.path}: ${e.message}`).join('; '));
}

const sig = detectSignature(headerBytes);
const report = evaluateRequirement(parsed.profile, 'photo-main', {
  name: 'photo.jpg',
  size: fileBytes.byteLength,
  declaredMime: 'image/jpeg',
  detectedFormat: sig.detectedFormat,
  extensionFormat: formatFromExtension('photo.jpg'),
  mimeFormat: formatFromMime('image/jpeg'),
  width: 200,
  height: 230,
});

console.log(report.summary, report.results);
```

## Requirement Profiles and Lifecycle

Every profile declares one of six explicit lifecycle statuses:

| Status | Meaning |
|---|---|
| `fictional` | Synthetic test fixture only; `sources` must be empty; never official. |
| `custom` | Locally created or imported by the user; unverified and never published automatically. Imported JSON profiles are always downgraded to `custom`/`unverified` so unsigned files cannot forge a `verified` badge. |
| `community` | Contributed with primary-source metadata, pending independent maintainer verification. |
| `verified` | Every represented mechanical field was checked against current primary-source evidence by a recorded reviewer on a recorded date. Does not imply authority endorsement. |
| `expired` | Known validity window ended or superseded by a newer official source. |
| `withdrawn` | Removed from recommendation due to error, conflict, or source withdrawal. |

**Current registry status (preview limitation):** This candidate includes **1 `fictional`** fixture (`registry/profiles/example-fictional-photo.json`), **1 primary-source `community`** profile (`registry/profiles/us-dos-visa-digital-photo.json`, pending independent maintainer verification), and **0 `verified`** profiles. IntakeLens will never fabricate official presets or populate requirements from search snippets or secondary blogs. See [`CONTRIBUTING.md`](CONTRIBUTING.md) for how to submit a primary-source-backed `community` profile.

## Security Limits and Known Limitations

- `MAX_FILE_BYTES`: **25 MiB** (`26,214,400` bytes), enforced before reading bytes.
- `MAX_DECODED_PIXELS`: **25,000,000 px** (e.g., `5000 x 5000`), enforced before browser decode and before Canvas allocation.
- `SIGNATURE_READ_BYTES`: **64 KiB** (`65,536` bytes) bounded pre-decode header scan window; JPEGs whose SOF marker appears past 64 KiB of metadata fail closed before decode with an actionable message.
- `MAX_PROFILE_JSON_BYTES`: **256 KiB**; `MAX_PROFILE_JSON_DEPTH`: **12**.
- See [`docs/SECURITY_AND_PRIVACY.md`](docs/SECURITY_AND_PRIVACY.md) and [`docs/RELEASE_READINESS.md`](docs/RELEASE_READINESS.md) for threat-model details and verification boundaries.

## License

Licensed under the **Apache License 2.0** (matching the `LICENSE` file in `lowlevelbtw/IntakeLens`).
