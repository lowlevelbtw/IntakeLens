// @ts-check
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import * as core from '../src/index.js';
import { BUNDLED_PROFILES } from '../src/app/bundled-profiles.js';

// Execute the real app handlers in an isolated DOM/adapter test double. This
// controls promise completion order; it is not a real-browser E2E test.
const source = fs.readFileSync(new URL('../src/app/app.js', import.meta.url), 'utf8')
  .replace(/^import\s+[\s\S]*?from\s+['"][^'"]+['"];\s*/gm, '');

function deferred() {
  /** @type {(value: any) => void} */ let resolve = () => {};
  /** @type {(reason: Error) => void} */ let reject = () => {};
  const promise = new Promise((res, rej) => { resolve = res; reject = rej; });
  return { promise, resolve, reject };
}
const tick = () => new Promise((resolve) => setImmediate(resolve));
const inspection = { name: 'photo.jpg', size: 45231, detectedFormat: 'jpeg', width: 200, height: 230 };
const report = { summary: { pass: 1, fail: 0, warning: 0, notChecked: 0 }, results: [], mechanicalOnlyNotice: 'test' };
const output = { outputBlob: {}, outputName: 'output.jpg', outputInspection: inspection,
  parameters: { outputFormat: 'jpeg', fitMode: 'contain', quality: 0.9 }, outputReport: report };

function setup() {
  /** @type {Map<string, any>} */ const elements = new Map();
  /** @type {Record<string, (...args: any[]) => any>} */ const events = {};
  const inspect = deferred();
  const transform = deferred();
  /** @type {Set<string>} */ const live = new Set();
  let ids = 0;
  /** @returns {any} */
  function element() {
    return { hidden: true, style: {}, value: '0.9', handlers: {},
      classList: { add() {}, remove() {} },
      /** @param {string} name @param {(...args: any[]) => any} fn */
      addEventListener(name, fn) { this.handlers[name] = fn; },
      replaceChildren() {}, appendChild() {}, append() {}, setAttribute() {},
      /** @param {string} key */ removeAttribute(key) { delete (/** @type {any} */ (this))[key]; },
      focus() {} };
  }
  /** @param {string} id */
  function get(id) {
    if (!elements.has(id)) elements.set(id, element());
    return elements.get(id);
  }
  vm.runInNewContext(source, { ...core, BUNDLED_PROFILES, evaluateRequirement: () => report,
    document: { getElementById: get, createElement: element, createTextNode: (/** @type {string} */ s) => s },
    window: { addEventListener: (/** @type {string} */ n, /** @type {(...args: any[]) => any} */ f) => { events[n] = f; } },
    requestAnimationFrame: (/** @type {() => void} */ f) => f(),
    URL: { createObjectURL() { const u = `blob:${++ids}`; live.add(u); return u; },
      revokeObjectURL(/** @type {string} */ u) { live.delete(u); } },
    inspectLocalFile: () => inspect.promise, transformAndRevalidateImage: () => transform.promise, console });
  const input = get('file-input');
  input.files = [{}];
  input.handlers.change();
  return { get, events, inspect, transform, live, input };
}

for (const event of ['clear', 'pagehide']) {
  test(`${event}: pending inspection cannot restore a cleared report`, async () => {
    const a = setup();
    if (event === 'clear') { a.input.files = []; a.input.handlers.change(); }
    else a.events.pagehide();
    a.inspect.resolve(inspection);
    await tick();
    assert.equal(a.get('report-section').hidden, true);
    assert.equal(a.get('file-summary').hidden, true);
    assert.equal(a.live.size, 0);
  });
  test(`${event}: pending transform cannot restore a cleared output`, async () => {
    const a = setup();
    a.inspect.resolve(inspection); await tick();
    const pending = a.get('transform-form').handlers.submit({ preventDefault() {} });
    if (event === 'clear') { a.input.files = []; a.input.handlers.change(); }
    else a.events.pagehide();
    a.transform.resolve(output); await pending;
    assert.equal(a.get('tx-result').hidden, true);
    assert.equal(a.get('tx-download-link').href, undefined);
    assert.equal(a.live.size, 0);
  });
}

test('pagehide: an already-rendered output is revoked and hidden', async () => {
  const a = setup();
  a.inspect.resolve(inspection); await tick();
  const pending = a.get('transform-form').handlers.submit({ preventDefault() {} });
  a.transform.resolve(output); await pending;
  assert.equal(a.live.size, 1);
  assert.equal(a.get('tx-result').hidden, false);
  a.events.pagehide();
  assert.equal(a.live.size, 0);
  assert.equal(a.get('tx-result').hidden, true);
  assert.equal(a.get('tx-download-link').href, undefined);
});

test('pagehide: pending transform rejection cannot render stale error', async () => {
  const a = setup();
  a.inspect.resolve(inspection); await tick();
  const pending = a.get('transform-form').handlers.submit({ preventDefault() {} });
  a.events.pagehide();
  a.transform.reject(new Error('late failure')); await pending;
  assert.equal(a.get('tx-error').hidden, true);
  assert.equal(a.live.size, 0);
});
