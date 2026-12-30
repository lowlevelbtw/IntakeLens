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
  const inspections = [inspect];
  let inspectCalls = 0;
  let transformCalls = 0;
  /** @type {{ filename: string, blob: Blob }[]} */ const downloads = [];
  /** @type {Map<string, Blob>} */ const blobs = new Map();
  const transform = deferred();
  const transforms = [transform];
  /** @type {Set<string>} */ const live = new Set();
  let ids = 0;
  /** @returns {any} */
  function element() {
    return { hidden: true, style: {}, value: '0.9', handlers: {},
      classList: { add() {}, remove() {} },
      /** @param {string} name @param {(...args: any[]) => any} fn */
      addEventListener(name, fn) { this.handlers[name] = fn; },
      children: [], replaceChildren() { this.children = []; },
      appendChild(/** @type {any} */ child) { this.children.push(child); }, append() {}, setAttribute() {},
      /** @param {string} key */ removeAttribute(key) { delete (/** @type {any} */ (this))[key]; },
      focus() {}, remove() {},
      click() { if (this.download && blobs.has(this.href)) {
        downloads.push({ filename: this.download, blob: /** @type {Blob} */ (blobs.get(this.href)) });
      } } };
  }
  /** @param {string} id */
  function get(id) {
    if (!elements.has(id)) elements.set(id, element());
    return elements.get(id);
  }
  vm.runInNewContext(source, { ...core, BUNDLED_PROFILES, evaluateRequirement: (/** @type {any} */ profile, /** @type {string} */ reqId, /** @type {any} */ file) =>
      ({ ...report, profileId: profile.id, requirementId: reqId, fileName: file.name }),
    document: { getElementById: get, createElement: element, body: element(), createTextNode: (/** @type {string} */ s) => s },
    window: { addEventListener: (/** @type {string} */ n, /** @type {(...args: any[]) => any} */ f) => { events[n] = f; } },
    requestAnimationFrame: (/** @type {() => void} */ f) => f(),
    Blob, setTimeout: (/** @type {() => void} */ f) => f(),
    URL: { createObjectURL(/** @type {Blob} */ blob) {
      const u = `blob:${++ids}`; live.add(u); blobs.set(u, blob); return u;
      },
      revokeObjectURL(/** @type {string} */ u) { live.delete(u); blobs.delete(u); } },
    inspectLocalFile: () => inspections[inspectCalls++].promise,
    transformAndRevalidateImage: () => transforms[transformCalls++].promise, console });
  const input = get('file-input');
  input.files = [{}];
  input.handlers.change();
  return { get, events, inspect, transform, live, input, downloads,
    queueInspection() { const next = deferred(); inspections.push(next); return next; },
    queueTransform() { const next = deferred(); transforms.push(next); return next; },
    get transformCalls() { return transformCalls; } };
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


test('new file immediately invalidates previous report, export and transform controls', async () => {
  const a = setup();
  a.inspect.resolve(inspection); await tick();
  assert.equal(a.get('report-section').hidden, false);
  a.get('export-report-btn').handlers.click();
  assert.equal(a.downloads.length, 1);
  assert.equal(JSON.parse(await a.downloads[0].blob.text()).fileName, 'photo.jpg');

  const next = a.queueInspection();
  a.input.files = [{ name: 'replacement.jpg' }]; a.input.handlers.change();
  assert.equal(a.get('report-section').hidden, true);
  assert.equal(a.get('file-summary').hidden, true);
  assert.equal(a.get('transform-section').hidden, true);
  a.get('export-report-btn').handlers.click();
  assert.equal(a.downloads.length, 1);
  const premature = a.get('transform-form').handlers.submit({ preventDefault() {} });
  assert.equal(a.transformCalls, 0);
  await premature;
  next.resolve({ ...inspection, name: 'replacement.jpg' }); await tick();
  assert.equal(a.get('report-section').hidden, false);
  a.get('export-report-btn').handlers.click();
  assert.equal(JSON.parse(await a.downloads[1].blob.text()).fileName, 'replacement.jpg');
});

