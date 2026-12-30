// @ts-check
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import http from 'node:http';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { startStaticServer } from './serve.mjs';

const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const distDir = path.join(rootDir, 'dist');
const fixturesDir = path.join(rootDir, 'tests', 'fixtures');
if (!fs.existsSync(path.join(distDir, 'index.html'))) {
  console.error('Missing built production artifact dist/index.html. Run `npm run build` first.');
  process.exit(1);
}
const CDP_CMD_TIMEOUT_MS = 10_000;

/**
 * Minimal RFC 6455 WebSocket client over node:net for Chrome DevTools Protocol.
 */
class MinimalCdpClient {
  /** @param {string} wsUrl */
  constructor(wsUrl) {
    this.wsUrl = new URL(wsUrl);
    this.nextId = 1;
    /** @type {Map<number, { resolve: (v: any) => void, reject: (e: Error) => void, timer: ReturnType<typeof setTimeout> }>} */
    this.pending = new Map();
    /** @type {Array<{ method: string, params: any }>} */
    this.events = [];
    this.buffer = Buffer.alloc(0);
    /** @type {Buffer[]} */
    this.fragments = [];
    this.upgraded = false;
    /** @type {net.Socket | null} */
    this.socket = null;
  }

  connect() {
    return new Promise((resolve, reject) => {
      const key = crypto.randomBytes(16).toString('base64');
      const sock = net.connect(Number(this.wsUrl.port), this.wsUrl.hostname, () => {
        const req =
          `GET ${this.wsUrl.pathname}${this.wsUrl.search} HTTP/1.1\r\n` +
          `Host: ${this.wsUrl.host}\r\n` +
          `Upgrade: websocket\r\n` +
          `Connection: Upgrade\r\n` +
          `Sec-WebSocket-Key: ${key}\r\n` +
          `Sec-WebSocket-Version: 13\r\n\r\n`;
        sock.write(req);
      });
      this.socket = sock;
      sock.on('error', (err) => {
        this.#rejectAllPending(err);
        if (!this.upgraded) reject(err);
      });
      sock.on('close', () => {
        this.#rejectAllPending(new Error('CDP WebSocket closed unexpectedly.'));
      });
      sock.on('data', (chunk) => {
        this.buffer = Buffer.concat([this.buffer, Buffer.from(chunk)]);
        if (!this.upgraded) {
          const headerEnd = this.buffer.indexOf('\r\n\r\n');
          if (headerEnd === -1) return;
          const header = this.buffer.subarray(0, headerEnd).toString('utf8');
          if (!header.includes('101')) {
            reject(new Error(`WebSocket upgrade failed: ${header.split('\r\n')[0]}`));
            return;
          }
          this.upgraded = true;
          this.buffer = this.buffer.subarray(headerEnd + 4);
          resolve(undefined);
        }
        this.#drainFrames();
      });
    });
  }

