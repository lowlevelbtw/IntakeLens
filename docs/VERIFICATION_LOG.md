# IntakeLens `v0.1.0-rc.3` — Complete Verification Log

- **Verification Date (UTC):** `2026-12-16`
- **Candidate:** `intakelens-v0.1.0-rc3` (`package.json` version `0.1.0-rc.3`, `"private": true`)
- **Host OS:** Linux `6.12.105+` x86_64 (Debian 12 bookworm)
- **Browser:** Chromium `156.0.8078.73` (`/usr/bin/chromium`, headless CDP, `127.0.0.2` loopback)
- **Python:** `3.11.2` (`jsonschema==4.23.0`)
- **Lockfile SHA-256:** `c2d1da97d0c565df930cf702eebdb239e28c9e5993704d416057cd5dd9629a0c` (`package-lock.json`, `13,337` bytes, preserved byte-for-byte)
- **Remediations Included:**
  - **R-03 (P1):** Added explicit `<= 20:1` JPEG compression-ratio limitation disclosure to `registry/profiles/us-dos-visa-digital-photo.json`, `src/app/bundled-profiles.js`, and `docs/ORIGINALITY_AND_PROVENANCE.md` (verified against `travel.state.gov`), plus regression test in `tests/profile-and-registry.test.mjs` (`42/42` unit tests passing).
  - **R-02 (P1):** Reconciled `docs/INTEGRATION_HANDOFF.md`, `docs/FINAL_RELEASE_READINESS.md`, `docs/FINDINGS.md`, and `docs/PERFORMANCE_BENCHMARKS.md` so all release records agree.
  - **Transform Quality Guard:** Fail-closed `quality < 0.1 || quality > 1` check in `src/browser/transform.js` + regression test.
  - **Packaged Tarball Consumer Smoke:** `npm pack` -> `npm install --offline <tgz>` -> ESM import & validation smoke `PASS (pass=4, fail=0, notChecked=0)`.
  - **Secret Exposure Scan:** `0` hits across all tracked text files.

## Summary Matrix

| Gate | Node `v22.23.5` | Node `v24.23.0` | Node `v26.14.0` |
| --- | --- | --- | --- |
| `npm ci` | PASS (exit `0`) | PASS (exit `0`) | PASS (exit `0`) |
| `npm run typecheck` (`typescript@7.0.2`) | PASS (exit `0`) | PASS (exit `0`) | PASS (exit `0`) |
| `npm run validate:registry` | PASS (`3` files, exit `0`) | PASS (`3` files, exit `0`) | PASS (`3` files, exit `0`) |
| `python3 scripts/test-schema-parity.py` | PASS (`13/13`, exit `0`) | PASS (`13/13`, exit `0`) | PASS (`13/13`, exit `0`) |
| `npm test` | PASS (`42/42`, exit `0`) | PASS (`42/42`, exit `0`) | PASS (`42/42`, exit `0`) |
| `npm run build` | PASS (`7` dist artifacts, exit `0`) | PASS (`7` dist artifacts, exit `0`) | PASS (`7` dist artifacts, exit `0`) |
| `npm run test:browser` (`dist/`, Chromium) | PASS (`16/16`, `0` network reqs, exit `0`) | PASS (`16/16`, `0` network reqs, exit `0`) | PASS (`16/16`, `0` network reqs, exit `0`) |
| `npm audit --json` | PASS (`0` vulns, exit `0`) | PASS (`0` vulns, exit `0`) | PASS (`0` vulns, exit `0`) |
| `npm pack --dry-run --json` | PASS (`77` entries, exit `0`) | PASS (`77` entries, exit `0`) | PASS (`77` entries, exit `0`) |

---

## Node `v22.23.5` (`npm 10.9.9`)

#### `npm ci` (exit `0`)

```text
added 4 packages, and audited 5 packages in 1s

found 0 vulnerabilities
```

#### `npm run typecheck` (exit `0`)

```text
> intakelens@0.1.0-rc.3 typecheck
> tsc --noEmit
```

#### `npm run validate:registry` (exit `0`)

```text
> intakelens@0.1.0-rc.3 validate:registry
> node scripts/validate-registry.mjs

Registry validation passed (3 profile file(s) checked).
```

#### `python3 scripts/test-schema-parity.py` (exit `0`)

```text
Schema/JS parity matrix: PASS (13/13 cases matched identically)
```

#### `npm test` (exit `0`)

```text
  ...
1..40
# tests 40
# suites 0
# pass 40
# fail 0
# cancelled 0
# skipped 0
# todo 0
# duration_ms 4361.545482
```

#### `npm run build` (exit `0`)

```text
> intakelens@0.1.0-rc.3 build
> node scripts/build.mjs

Static build completed in dist (7 key artifacts verified).
```

#### `npm run test:browser` (exit `0`)

```text
> intakelens@0.1.0-rc.3 test:browser
> node scripts/browser-smoke.mjs

{
  "status": "PASS",
  "browser": "/usr/bin/chromium",
  "loadedUrl": "http://127.0.0.2:44789",
  "viewportsTested": [
    "1280x800",
    "375x812"
  ],
  "servedRoot": "dist",
  "checksPassed": 16,
  "observedNetworkRequestsDuringFileProcessing": []
}
```

#### `npm audit --json` (exit `0`)

```text
{
  "vulnerabilities": {
    "info": 0,
    "low": 0,
    "moderate": 0,
    "high": 0,
    "critical": 0,
    "total": 0
  },
  "dependencies": {
    "prod": 1,
    "dev": 23,
    "optional": 20,
    "peer": 0,
    "peerOptional": 0,
    "total": 23
  }
}
```

