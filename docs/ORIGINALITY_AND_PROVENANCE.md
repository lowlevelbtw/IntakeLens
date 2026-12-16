# Originality, Provenance, and Scope Disclosure

## 1. Original Implementation Verification

IntakeLens (`v0.1.0-rc.3`) is an independently implemented, Apache-2.0-licensed codebase.

- **Tracked source & asset scan:** Every source module (`src/**`), script (`scripts/**`), schema (`schema/**`), test (`tests/**`), and profile (`examples/**`, `profiles/**`) was scanned for vendored libraries, third-party copyright headers, and copied code.
  - Vendored third-party source files: `0`
  - Third-party copyright headers in repository files: `0`
  - Runtime npm dependencies: `0`
  - Dev-only npm packages (locked in `package-lock.json`): `23` (`2` MIT, `21` Apache-2.0), `0` install scripts, `0` non-registry URLs.
- **License Preservation:** This integration archive intentionally omits `LICENSE` so that upstream `lowlevelbtw/IntakeLens` `main`'s Apache-2.0 `LICENSE` (`11,357` bytes, SHA-256 `c71d239df91726fc519c6eb72d318ec65820627232b2f796219e87dcf35d0ab4`) is preserved byte-for-byte during repository integration.

## 2. Test Fixture Provenance

All 6 binary fixtures under `tests/fixtures/` are small, synthetic test files created specifically for deterministic unit and browser E2E testing (containing no personal data, third-party photography, or copyrighted media):

- `tests/fixtures/valid-200x230.jpg` — synthetic valid JPEG (`200x230`)
- `tests/fixtures/valid-400x460.png` — synthetic valid PNG (`400x460`)
- `tests/fixtures/valid-minimal.pdf` — synthetic minimal valid PDF (`%PDF-1.4`)
- `tests/fixtures/corrupt.jpg` — synthetic corrupt JPEG header/body
- `tests/fixtures/pixel-bomb-header.png` — synthetic PNG `IHDR` declaring `10000x10000` (`100 MP`)
- `tests/fixtures/spoofed-png-as-jpg.jpg` — synthetic PNG bytes saved with `.jpg` extension

## 3. Profile Provenance and Honest Status Boundaries

IntakeLens enforces strict honesty about requirement provenance:

| Profile ID | Status | Primary Source | Notes |
| --- | --- | --- | --- |
| `example-fictional-photo` | `fictional` | None (synthetic example) | Clearly labeled as a non-official demonstration fixture. |
| `us-dos-visa-digital-photo` | `community` | [U.S. Department of State — Digital Image Requirements](https://travel.state.gov/content/travel/en/us-visas/visa-information-resources/photos/digital-image-requirements.html) | Encodes mechanical rules (JPEG, `<= 240 KiB`, square `600x600` to `1200x1200`) with explicit `not_checked` transparency for unchecked rules (square 1:1 aspect ratio, 24-bit sRGB color space, <= 20:1 JPEG compression ratio, and visual pose/background/expression). Intentionally `community` (not `verified`) until independent maintainer verification. |

- **Official `verified` profiles shipped in `v0.1.0-rc.3`:** `0`.

## 4. Honest Limitations

- Mechanical validation only: IntakeLens never claims to verify semantic/visual rules such as face framing, background uniformity, lighting, or document authenticity.
- Browser image transformation relies on the host browser's HTML5 Canvas (`canvas.toBlob`), which encodes sRGB raster output and strips EXIF metadata; output is always re-inspected and re-evaluated before display.
- Live hosted GitHub Actions execution on `lowlevelbtw/IntakeLens` requires repository push access and occurs after PR integration.
