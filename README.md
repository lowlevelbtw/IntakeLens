<p align="center">
  <img src="assets/intakelens.svg" alt="IntakeLens logo" width="112">
</p>

<h1 align="center">IntakeLens</h1>

<p align="center"><strong>Verify before you submit.</strong></p>

<p align="center">An open-source toolkit for checking and preparing documents on your own device.</p>

<p align="center"><strong><a href="https://lowlevelbtw.github.io/IntakeLens/">Open IntakeLens</a></strong> &middot; <a href="#run-locally">Run locally</a></p>

<p align="center">
  <a href="https://github.com/lowlevelbtw/IntakeLens/actions/workflows/ci.yml"><img src="https://img.shields.io/github/actions/workflow/status/lowlevelbtw/IntakeLens/ci.yml?branch=main&amp;style=flat-square&amp;label=CI" alt="CI status"></a>
  <a href="LICENSE"><img src="https://img.shields.io/badge/license-Apache--2.0-blue?style=flat-square" alt="Apache 2.0 license"></a>
  <img src="https://img.shields.io/badge/runtime%20dependencies-0-087f75?style=flat-square" alt="Zero runtime dependencies">
  <img src="https://img.shields.io/badge/processing-on%20device-087f75?style=flat-square" alt="On-device processing">
</p>

---

## What is IntakeLens?

A submission portal can reject a perfectly good photograph because its dimensions or file size are wrong. You can often fix the file yourself once you know which requirement it failed.

IntakeLens helps you check a document or photograph against explicit file requirements before submitting it. If an image needs resizing, you can prepare a separate copy and check it again without changing the original.

It combines a browser interface, a reusable JavaScript validation library and source-backed requirement profiles. Every check has an individual result, so you can see what passed, what failed and what could not be checked.

**Your files stay on your device.** No accounts, uploads, analytics or external processing services.

## How it works

| Step | What happens |
| --- | --- |
| 1. Choose a profile | Select a bundled profile or create your own requirements. |
| 2. Select a file | Open a JPEG, PNG or PDF from your device. |
| 3. Check the requirements | Review file format, size and supported image dimensions. |
| 4. Prepare a copy | Resize a supported image locally and validate the result again. |
| 5. Export | Save the new image or download a JSON validation report. |

The original file is never modified.

For example, the [fictional photo profile](examples/fictional-photo-profile.json) asks for a JPEG or PNG from 20 to 50 KiB, exactly 200 × 230 pixels. Select a sample image to see each requirement checked individually. These are made-up demonstration values, not requirements from a real application portal.

## What it can and cannot do

| Capability | Supported |
| --- | --- |
| JPEG and PNG signature, size and dimensions | Yes |
| File extension and MIME mismatch detection | Yes |
| Local JPEG and PNG resizing | Yes |
| PDF signature and size checks | Yes |
| Custom requirement profiles and JSON reports | Yes |
| PDF editing, OCR, page count and encryption checks | No |
| Document authenticity or guaranteed portal acceptance | No |

IntakeLens checks mechanical requirements, not legal eligibility or document authenticity. Rules that cannot be evaluated are reported as such, rather than silently marked as passed.

## Use IntakeLens online

Open the [web application](https://lowlevelbtw.github.io/IntakeLens/) directly in your browser. No installation or account is needed. Choose a profile, select a local file and review the results.

## Run locally

Install Node.js 22, 24 or 26 and clone the repository:

```sh
git clone https://github.com/lowlevelbtw/IntakeLens.git
cd IntakeLens
npm start
```

On the same computer, enter `http://127.0.0.1:4173` in your browser's address bar. This is a local server address, not a public website. No npm installation is required to run the app.

You can also build the static application with `npm run build`. The resulting `dist/` directory can be served by a static web host.

## Requirement profiles

Profiles describe file requirements using a versioned [JSON schema](schemas/profile.schema.json). You can create your own profile or import and export profiles as JSON.

The bundled registry contains a fictional demonstration profile and a community profile based on U.S. Department of State digital visa photo requirements. The community profile has primary-source references, but has not received independent maintainer verification. There are currently no verified profiles.

Imported profiles are treated as unverified. Always consult the original application instructions, especially for requirements the software cannot check.

See [Contributing](CONTRIBUTING.md) to learn how profiles are reviewed and maintained.

## Privacy and security

Files and transformed images are processed locally in browser memory. The application has no upload backend, third-party scripts or telemetry.

The browser adapter checks file size and image dimensions before decoding, with conservative limits of 25 MiB per file and 25 million decoded pixels. A bounded header scan rejects unsafe or unrecognized image dimensions before decode.

For a detailed explanation of the security boundary and known limitations, see [Security and privacy](docs/SECURITY_AND_PRIVACY.md).

## For developers

The core is framework-independent ESM JavaScript with TypeScript declarations, zero runtime dependencies and no DOM imports. The browser adapter adds local file inspection and image transformation.

```js
import { parseProfileJson, evaluateRequirement } from './src/index.js';
```

See [the core API](src/index.d.ts), [browser API](src/browser/index.d.ts) and [example profile](examples/fictional-photo-profile.json).

Run the development checks:

```sh
npm ci
npm run typecheck
npm run check:all
npm run test:browser
```

The browser checks require a supported Chromium binary. The [CI workflow](.github/workflows/ci.yml) documents the tested environment. The npm package is not currently distributed through the npm registry.

## Tests and verification

GitHub Actions checks Node.js 22, 24 and 26, TypeScript declarations, registry validation, schema parity, automated regression tests and the built browser application.

For source integrity, see the [current file checksums](SHA256SUMS). The [previous checksum snapshot](evidence/historical/source-manifest-before-readme-refresh.sha256) remains available for comparison.

See the [live CI results](https://github.com/lowlevelbtw/IntakeLens/actions) and [formal verification report](formal/FORMAL_VERIFICATION_REPORT.md). Model-checking evidence describes the specifications and their assumptions; it does not constitute proof of the entire implementation.

## Repository layout

```text
IntakeLens/
  src/        Core, browser adapter and interface
  registry/   Requirement profiles
  schemas/    Profile schema
  examples/   Example profiles
  tests/      Automated checks and fixtures
  formal/     Formal specifications and evidence
  scripts/    Build and verification tools
  docs/       Technical documentation
```

## Contributing

Bug reports, source-backed profiles and focused pull requests are welcome. Read [CONTRIBUTING.md](CONTRIBUTING.md) before contributing. For security concerns, see [SECURITY.md](SECURITY.md). Never include real personal documents in public issues.

## License

Licensed under the [Apache License 2.0](LICENSE). See [third-party notices](THIRD_PARTY_NOTICES.md) for attribution.