test('profile and requirement changes invalidate prior reports before inspection completes', async () => {
  const a = setup();
  a.inspect.resolve(inspection); await tick();
  const profile = BUNDLED_PROFILES[1];
  const pendingProfile = a.queueInspection();
  a.get('profile-select').value = profile.id;
  a.get('profile-select').handlers.change();
  assert.equal(a.get('report-section').hidden, true);
  a.get('export-report-btn').handlers.click();
  assert.equal(a.downloads.length, 0);
  pendingProfile.resolve(inspection); await tick();
  a.get('export-report-btn').handlers.click();
  assert.equal(JSON.parse(await a.downloads[0].blob.text()).profileId, profile.id);
  const pendingRequirement = a.queueInspection();
  a.get('requirement-select').value = profile.requirements[0].id;
  a.get('requirement-select').handlers.change();
  assert.equal(a.get('report-section').hidden, true);
  a.get('export-report-btn').handlers.click();
  assert.equal(a.downloads.length, 1);
  pendingRequirement.resolve(inspection); await tick();
  assert.equal(a.get('report-section').hidden, false);
});

test('current inspection read failure leaves no old report and allows retry', async () => {
  const a = setup();
  a.inspect.resolve(inspection); await tick();
  const next = a.queueInspection();
  a.input.files = [{ name: 'unreadable.jpg' }]; a.input.handlers.change();
  next.reject(new Error('simulated unreadable file')); await tick();
  assert.equal(a.get('error-banner').hidden, false);
  assert.match(a.get('error-banner').textContent, /simulated unreadable file/);
  assert.equal(a.get('report-section').hidden, true);
  a.get('export-report-btn').handlers.click();
  assert.equal(a.downloads.length, 0);
  const retry = a.queueInspection();
  a.input.files = [{ name: 'recovered.jpg' }]; a.input.handlers.change();
  retry.resolve({ ...inspection, name: 'recovered.jpg' }); await tick();
  assert.equal(a.get('error-banner').hidden, true);
  assert.equal(a.get('report-section').hidden, false);
});

test('superseded inspection failure cannot clear a newer successful report', async () => {
  const a = setup();
  const next = a.queueInspection();
  a.input.files = [{ name: 'newest.jpg' }]; a.input.handlers.change();
  next.resolve({ ...inspection, name: 'newest.jpg' }); await tick();
  a.inspect.reject(new Error('late failure')); await tick();
  assert.equal(a.get('error-banner').hidden, true);
  assert.equal(a.get('report-section').hidden, false);
  a.get('export-report-btn').handlers.click();
  assert.equal(JSON.parse(await a.downloads[0].blob.text()).fileName, 'newest.jpg');
});

for (const event of ['clear', 'pagehide']) {
  test(`${event}: dismisses inspection error when ending the file session`, async () => {
    const a = setup();
    a.inspect.reject(new Error('unreadable file')); await tick();
    assert.equal(a.get('error-banner').hidden, false);
    if (event === 'clear') { a.input.files = []; a.input.handlers.change(); }
    else a.events.pagehide();
    assert.equal(a.get('error-banner').hidden, true);
    assert.equal(a.get('error-banner').textContent, '');
  });
}

test('clearing the file does not dismiss an unrelated profile error', async () => {
  const a = setup();
  a.inspect.resolve(inspection); await tick();
  a.get('import-profile-text').value = '{bad json';
  a.get('apply-import-btn').handlers.click();
  assert.equal(a.get('error-banner').hidden, false);
  const profileError = a.get('error-banner').textContent;
  a.input.files = []; a.input.handlers.change();
  assert.equal(a.get('error-banner').hidden, false);
  assert.equal(a.get('error-banner').textContent, profileError);
});

test('profile import ignores a superseded successful file read', async () => {
  const a = setup();
  const input = a.get('import-profile-file');
  const textarea = a.get('import-profile-text');
  const old = deferred(), newest = deferred();
  input.files = [{ size: 10, text: () => old.promise }];
  const oldRead = input.handlers.change();
  input.files = [{ size: 10, text: () => newest.promise }];
  const newRead = input.handlers.change();
  newest.resolve('newest profile'); await newRead;
  old.resolve('older profile'); await oldRead;
  assert.equal(textarea.value, 'newest profile');
  assert.equal(a.get('error-banner').hidden, true);
});