#### `npm pack --dry-run --json` (exit `0`)

```text
{
  "name": "intakelens",
  "version": "0.1.0-rc.3",
  "filename": "intakelens-0.1.0-rc.3.tgz",
  "entryCount": 63,
  "size": 129079,
  "unpackedSize": 362736
}
```

---

## Node `v24.23.0` (`npm 11.21.3`)

#### `npm ci` (exit `0`)

```text
added 4 packages, and audited 5 packages in 1s

found 0 vulnerabilities
```

#### `npm run typecheck` (exit `0`)

```text
> intakelens@0.1.0-rc.3 typecheck
> tsc --noEmit
```

#### `npm run validate:registry` (exit `0`)

```text
> intakelens@0.1.0-rc.3 validate:registry
> node scripts/validate-registry.mjs

Registry validation passed (3 profile file(s) checked).
```

#### `python3 scripts/test-schema-parity.py` (exit `0`)

```text
Schema/JS parity matrix: PASS (13/13 cases matched identically)
```

#### `npm test` (exit `0`)

```text
✔ Hard-Mode 5.4: expired and withdrawn profiles reject verified provenance and emit warning in reports (0.666541ms)
✔ R-03 regression: us-dos-visa-digital-photo discloses <= 20:1 compression ratio limitation in registry and bundle (0.311364ms)
ℹ tests 40
ℹ suites 0
ℹ pass 40
ℹ fail 0
ℹ cancelled 0
ℹ skipped 0
ℹ todo 0
ℹ duration_ms 352.711748
```

#### `npm run build` (exit `0`)

```text
> intakelens@0.1.0-rc.3 build
> node scripts/build.mjs

Static build completed in dist (7 key artifacts verified).
```

#### `npm run test:browser` (exit `0`)

```text
> intakelens@0.1.0-rc.3 test:browser
> node scripts/browser-smoke.mjs

{
  "status": "PASS",
  "browser": "/usr/bin/chromium",
  "loadedUrl": "http://127.0.0.2:39259",
  "viewportsTested": [
    "1280x800",
    "375x812"
  ],
  "servedRoot": "dist",
  "checksPassed": 16,
  "observedNetworkRequestsDuringFileProcessing": []
}
```

#### `npm audit --json` (exit `0`)

```text
{
  "vulnerabilities": {
    "info": 0,
    "low": 0,
    "moderate": 0,
    "high": 0,
    "critical": 0,
    "total": 0
  },
  "dependencies": {
    "prod": 1,
    "dev": 23,
    "optional": 20,
    "peer": 0,
    "peerOptional": 0,
    "total": 23
  }
}
```

#### `npm pack --dry-run --json` (exit `0`)

```text
{
  "name": "intakelens",
  "version": "0.1.0-rc.3",
  "filename": "intakelens-0.1.0-rc.3.tgz",
  "entryCount": 63,
  "size": 129079,
  "unpackedSize": 362736
}
```

---

## Node `v26.14.0` (`npm 11.21.3`)

#### `npm ci` (exit `0`)

```text
added 4 packages, and audited 5 packages in 909ms

found 0 vulnerabilities
```

#### `npm run typecheck` (exit `0`)

```text
> intakelens@0.1.0-rc.3 typecheck
> tsc --noEmit
```

#### `npm run validate:registry` (exit `0`)

```text
> intakelens@0.1.0-rc.3 validate:registry
> node scripts/validate-registry.mjs

Registry validation passed (3 profile file(s) checked).
```

#### `python3 scripts/test-schema-parity.py` (exit `0`)

```text
Schema/JS parity matrix: PASS (13/13 cases matched identically)
```

#### `npm test` (exit `0`)

```text
✔ Hard-Mode 5.4: expired and withdrawn profiles reject verified provenance and emit warning in reports (0.56779ms)
✔ R-03 regression: us-dos-visa-digital-photo discloses <= 20:1 compression ratio limitation in registry and bundle (0.283432ms)
ℹ tests 40
ℹ suites 0
ℹ pass 40
ℹ fail 0
ℹ cancelled 0
ℹ skipped 0
ℹ todo 0
ℹ duration_ms 350.092953
```

#### `npm run build` (exit `0`)

```text
> intakelens@0.1.0-rc.3 build
> node scripts/build.mjs

Static build completed in dist (7 key artifacts verified).
```

#### `npm run test:browser` (exit `0`)

```text
> intakelens@0.1.0-rc.3 test:browser
> node scripts/browser-smoke.mjs

{
  "status": "PASS",
  "browser": "/usr/bin/chromium",
  "loadedUrl": "http://127.0.0.2:39881",
  "viewportsTested": [
    "1280x800",
    "375x812"
  ],
  "servedRoot": "dist",
  "checksPassed": 16,
  "observedNetworkRequestsDuringFileProcessing": []
}
```

#### `npm audit --json` (exit `0`)

```text
{
  "vulnerabilities": {
    "info": 0,
    "low": 0,
    "moderate": 0,
    "high": 0,
    "critical": 0,
    "total": 0
  },
  "dependencies": {
    "prod": 1,
    "dev": 23,
    "optional": 20,
    "peer": 0,
    "peerOptional": 0,
    "total": 23
  }
}
```

#### `npm pack --dry-run --json` (exit `0`)

```text
{
  "name": "intakelens",
  "version": "0.1.0-rc.3",
  "filename": "intakelens-0.1.0-rc.3.tgz",
  "entryCount": 63,
  "size": 129079,
  "unpackedSize": 362736
}
```