  /** @param {Error} err */
  #rejectAllPending(err) {
    for (const [id, entry] of this.pending.entries()) {
      clearTimeout(entry.timer);
      entry.reject(err);
      this.pending.delete(id);
    }
  }

  #drainFrames() {
    while (this.buffer.length >= 2) {
      const b0 = this.buffer[0];
      const b1 = this.buffer[1];
      const opcode = b0 & 0x0f;
      const masked = (b1 & 0x80) !== 0;
      let len = b1 & 0x7f;
      let offset = 2;
      if (len === 126) {
        if (this.buffer.length < 4) return;
        len = this.buffer.readUInt16BE(2);
        offset = 4;
      } else if (len === 127) {
        if (this.buffer.length < 10) return;
        len = Number(this.buffer.readBigUInt64BE(2));
        offset = 10;
      }
      const maskLen = masked ? 4 : 0;
      if (this.buffer.length < offset + maskLen + len) return;
      const payload = Buffer.from(this.buffer.subarray(offset + maskLen, offset + maskLen + len));
      if (masked) {
        const mask = this.buffer.subarray(offset, offset + 4);
        for (let i = 0; i < payload.length; i++) payload[i] ^= mask[i % 4];
      }
      this.buffer = this.buffer.subarray(offset + maskLen + len);
      const fin = (b0 & 0x80) !== 0;
      if (opcode === 0x9) {
        // Respond to WebSocket Ping with masked Pong
        const pongMask = crypto.randomBytes(4);
        const pongHdr = Buffer.from([0x8a, 0x80 | payload.length]);
        const pongBody = Buffer.alloc(payload.length);
        for (let i = 0; i < payload.length; i++) pongBody[i] = payload[i] ^ pongMask[i % 4];
        this.socket?.write(Buffer.concat([pongHdr, pongMask, pongBody]));
      } else if (opcode === 0x1 || opcode === 0x0) {
        this.fragments.push(payload);
        if (fin) {
          const fullText = Buffer.concat(this.fragments).toString('utf8');
          this.fragments = [];
          const msg = JSON.parse(fullText);
          if (msg.id && this.pending.has(msg.id)) {
            const entry = /** @type {{ resolve: (v: any) => void, reject: (e: Error) => void, timer: ReturnType<typeof setTimeout> }} */ (
              this.pending.get(msg.id)
            );
            clearTimeout(entry.timer);
            this.pending.delete(msg.id);
            if (msg.error) entry.reject(new Error(msg.error.message || JSON.stringify(msg.error)));
            else entry.resolve(msg.result);
          } else if (msg.method) {
            this.events.push({ method: msg.method, params: msg.params });
          }
        }
      }
    }
  }

  /**
   * @param {string} method
   * @param {Record<string, any>} [params]
   * @returns {Promise<any>}
   */
  send(method, params = {}) {
    const id = this.nextId++;
    const payload = Buffer.from(JSON.stringify({ id, method, params }), 'utf8');
    const mask = crypto.randomBytes(4);
    let header;
    if (payload.length < 126) {
      header = Buffer.from([0x81, 0x80 | payload.length]);
    } else if (payload.length < 65536) {
      header = Buffer.alloc(4);
      header[0] = 0x81;
      header[1] = 0x80 | 126;
      header.writeUInt16BE(payload.length, 2);
    } else {
      header = Buffer.alloc(10);
      header[0] = 0x81;
      header[1] = 0x80 | 127;
      header.writeBigUInt64BE(BigInt(payload.length), 2);
    }
    const masked = Buffer.alloc(payload.length);
    for (let i = 0; i < payload.length; i++) masked[i] = payload[i] ^ mask[i % 4];
    this.socket?.write(Buffer.concat([header, mask, masked]));
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        this.pending.delete(id);
        reject(new Error(`CDP command "${method}" timed out after ${CDP_CMD_TIMEOUT_MS}ms.`));
      }, CDP_CMD_TIMEOUT_MS);
      this.pending.set(id, { resolve, reject, timer });
    });
  }

  close() {
    this.#rejectAllPending(new Error('CDP client closed.'));
    this.socket?.destroy();
  }
}

/** @param {string} url @returns {Promise<any>} */
function httpGetJson(url) {
  return new Promise((resolve, reject) => {
    const req = http
      .get(url, (res) => {
        let data = '';
        res.on('data', (c) => (data += c));
        res.on('end', () => {
          try {
            resolve(JSON.parse(data));
          } catch (e) {
            reject(e);
          }
        });
      })
      .on('error', reject);
    req.setTimeout(1000, () => req.destroy(new Error('CDP HTTP request timed out')));
  });
}

/** @param {string} url @param {string} method @returns {Promise<number>} */
function httpStatus(url, method) {
  return new Promise((resolve, reject) => {
    const req = http.request(url, { method }, (res) => {
      res.resume();
      resolve(res.statusCode || 0);
    });
    req.on('error', reject);
    req.end();
  });
}

/**
 * Wait for Chromium's own dynamically assigned port instead of reserving and
 * releasing a TCP port before launch (which creates a race).
 * @param {string} profileDir
 * @param {() => string | null} launchFailure
 */
async function waitForPageTarget(profileDir, launchFailure) {
  const deadline = Date.now() + 30_000;
  let lastError = 'DevToolsActivePort not created yet';
  while (Date.now() < deadline) {
    const failed = launchFailure();
    if (failed) throw new Error(`Chromium exited before CDP readiness: ${failed}`);
    try {
      const portFile = fs.readFileSync(path.join(profileDir, 'DevToolsActivePort'), 'utf8');
      const port = Number(portFile.split(/\r?\n/)[0]);
      if (!Number.isInteger(port) || port < 1 || port > 65535) {
        throw new Error('Invalid Chromium DevToolsActivePort');
      }
      const targets = await httpGetJson(`http://127.0.0.1:${port}/json/list`);
      const page = targets.find(
        (/** @type {any} */ t) => t.type === 'page' && t.webSocketDebuggerUrl
      );
      if (page) return page;
      lastError = 'CDP available but no page target yet';
    } catch (err) {
      lastError = err instanceof Error ? err.message : String(err);
    }
    await new Promise((r) => setTimeout(r, 150));
  }
  throw new Error(`Timed out waiting for Chromium CDP target: ${lastError}`);
}

/**
 * @param {MinimalCdpClient} cdp
 * @param {string} expression
 * @returns {Promise<any>}
 */