test('new profile-file selection disables Apply until its own read completes', async () => {
  const a = setup();
  a.input.files = []; a.input.handlers.change();
  const input = a.get('import-profile-file');
  const textarea = a.get('import-profile-text');
  const apply = a.get('apply-import-btn');
  const oldProfile = { ...BUNDLED_PROFILES[0], id: 'previous-import' };
  textarea.value = JSON.stringify(oldProfile);
  const fileRead = deferred();
  input.files = [{ size: 10, text: () => fileRead.promise }];
  const pending = input.handlers.change();
  assert.equal(textarea.value, '');
  assert.equal(apply.disabled, true);
  apply.handlers.click();
  a.get('export-profile-btn').handlers.click();
  assert.equal(JSON.parse(await a.downloads[0].blob.text()).id, BUNDLED_PROFILES[0].id);
  fileRead.resolve(JSON.stringify({ ...oldProfile, id: 'newest-import' })); await pending;
  assert.equal(apply.disabled, false);
  apply.handlers.click();
  a.get('export-profile-btn').handlers.click();
  assert.equal(JSON.parse(await a.downloads[1].blob.text()).id, 'newest-import');
});

test('late profile-file rejection cannot supersede a newer successfully read profile', async () => {
  const a = setup();
  const input = a.get('import-profile-file');
  const old = deferred(), newest = deferred();
  input.files = [{ size: 10, text: () => old.promise }];
  const oldRead = input.handlers.change();
  input.files = [{ size: 10, text: () => newest.promise }];
  const newRead = input.handlers.change();
  newest.resolve('newest profile'); await newRead;
  old.reject(new Error('late profile read failure')); await oldRead;
  assert.equal(a.get('import-profile-text').value, 'newest profile');
  assert.equal(a.get('error-banner').hidden, true);
});

test('editing a profile draft supersedes a pending profile-file read', async () => {
  const a = setup();
  const input = a.get('import-profile-file');
  const textarea = a.get('import-profile-text');
  const old = deferred();
  input.files = [{ size: 10, text: () => old.promise }];
  const oldRead = input.handlers.change();
  textarea.value = 'manual draft'; textarea.handlers.input?.();
  old.resolve('older file contents'); await oldRead;
  assert.equal(textarea.value, 'manual draft');
  assert.equal(a.get('apply-import-btn').disabled, false);
});

for (const event of ['clear import file', 'pagehide']) {
  test(`${event}: pending profile-file read cannot restore a dismissed import draft`, async () => {
    const a = setup();
    const input = a.get('import-profile-file');
    const old = deferred();
    input.files = [{ size: 10, text: () => old.promise }];
    const oldRead = input.handlers.change();
    if (event === 'clear import file') { input.files = []; await input.handlers.change(); }
    else a.events.pagehide();
    old.resolve('old profile'); await oldRead;
    assert.notEqual(a.get('import-profile-text').value, 'old profile');
    assert.equal(a.get('apply-import-btn').disabled, false);
  });
}

test('failed latest profile-file read cannot leave the previous draft actionable', async () => {
  const a = setup();
  const input = a.get('import-profile-file');
  const textarea = a.get('import-profile-text');
  textarea.value = 'old profile';
  const failed = deferred();
  input.files = [{ size: 10, text: () => failed.promise }];
  const pending = input.handlers.change();
  failed.reject(new Error('failed profile read')); await pending;
  assert.equal(textarea.value, '');
  assert.equal(a.get('apply-import-btn').disabled, false);
  assert.equal(a.get('error-banner').hidden, false);
  assert.match(a.get('error-banner').textContent, /failed profile read/);
});

