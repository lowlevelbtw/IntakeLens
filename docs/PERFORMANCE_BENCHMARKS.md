# Performance Benchmarks

## Methodology

- **Harness:** Pure Node.js `performance.now()` microbenchmark loop running directly against the unbundled ES modules in `src/`.
- **Environment:** Linux `6.12.105+` x86_64, Node.js `v22.23.5` (official LTS binary).
- **Warmup:** `200` iterations per operation prior to timing.
- **Measurement:** `5,000` iterations for signature detection and requirement evaluation; `2,000` iterations for JSON profile parsing + full schema validation.
- **Inputs:** Repository fixtures under `tests/fixtures/` and `registry/profiles/us-dos-visa-digital-photo.json`.

## Measured Results (Node `v22.23.5`)

| Operation | Input | Mean Latency (µs/op) | Throughput (ops/sec) |
| --- | --- | ---: | ---: |
| `detectSignature()` | `valid-200x230.jpg` | `3.13 µs` | `319,019` |
| `detectSignature()` | `valid-400x460.png` | `0.68 µs` | `1,475,623` |
| `detectSignature()` | `pixel-bomb-header.png` | `1.06 µs` | `941,631` |
| `detectSignature()` | `valid-minimal.pdf` | `0.20 µs` | `5,080,493` |
| `parseProfileJson()` | `us-dos-visa-digital-photo.json` | `54.32 µs` | `18,408` |
| `evaluateRequirement()` | `us-dos-visa-digital-photo` | `2.76 µs` | `361,693` |

## Key Takeaways

- **Sub-4 µs pre-decode defense:** Magic-byte and container header parsing (including pixel-bomb rejection on `100 MP` PNG `IHDR`) completes in `0.20–3.13 µs` before any browser image decoder is invoked.
- **Sub-60 µs untrusted profile validation:** Full JSON parsing, prototype-pollution key scanning, and structural validation of a real-world profile completes in `~54 µs`.
- **Single-digit microsecond rule evaluation:** Requirement evaluation completes in `~2.8 µs`, keeping interactive browser UI feedback effectively instantaneous.

## Reproducing Locally

```bash
node --input-type=module -e "
import fs from 'node:fs';
import { performance } from 'node:perf_hooks';
import { detectSignature, parseProfileJson, evaluateRequirement } from './src/index.js';

const jpg = fs.readFileSync('tests/fixtures/valid-200x230.jpg');
const png = fs.readFileSync('tests/fixtures/valid-400x460.png');
const bomb = fs.readFileSync('tests/fixtures/pixel-bomb-header.png');
const pdf = fs.readFileSync('tests/fixtures/valid-minimal.pdf');
const rawProfile = fs.readFileSync('registry/profiles/us-dos-visa-digital-photo.json', 'utf8');
const profile = parseProfileJson(rawProfile).profile;
const sample = { name: 'photo.jpg', size: 120000, declaredMime: 'image/jpeg', detectedFormat: 'jpeg', extensionFormat: 'jpeg', mimeFormat: 'jpeg', width: 600, height: 600 };

function bench(label, n, fn) {
  for (let i = 0; i < 200; i++) fn();
  const t0 = performance.now();
  for (let i = 0; i < n; i++) fn();
  const ms = performance.now() - t0;
  console.log(label, ((ms * 1000) / n).toFixed(2) + ' us/op', Math.round((n * 1000) / ms) + ' ops/s');
}
bench('detectSignature(jpg)', 5000, () => detectSignature(jpg));
bench('detectSignature(png)', 5000, () => detectSignature(png));
bench('detectSignature(bomb)', 5000, () => detectSignature(bomb));
bench('detectSignature(pdf)', 5000, () => detectSignature(pdf));
bench('parseProfileJson', 2000, () => parseProfileJson(rawProfile));
bench('evaluateRequirement', 5000, () => evaluateRequirement(profile, 'visa-digital-photo', sample));
"
```
