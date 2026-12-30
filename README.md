<p align="center">
  <img src="assets/intakelens.svg" alt="IntakeLens logo" width="84">
</p>

<h1 align="center">IntakeLens</h1>

<p align="center">Check a document's format, size and dimensions before submitting it.</p>
<p align="center"><strong><a href="https://lowlevelbtw.github.io/IntakeLens/">Open IntakeLens</a></strong> · <a href="#run-locally">Run locally</a> · <a href="#for-developers">API</a></p>

<p align="center">
  <a href="https://github.com/lowlevelbtw/IntakeLens/actions/workflows/ci.yml"><img alt="CI" src="https://github.com/lowlevelbtw/IntakeLens/actions/workflows/ci.yml/badge.svg?branch=main"></a>
  <a href="LICENSE"><img alt="Apache 2.0 license" src="https://img.shields.io/badge/license-Apache%202.0-087f75"></a>
</p>

Choose a requirement profile, select a local JPEG, PNG or PDF, and see which
checks passed or failed. Supported images can be resized into a separate copy
and checked again. Files are processed on your device, with no account,
uploads or telemetry.

## How it works

1. [Open IntakeLens](https://lowlevelbtw.github.io/IntakeLens/).
2. Choose a requirement profile.
3. Select your file and check the results.
4. Resize a supported image if needed.

Your original file stays unchanged.

## Supported files

| Format | Checks |
| --- | --- |
| JPEG / PNG | Format, size, dimensions; resize |
| PDF | Format and size |

Profiles may be unverified. Always check the application's own requirements. IntakeLens cannot guarantee acceptance or verify document authenticity.

## Run locally

Install Node.js 22, 24 or 26.

```sh
git clone https://github.com/lowlevelbtw/IntakeLens.git
cd IntakeLens
npm start
```

Open `http://127.0.0.1:4173`.

## For developers

```js
import { parseProfileJson, evaluateRequirement } from './src/index.js';
```

[Usage and development](docs/USAGE.md) · [Core API](src/index.d.ts) · [Profile schema](schemas/profile.schema.json)

## Learn more

- [Privacy and security](docs/SECURITY_AND_PRIVACY.md)
- [Contributing](CONTRIBUTING.md)
- [Test results](https://github.com/lowlevelbtw/IntakeLens/actions)

[Apache 2.0 License](LICENSE).