async function evalJs(cdp, expression) {
  const res = await cdp.send('Runtime.evaluate', {
    expression,
    awaitPromise: true,
    returnByValue: true,
  });
  if (res.exceptionDetails) {
    throw new Error(`Browser JS exception: ${JSON.stringify(res.exceptionDetails)}`);
  }
  return res.result?.value;
}

/**
 * Poll a browser expression until it returns a truthy value or times out.
 *
 * @param {MinimalCdpClient} cdp
 * @param {string} expression
 * @param {number} [timeoutMs]
 * @param {string} [label]
 */
async function waitForCondition(cdp, expression, timeoutMs = 6000, label = 'condition') {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    const val = await evalJs(cdp, expression);
    if (val) return val;
    await new Promise((r) => setTimeout(r, 100));
  }
  throw new Error(`Timed out after ${timeoutMs}ms waiting for ${label}.`);
}

/**
 * Navigate to a URL and classify whether the app initialized or Chromium blocked the origin.
 *
 * @param {MinimalCdpClient} cdp
 * @param {string} url
 */
async function navigateAndCheckReady(cdp, url) {
  await cdp.send('Page.navigate', { url });
  const deadline = Date.now() + 6000;
  while (Date.now() < deadline) {
    try {
      const state = await evalJs(
        cdp,
        `(() => {
          const ready = document.getElementById('main-content')?.getAttribute('data-app-ready') === 'true'
            && (document.getElementById('profile-select')?.options?.length || 0) > 0;
          const bodyText = (document.body?.innerText || '').trim();
          const href = window.location.href || '';
          const isBlocked = href.startsWith('chrome-error://')
            || /is blocked|This page is blocked|ERR_BLOCKED_BY_ADMINISTRATOR/i.test(bodyText);
          return { ready, isBlocked, href, h1: document.querySelector('h1')?.textContent?.trim() || '' };
        })()`
      );
      if (state.ready) return { outcome: 'ready', state };
      if (state.isBlocked) return { outcome: 'blocked', state };
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      if (!/Execution context was destroyed|Cannot find context/i.test(msg)) {
        throw err;
      }
    }
    await new Promise((r) => setTimeout(r, 100));
  }
  return { outcome: 'timeout', state: null };
}

const chromeBin = process.env.CHROME_BIN || '/usr/bin/chromium';
if (!fs.existsSync(chromeBin)) {
  console.error(`BLOCKED: Chromium binary not found at ${chromeBin}`);
  process.exit(2);
}

let { server, url: appUrl } = await startStaticServer({
  rootDir: distDir,
  host: process.env.SMOKE_HOST || '127.0.0.1',
  port: 0,
});
const userDataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'intakelens-chrome-'));

const chrome = spawn(
  chromeBin,
  [
    '--headless=new',
    '--no-sandbox',
    '--disable-gpu',
    '--no-proxy-server',
    '--disable-dev-shm-usage',
    '--remote-debugging-port=0',
    `--user-data-dir=${userDataDir}`,
    'about:blank',
  ],
  { stdio: ['ignore', 'ignore', 'pipe'] }
);
let browserStderr = '';
let browserLaunchError = '';
chrome.stderr?.on('data', (chunk) => {
  browserStderr = (browserStderr + String(chunk)).slice(-16_384);
});
chrome.on('error', (err) => { browserLaunchError = err.message; });