test('dropping a replacement resets the old file picker selection before inspection', async () => {
  const a = setup();
  a.inspect.resolve(inspection); await tick();
  a.input.value = 'C:\\fakepath\\photo.jpg';
  const dropped = a.queueInspection();
  a.get('file-dropzone').handlers.drop({
    preventDefault() {},
    dataTransfer: { files: [{ name: 'dropped.pdf' }] },
  });
  assert.equal(a.input.value, '');
  assert.equal(a.get('report-section').hidden, true);
  dropped.resolve({ ...inspection, name: 'dropped.pdf', detectedFormat: 'pdf' }); await tick();
  a.get('export-report-btn').handlers.click();
  assert.equal(JSON.parse(await a.downloads[0].blob.text()).fileName, 'dropped.pdf');

  const reselected = a.queueInspection();
  a.input.files = [{ name: 'photo.jpg' }]; a.input.handlers.change();
  reselected.resolve(inspection); await tick();
  a.get('export-report-btn').handlers.click();
  assert.equal(JSON.parse(await a.downloads[1].blob.text()).fileName, 'photo.jpg');
});

test('a replacement transform immediately revokes and hides the previous output', async () => {
  const a = setup();
  a.inspect.resolve(inspection); await tick();
  const initial = a.get('transform-form').handlers.submit({ preventDefault() {} });
  a.transform.resolve(output); await initial;
  assert.equal(a.get('tx-result').hidden, false);
  assert.equal(a.live.size, 1);
  const replacement = a.queueTransform();
  a.get('tx-width').value = '400';
  const pending = a.get('transform-form').handlers.submit({ preventDefault() {} });
  assert.equal(a.get('tx-result').hidden, true);
  assert.equal(a.get('tx-download-link').href, undefined);
  assert.equal(a.get('tx-download-link').download, undefined);
  assert.equal(a.get('tx-preview-img').src, undefined);
  assert.equal(a.live.size, 0);
  assert.equal(a.get('report-section').hidden, false);
  replacement.resolve({ ...output, outputName: 'new-output.jpg' }); await pending;
  assert.equal(a.get('tx-result').hidden, false);
  assert.equal(a.get('tx-download-link').download, 'new-output.jpg');
  assert.equal(a.live.size, 1);
});

for (const bundle of BUNDLED_PROFILES) {
  test(`re-importing exported ${bundle.status} profile preserves both independently selectable copies`, async () => {
    const a = setup();
    a.input.files = []; a.input.handlers.change();
    const selector = a.get('profile-select');
    const exportBtn = a.get('export-profile-btn');
    const textarea = a.get('import-profile-text');
    const apply = a.get('apply-import-btn');
    selector.value = bundle.id;
    selector.handlers.change();
    exportBtn.handlers.click();
    const exported = await a.downloads[0].blob.text();
    let imported = { ...JSON.parse(exported), title: 'Local copy of bundled profile' };
    textarea.value = JSON.stringify(imported);
    apply.handlers.click();
    exportBtn.handlers.click();
    imported = JSON.parse(await a.downloads[1].blob.text());
    assert.equal(imported.id, bundle.id, 'export retains canonical JSON identity');
    assert.equal(imported.status, 'custom');
    assert.equal(selector.children.length, BUNDLED_PROFILES.length + 1);
    assert.equal(new Set(selector.children.map((/** @type {any} */ opt) => opt.value)).size, selector.children.length);
    assert.equal(selector.children.find((/** @type {any} */ opt) => opt.selected).value, `local:${bundle.id}`);

    selector.value = bundle.id;
    selector.handlers.change();
    exportBtn.handlers.click();
    assert.deepEqual(JSON.parse(await a.downloads[2].blob.text()), bundle);

    selector.value = `local:${bundle.id}`;
    selector.handlers.change();
    exportBtn.handlers.click();
    assert.deepEqual(JSON.parse(await a.downloads[3].blob.text()), imported);

    textarea.value = JSON.stringify({ ...imported, title: 'Edited local copy' });
    apply.handlers.click();
    assert.equal(selector.children.length, BUNDLED_PROFILES.length + 1, 're-import replaces only existing local copy');
    exportBtn.handlers.click();
    const replaced = JSON.parse(await a.downloads[4].blob.text());
    assert.equal(replaced.id, bundle.id);
    assert.equal(replaced.title, 'Edited local copy');
    assert.equal(replaced.status, 'custom');
    selector.value = bundle.id;
    selector.handlers.change();
    exportBtn.handlers.click();
    assert.deepEqual(JSON.parse(await a.downloads[5].blob.text()), bundle);
  });
}