/** @type {MinimalCdpClient | undefined} */
let cdp;
try {
  // 14. Static server method & traversal checks
  assert.equal(await httpStatus(`${appUrl}/`, 'GET'), 200, 'GET / must return 200');
  assert.equal(await httpStatus(`${appUrl}/`, 'HEAD'), 200, 'HEAD / must return 200');
  assert.equal(await httpStatus(`${appUrl}/`, 'POST'), 405, 'POST / must return 405');
  const travStatus = await httpStatus(`${appUrl}/..%2Fpackage.json`, 'GET');
  assert.ok(travStatus === 403 || travStatus === 404, `Path traversal must fail (got ${travStatus})`);

  const target = await waitForPageTarget(userDataDir, () =>
    browserLaunchError || (chrome.exitCode !== null || chrome.signalCode !== null
      ? `code=${chrome.exitCode}, signal=${chrome.signalCode}` : null)
  );
  cdp = new MinimalCdpClient(target.webSocketDebuggerUrl);
  await cdp.connect();

  await cdp.send('Page.enable');
  await cdp.send('DOM.enable');
  await cdp.send('Runtime.enable');
  await cdp.send('Network.enable');

  // 1. Desktop viewport load & reliable readiness with blocked-loopback detection
  await cdp.send('Emulation.setDeviceMetricsOverride', {
    width: 1280,
    height: 800,
    deviceScaleFactor: 1,
    mobile: false,
  });

  let loadedUrl = appUrl;
  let nav = await navigateAndCheckReady(cdp, loadedUrl);
  if (nav.outcome === 'blocked' && !process.env.SMOKE_HOST) {
    server.close();
    const retry = await startStaticServer({ rootDir: distDir, host: '127.0.0.2', port: 0 });
    server = retry.server;
    loadedUrl = retry.url;
    cdp.events.length = 0;
    nav = await navigateAndCheckReady(cdp, loadedUrl);
  }
  if (nav.outcome === 'blocked') {
    console.error(`BLOCKED: Browser policy blocked loopback navigation (${loadedUrl}).`);
    process.exitCode = 2;
    throw Object.assign(new Error('BLOCKED_LOOPBACK'), { isBlockedExit: true });
  }
  assert.equal(nav.outcome, 'ready', `App failed to reach ready state at ${loadedUrl}`);

  const initialState = await evalJs(
    cdp,
    `(() => ({
      title: document.title,
      h1: document.querySelector('h1')?.textContent?.trim(),
      profileMetaText: document.getElementById('profile-meta')?.textContent || '',
      desktopOverflow: document.documentElement.scrollWidth > document.documentElement.clientWidth,
      unlabelledInputs: Array.from(document.querySelectorAll('input, select, textarea')).filter(el => {
        if (el.closest('label')) return false;
        return !el.id || !document.querySelector('label[for="' + el.id + '"]');
      }).length,
      hasSkipLink: Boolean(document.querySelector('a.skip-link')),
      hasLiveRegion: Boolean(document.querySelector('[aria-live="polite"]')),
      hasAlertRegion: Boolean(document.querySelector('[role="alert"]'))
    }))()`
  );

  assert.match(initialState.h1 || '', /IntakeLens/);
  assert.match(initialState.title || '', /IntakeLens/);
  assert.match(initialState.profileMetaText, /FICTIONAL/i);
  assert.equal(initialState.desktopOverflow, false, 'Desktop viewport must not overflow horizontally');
  assert.equal(initialState.unlabelledInputs, 0, 'Every form control must have an explicit label');
  assert.equal(initialState.hasSkipLink, true);
  assert.equal(initialState.hasLiveRegion, true);
  assert.equal(initialState.hasAlertRegion, true);

  // 16. Verify bundled primary-source community profile (us-dos-visa-digital-photo) and dropzone
  const communityCheck = await evalJs(
    cdp,
    `(() => {
      const sel = document.getElementById('profile-select');
      sel.value = 'us-dos-visa-digital-photo';
      sel.dispatchEvent(new Event('change'));
      const badge = document.querySelector('#profile-meta .badge')?.textContent || '';
      const link = document.querySelector('#profile-meta a');
      const hasDropzone = Boolean(document.getElementById('file-dropzone'));
      // Switch back to fictional profile for subsequent checks
      sel.value = 'example-fictional-photo';
      sel.dispatchEvent(new Event('change'));
      return {
        badge,
        href: link?.getAttribute('href') || '',
        rel: link?.getAttribute('rel') || '',
        hasDropzone,
      };
    })()`
  );
  assert.match(communityCheck.badge, /^COMMUNITY/, 'Bundled community profile must show COMMUNITY badge');
  assert.match(communityCheck.href, /^https:\/\/travel\.state\.gov\//, 'Community profile must link to official primary source');
  assert.match(communityCheck.rel, /noopener/, 'External source link must include rel=noopener');
  assert.equal(communityCheck.hasDropzone, true, 'Accessible dropzone container must exist');

  // 2. Mobile 375px viewport responsive check
  await cdp.send('Emulation.setDeviceMetricsOverride', {
    width: 375,
    height: 812,
    deviceScaleFactor: 2,
    mobile: true,
  });
  const mobileOverflow = await evalJs(
    cdp,
    `document.documentElement.scrollWidth > document.documentElement.clientWidth`
  );
  assert.equal(mobileOverflow, false, 'Mobile 375px viewport must not overflow horizontally');

  await cdp.send('Emulation.setDeviceMetricsOverride', {
    width: 1280,
    height: 800,
    deviceScaleFactor: 1,
    mobile: false,
  });

  // 3. Keyboard & focus management check
  const focusCheck = await evalJs(
    cdp,
    `(() => {
      document.getElementById('toggle-custom-btn').click();
      const focusedAfterOpen = document.activeElement?.id || '';
      document.getElementById('toggle-custom-btn').click();
      return { focusedAfterOpen };
    })()`
  );
  assert.equal(
    focusCheck.focusedAfterOpen,
    'custom-title',
    'Opening custom profile panel should focus its first input'
  );

  // 4. XSS profile import check
  const xssPayload = JSON.stringify({
    schemaVersion: '1.0',
    id: 'xss-test-profile',
    version: '1.0.0',
    title: '<img src=x onerror="window.__intakeLensXss=1">Safe Title',
    description: '<script>window.__intakeLensXss=2</script>Plain description',
    status: 'custom',
    requirements: [
      {
        id: 'photo-main',
        label: '<b>Photo</b>',
        allowedFormats: ['jpeg', 'png'],
        minBytes: 1000,
        maxBytes: 100000,
        exactWidth: 200,
        exactHeight: 230,
      },
    ],
  });
  const xssResult = await evalJs(
    cdp,
    `(() => {
      document.getElementById('toggle-import-btn').click();
      document.getElementById('import-profile-text').value = ${JSON.stringify(xssPayload)};
      document.getElementById('apply-import-btn').click();
      return {
        xssTriggered: window.__intakeLensXss !== undefined,
        renderedText: document.getElementById('profile-meta').textContent,
        injectedNodes: document.querySelectorAll('#profile-meta img, #profile-meta script').length
      };
    })()`
  );
  assert.equal(xssResult.xssTriggered, false, 'XSS payload must never execute');
  assert.equal(xssResult.injectedNodes, 0, 'Profile text must never inject DOM elements');
  assert.match(xssResult.renderedText, /<script>window\.__intakeLensXss=2<\/script>/);

  // 4b. Verify initial dist/ load had zero failed asset requests
  const failedLoads = cdp.events.filter((e) => e.method === 'Network.loadingFailed');
  assert.equal(failedLoads.length, 0, `Built dist/ had failed asset loads: ${JSON.stringify(failedLoads)}`);

  // 15. Forged "verified" JSON import MUST be downgraded to untrusted custom in UI (ADR-002)
  const forgedVerifiedPayload = JSON.stringify({
    schemaVersion: '1.0',
    id: 'forged-verified-import',
    version: '1.0.0',
    title: 'Pretend Official Portal Photo',
    description: 'Attempt to impersonate a verified registry profile via local JSON import.',
    status: 'verified',
    cycle: '2026-CYCLE',
    requirements: [
      {
        id: 'photo-main',
        label: 'Photo',
        allowedFormats: ['jpeg'],
        maxBytes: 51200,
      },
    ],
    sources: [
      {
        url: 'https://official-authority.gov/photo-rules',
        title: 'Official Rules',
        publisher: 'Pretend Authority',
        retrievedAt: '2026-12-07T00:00:00Z',
        locator: 'Section 1',
        supports: ['photo-main'],
      },
    ],
    provenance: {
      verificationStatus: 'verified',
      lastVerifiedAt: '2026-12-07T00:00:00Z',
      reviewer: 'self-asserted-reviewer',
    },
  });
  const downgradeResult = await evalJs(
    cdp,
    `(() => {
      document.getElementById('toggle-import-btn').click();
      document.getElementById('import-profile-text').value = ${JSON.stringify(forgedVerifiedPayload)};
      document.getElementById('apply-import-btn').click();
      const metaText = document.getElementById('profile-meta').textContent || '';
      const badgeText = document.querySelector('#profile-meta .badge')?.textContent || '';
      return { metaText, badgeText };
    })()`
  );
  assert.match(downgradeResult.badgeText, /^CUSTOM/, 'Imported forged verified profile must downgrade to CUSTOM badge');
  assert.doesNotMatch(downgradeResult.badgeText, /^VERIFIED/, 'Imported profile must never display VERIFIED badge');
  assert.match(downgradeResult.metaText, /Imported local profile — not independently verified/);
  assert.doesNotMatch(downgradeResult.metaText, /self-asserted-reviewer/);
  assert.doesNotMatch(downgradeResult.metaText, /2026-CYCLE/);

  // 17. Re-importing the bundled demo JSON must keep both copies selectable.
  const fictionalProfile = JSON.parse(fs.readFileSync(path.join(rootDir, 'examples', 'fictional-photo-profile.json'), 'utf8'));
  const firstLocalProfile = JSON.stringify({ ...fictionalProfile, title: 'Synthetic local copy' });
  const editedLocalProfile = JSON.stringify({ ...fictionalProfile, title: 'Edited synthetic local copy' });
  const localCopyResult = await evalJs(cdp, `(() => {
    const sel = document.getElementById('profile-select');
    const meta = document.getElementById('profile-meta');
    const badge = () => meta.querySelector('.badge')?.textContent || '';
    const select = (value) => {
      sel.value = value;
      sel.dispatchEvent(new Event('change'));
    };
    const importProfile = (json) => {
      document.getElementById('toggle-import-btn').click();
      document.getElementById('import-profile-text').value = json;
      document.getElementById('apply-import-btn').click();
    };
    const bundledId = 'example-fictional-photo';
    const localKey = 'local:' + bundledId;
    const beforeCount = sel.options.length;
    importProfile(${JSON.stringify(firstLocalProfile)});
    const first = { value: sel.value, badge: badge(), count: sel.options.length };
    select(bundledId);
    const original = { badge: badge(), title: sel.selectedOptions[0]?.textContent || '' };
    select(localKey);
    const local = { badge: badge(), title: sel.selectedOptions[0]?.textContent || '' };
    importProfile(${JSON.stringify(editedLocalProfile)});
    const edited = { value: sel.value, badge: badge(), count: sel.options.length,
      title: sel.selectedOptions[0]?.textContent || '',
      uniqueCount: new Set(Array.from(sel.options, opt => opt.value)).size };
    select(bundledId);
    const originalAfter = { badge: badge(), title: sel.selectedOptions[0]?.textContent || '' };
    return { beforeCount, first, original, local, edited, originalAfter };
  })()`);
  assert.equal(localCopyResult.first.value, 'local:example-fictional-photo');
  assert.match(localCopyResult.first.badge, /^CUSTOM/);
  assert.equal(localCopyResult.first.count, localCopyResult.beforeCount + 1);
  assert.match(localCopyResult.original.badge, /^FICTIONAL/);
  assert.match(localCopyResult.original.title, /NOT OFFICIAL/);
  assert.match(localCopyResult.local.badge, /^CUSTOM/);
  assert.equal(localCopyResult.local.title, 'Synthetic local copy [custom]');
  assert.equal(localCopyResult.edited.value, 'local:example-fictional-photo');
  assert.match(localCopyResult.edited.badge, /^CUSTOM/);
  assert.equal(localCopyResult.edited.title, 'Edited synthetic local copy [custom]');
  assert.equal(localCopyResult.edited.count, localCopyResult.first.count);
  assert.equal(localCopyResult.edited.uniqueCount, localCopyResult.edited.count);
  assert.deepEqual(localCopyResult.originalAfter, localCopyResult.original);

  // Switch back to bundled fictional profile
  await evalJs(
    cdp,
    `(() => {
      const sel = document.getElementById('profile-select');
      sel.value = 'example-fictional-photo';
      sel.dispatchEvent(new Event('change'));
    })()`
  );

  // Clear network log BEFORE local file selection & transform
  cdp.events.length = 0;

  // 5 & 6. Select 400x460 PNG fixture via real CDP file input
  const doc = await cdp.send('DOM.getDocument', { depth: -1 });
  const inputNode = await cdp.send('DOM.querySelector', {
    nodeId: doc.root.nodeId,
    selector: '#file-input',
  });
  await cdp.send('DOM.setFileInputFiles', {
    nodeId: inputNode.nodeId,
    files: [path.join(fixturesDir, 'valid-400x460.png')],
  });

  await waitForCondition(
    cdp,
    `!document.getElementById('report-section').hidden && document.getElementById('file-summary').textContent.includes('400 x 460 px')`,
    5000,
    'PNG inspection report'
  );

  // Keep the selected synthetic PNG and verify both profile switches regenerate
  // the on-screen result and the JSON produced by the actual export handler.
  for (const [selection, expectedStatus] of [
    ['local:example-fictional-photo', 'custom'],
    ['example-fictional-photo', 'fictional'],
  ]) {
    await evalJs(cdp, `(() => {
      const sel = document.getElementById('profile-select');
      sel.value = ${JSON.stringify(selection)};
      sel.dispatchEvent(new Event('change'));
    })()`);
    await waitForCondition(cdp, `!document.getElementById('report-section').hidden &&
      Array.from(document.getElementById('report-tbody').rows).some(row =>
        row.cells[0]?.textContent === 'profile-status' &&
        row.cells[2]?.textContent === ${JSON.stringify(expectedStatus)})`, 5000,
      `PNG revalidation with ${expectedStatus} profile`);
    const report = await evalJs(cdp, `(async () => {
      const create = URL.createObjectURL;
      const click = HTMLAnchorElement.prototype.click;
      let exportedBlob;
      try {
        URL.createObjectURL = (blob) => { exportedBlob = blob; return create.call(URL, blob); };
        HTMLAnchorElement.prototype.click = function () {};
        document.getElementById('export-report-btn').click();
      } finally {
        URL.createObjectURL = create;
        HTMLAnchorElement.prototype.click = click;
      }
      return exportedBlob ? JSON.parse(await exportedBlob.text()) : null;
    })()`);
    assert.equal(report?.profileId, 'example-fictional-photo');
    assert.equal(report?.profileStatus, expectedStatus);
    assert.equal(report?.fileName, 'valid-400x460.png');
    assert.equal(report?.requirementId, 'photo-main');
  }

  // A drop must replace the *current* chooser selection, not just the report.
  // Otherwise the native file input still displays the earlier PNG while the
  // app is validating a different file, and reselecting that PNG may not fire change.
  await evalJs(cdp, `(() => {
    const files = new DataTransfer();
    files.items.add(new File(['%PDF-1.4'], 'dropped.pdf', { type: 'application/pdf' }));
    document.getElementById('file-dropzone').dispatchEvent(
      new DragEvent('drop', { bubbles: true, cancelable: true, dataTransfer: files })
    );
  })()`);
  await waitForCondition(
    cdp,
    `!document.getElementById('report-section').hidden && document.getElementById('file-summary').textContent.includes('dropped.pdf')`,
    5000,
    'dropped PDF report'
  );
  assert.equal(await evalJs(cdp, `document.getElementById('file-input').files.length`), 0,
    'Old native file selection must be cleared when a replacement is dropped');
  await cdp.send('DOM.setFileInputFiles', {
    nodeId: inputNode.nodeId,
    files: [path.join(fixturesDir, 'valid-400x460.png')],
  });
  await waitForCondition(
    cdp,
    `!document.getElementById('report-section').hidden && document.getElementById('file-summary').textContent.includes('400 x 460 px')`,
    5000,
    'reselected PNG report'
  );

  const inspectResult = await evalJs(
    cdp,
    `(async () => {
      const file = document.getElementById('file-input').files[0];
      const buf = await file.arrayBuffer();
      const digest = Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', buf)))
        .map(b => b.toString(16).padStart(2, '0')).join('');
      return {
        hashBefore: digest,
        fileSummary: document.getElementById('file-summary').textContent,
        reportText: document.getElementById('report-tbody').textContent,
        transformVisible: !document.getElementById('transform-section').hidden,
      };
    })()`
  );
  assert.equal(inspectResult.transformVisible, true);
  assert.match(inspectResult.reportText, /image-width/);

  // 7, 8, 9. Canvas transform to 200x230 JPEG + revalidation + original immutability
  await evalJs(
    cdp,
    `(() => {
      document.getElementById('tx-width').value = '200';
      document.getElementById('tx-height').value = '230';
      document.getElementById('tx-format').value = 'jpeg';
      document.getElementById('tx-fit').value = 'contain';
      document.getElementById('tx-run-btn').click();
    })()`
  );
  await waitForCondition(cdp, `!document.getElementById('tx-result').hidden`, 5000, 'transform result');

  const txOutcome = await evalJs(
    cdp,
    `(async () => {
      const file = document.getElementById('file-input').files[0];
      const buf = await file.arrayBuffer();
      const hashAfter = Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', buf)))
        .map(b => b.toString(16).padStart(2, '0')).join('');
      return {
        hashAfter,
        outputMeta: document.getElementById('tx-output-meta').textContent,
        downloadName: document.getElementById('tx-download-link').getAttribute('download'),
        downloadHref: document.getElementById('tx-download-link').getAttribute('href'),
        txReportText: document.getElementById('tx-report-tbody').textContent,
      };
    })()`
  );
  assert.equal(txOutcome.hashAfter, inspectResult.hashBefore, 'Original file must remain byte-for-byte immutable');
  assert.equal(txOutcome.downloadName, 'valid-400x460-intakelens-200x230.jpg');
  assert.match(txOutcome.downloadHref || '', /^blob:/);
  assert.match(txOutcome.outputMeta, /200 x 230 px/);
  assert.match(txOutcome.txReportText, /Image width \(200 px\) matches requirement/);
  assert.match(txOutcome.txReportText, /Image height \(230 px\) matches requirement/);

  // A new resize must immediately retire the previous downloadable result.
  const replacementStarted = await evalJs(
    cdp,
    `(() => {
      document.getElementById('tx-width').value = '210';
      document.getElementById('tx-run-btn').click();
      return {
        resultHidden: document.getElementById('tx-result').hidden,
        downloadHref: document.getElementById('tx-download-link').getAttribute('href'),
        originalReportVisible: !document.getElementById('report-section').hidden,
      };
    })()`
  );
  assert.equal(replacementStarted.resultHidden, true);
  assert.equal(replacementStarted.downloadHref, null);
  assert.equal(replacementStarted.originalReportVisible, true);
  await waitForCondition(cdp, `!document.getElementById('tx-result').hidden`, 5000, 'replacement transform result');
  assert.equal(await evalJs(cdp, `document.getElementById('tx-download-link').getAttribute('download')`),
    'valid-400x460-intakelens-210x230.jpg');

  // 10. Transform failure clears stale download link & preserves original report
  await evalJs(
    cdp,
    `(() => {
      document.getElementById('tx-width').value = '0';
      document.getElementById('tx-run-btn').click();
    })()`
  );
  await waitForCondition(cdp, `!document.getElementById('tx-error').hidden`, 3000, 'transform error');
  const failTx = await evalJs(
    cdp,
    `(() => ({
      txResultHidden: document.getElementById('tx-result').hidden,
      downloadHref: document.getElementById('tx-download-link').getAttribute('href'),
      origReportStillVisible: !document.getElementById('report-section').hidden,
    }))()`
  );
  assert.equal(failTx.txResultHidden, true);
  assert.equal(failTx.downloadHref, null);
  assert.equal(failTx.origReportStillVisible, true);

  // 11. Corrupt JPEG fails closed before decode -> not_checked, transform hidden
  await cdp.send('DOM.setFileInputFiles', {
    nodeId: inputNode.nodeId,
    files: [path.join(fixturesDir, 'corrupt.jpg')],
  });
  await waitForCondition(
    cdp,
    `document.getElementById('file-summary').textContent.includes('corrupt.jpg')`,
    4000,
    'corrupt.jpg report'
  );
  const corruptBrowser = await evalJs(
    cdp,
    `(() => ({
      reportText: document.getElementById('report-tbody').textContent,
      transformHidden: document.getElementById('transform-section').hidden,
    }))()`
  );
  assert.match(corruptBrowser.reportText, /not_checked/);
  assert.equal(corruptBrowser.transformHidden, true);

  // 12. PDF stays limited to signature + byte size
  await cdp.send('DOM.setFileInputFiles', {
    nodeId: inputNode.nodeId,
    files: [path.join(fixturesDir, 'valid-minimal.pdf')],
  });
  await waitForCondition(
    cdp,
    `document.getElementById('file-summary').textContent.includes('valid-minimal.pdf')`,
    4000,
    'PDF report'
  );
  const pdfBrowser = await evalJs(
    cdp,
    `(() => ({
      fileSummary: document.getElementById('file-summary').textContent,
      reportText: document.getElementById('report-tbody').textContent,
      transformHidden: document.getElementById('transform-section').hidden,
    }))()`
  );
  assert.match(pdfBrowser.fileSummary, /PDF/);
  assert.match(pdfBrowser.reportText, /Pixel width is not checked for PDF files/);
  assert.equal(pdfBrowser.transformHidden, true);

  // 13. Zero non-blob network requests during ALL file processing
  const allNetRequests = cdp.events
    .filter((e) => e.method === 'Network.requestWillBeSent')
    .map((e) => e.params?.request?.url || '')
    .filter((u) => !u.startsWith('blob:'));
  assert.equal(allNetRequests.length, 0, `Unexpected network requests: ${JSON.stringify(allNetRequests)}`);
  const runtimeExceptions = cdp.events.filter((e) => e.method === 'Runtime.exceptionThrown');
  assert.equal(runtimeExceptions.length, 0, `Unexpected browser runtime exceptions: ${JSON.stringify(runtimeExceptions)}`);

  console.log(
    JSON.stringify(
      {
        status: 'PASS',
        browser: chromeBin,
        loadedUrl,
        viewportsTested: ['1280x800', '375x812'],
        servedRoot: 'dist',
        checksPassed: 17,
        observedNetworkRequestsDuringFileProcessing: allNetRequests,
      },
      null,
      2
    )
  );
} catch (err) {
  if (!(err && typeof err === 'object' && 'isBlockedExit' in err)) {
    if (browserStderr) console.error('Chromium stderr (last 16 KiB):\n' + browserStderr);
    throw err;
  }
} finally {
  cdp?.close();
  if (chrome.exitCode === null && chrome.signalCode === null && chrome.pid) {
    chrome.kill('SIGTERM');
    await new Promise((resolve) => {
      const t = setTimeout(() => {
        chrome.kill('SIGKILL');
        resolve(undefined);
      }, 1500);
      chrome.once('exit', () => {
        clearTimeout(t);
        resolve(undefined);
      });
    });
  }
  server.close();
  try {
    fs.rmSync(userDataDir, { recursive: true, force: true });
  } catch {
    // ignore late temp cleanup race
  }
}
