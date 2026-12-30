// @ts-check
import {
  RESOURCE_LIMITS,
  PROFILE_STATUS_META,
  evaluateRequirement,
  formatBytes,
  isSafeHttpUrl,
  parseProfileJson,
  sanitizeImportedProfile,
  validateProfile,
} from '../index.js';
import { inspectLocalFile, transformAndRevalidateImage } from '../browser/index.js';
import { BUNDLED_PROFILES } from './bundled-profiles.js';

/** @type {import('../core/types.js').RequirementProfile[]} */
const profiles = [...BUNDLED_PROFILES];
let activeProfile = profiles[0];
let activeRequirementId = activeProfile.requirements[0].id;
/** @type {File | null} */
let selectedFile = null;
/** @type {import('../core/types.js').InspectedFile | null} */
let lastInspection = null;
/** @type {import('../core/types.js').ValidationReport | null} */
let lastReport = null;
/** @type {string | null} */
let activeOutputUrl = null;
let inspectionSequence = 0;
let transformSequence = 0;
let inspectionErrorVisible = false;
let profileImportSequence = 0;

// DOM refs
const liveStatus = /** @type {HTMLElement} */ (document.getElementById('live-status'));
const errorBanner = /** @type {HTMLElement} */ (document.getElementById('error-banner'));
const profileSelect = /** @type {HTMLSelectElement} */ (document.getElementById('profile-select'));
const requirementSelect = /** @type {HTMLSelectElement} */ (document.getElementById('requirement-select'));
const profileMeta = /** @type {HTMLElement} */ (document.getElementById('profile-meta'));
const toggleCustomBtn = /** @type {HTMLButtonElement} */ (document.getElementById('toggle-custom-btn'));
const toggleImportBtn = /** @type {HTMLButtonElement} */ (document.getElementById('toggle-import-btn'));
const exportProfileBtn = /** @type {HTMLButtonElement} */ (document.getElementById('export-profile-btn'));
const customPanel = /** @type {HTMLFormElement} */ (document.getElementById('custom-profile-panel'));
const importPanel = /** @type {HTMLElement} */ (document.getElementById('import-profile-panel'));
const importFileInput = /** @type {HTMLInputElement} */ (document.getElementById('import-profile-file'));
const importTextArea = /** @type {HTMLTextAreaElement} */ (document.getElementById('import-profile-text'));
const applyImportBtn = /** @type {HTMLButtonElement} */ (document.getElementById('apply-import-btn'));
const fileInput = /** @type {HTMLInputElement} */ (document.getElementById('file-input'));
const fileSummary = /** @type {HTMLElement} */ (document.getElementById('file-summary'));
const reportSection = /** @type {HTMLElement} */ (document.getElementById('report-section'));
const mechanicalNotice = /** @type {HTMLElement} */ (document.getElementById('mechanical-notice'));
const reportSummary = /** @type {HTMLElement} */ (document.getElementById('report-summary'));
const reportTbody = /** @type {HTMLElement} */ (document.getElementById('report-tbody'));
const exportReportBtn = /** @type {HTMLButtonElement} */ (document.getElementById('export-report-btn'));
const transformSection = /** @type {HTMLElement} */ (document.getElementById('transform-section'));
const transformForm = /** @type {HTMLFormElement} */ (document.getElementById('transform-form'));
const txWidth = /** @type {HTMLInputElement} */ (document.getElementById('tx-width'));
const txHeight = /** @type {HTMLInputElement} */ (document.getElementById('tx-height'));
const txFormat = /** @type {HTMLSelectElement} */ (document.getElementById('tx-format'));
const txFit = /** @type {HTMLSelectElement} */ (document.getElementById('tx-fit'));
const txQualityField = /** @type {HTMLElement} */ (document.getElementById('tx-quality-field'));
const txQuality = /** @type {HTMLInputElement} */ (document.getElementById('tx-quality'));
const txQualityValue = /** @type {HTMLElement} */ (document.getElementById('tx-quality-value'));
const txPngNote = /** @type {HTMLElement} */ (document.getElementById('tx-png-note'));
const txError = /** @type {HTMLElement} */ (document.getElementById('tx-error'));
const txResult = /** @type {HTMLElement} */ (document.getElementById('tx-result'));
const txOutputMeta = /** @type {HTMLElement} */ (document.getElementById('tx-output-meta'));
const txPreviewImg = /** @type {HTMLImageElement} */ (document.getElementById('tx-preview-img'));
const txDownloadLink = /** @type {HTMLAnchorElement} */ (document.getElementById('tx-download-link'));
const txReportSummary = /** @type {HTMLElement} */ (document.getElementById('tx-report-summary'));
const txReportTbody = /** @type {HTMLElement} */ (document.getElementById('tx-report-tbody'));

/**
 * @param {string} msg
 */
function announce(msg) {
  liveStatus.textContent = '';
  // Force screen reader re-announcement on identical consecutive messages
  requestAnimationFrame(() => {
    liveStatus.textContent = msg;
  });
}

/**
 * @param {string | null} msg
 * @param {boolean} [inspectionError]
 */
function showError(msg, inspectionError = false) {
  inspectionErrorVisible = Boolean(msg && inspectionError);
  if (!msg) {
    errorBanner.hidden = true;
    errorBanner.textContent = '';
    return;
  }
  errorBanner.textContent = msg;
  errorBanner.hidden = false;
  errorBanner.focus();
}

function revokeActiveOutputUrl() {
  if (activeOutputUrl) {
    URL.revokeObjectURL(activeOutputUrl);
    activeOutputUrl = null;
  }
  txPreviewImg.removeAttribute('src');
  txDownloadLink.removeAttribute('href');
  txDownloadLink.removeAttribute('download');
}

/**
 * @param {string} status
 * @returns {string}
 */
function statusBadgeClass(status) {
  if (status === 'pass' || status === 'verified') return 'badge badge-pass';
  if (status === 'fail' || status === 'withdrawn' || status === 'expired') return 'badge badge-fail';
  if (status === 'warning' || status === 'fictional' || status === 'custom' || status === 'community') {
    return 'badge badge-warning';
  }
  return 'badge badge-neutral';
}

/**
 * @param {HTMLElement} parent
 * @param {string} term
 * @param {string | Node} value
 */
function addMetaRow(parent, term, value) {
  const dt = document.createElement('dt');
  dt.textContent = term;
  const dd = document.createElement('dd');
  if (typeof value === 'string') {
    dd.textContent = value;
  } else {
    dd.appendChild(value);
  }
  parent.appendChild(dt);
  parent.appendChild(dd);
}

/**
 * Keep a local copy of a bundled profile selectable without changing its
 * exported profile ID. The colon is outside the profile ID grammar.
 * @param {import('../core/types.js').RequirementProfile} profile
 * @returns {string}
 */
function profileSelectionValue(profile) {
  const isLocalCopy = !BUNDLED_PROFILES.includes(profile) &&
    BUNDLED_PROFILES.some((bundled) => bundled.id === profile.id);
  return isLocalCopy ? `local:${profile.id}` : profile.id;
}

function renderProfileSelectors() {
  profileSelect.replaceChildren();
  for (const p of profiles) {
    const opt = document.createElement('option');
    opt.value = profileSelectionValue(p);
    opt.textContent = `${p.title} [${p.status}]`;
    if (p === activeProfile) opt.selected = true;
    profileSelect.appendChild(opt);
  }

  requirementSelect.replaceChildren();
  for (const req of activeProfile.requirements) {
    const opt = document.createElement('option');
    opt.value = req.id;
    opt.textContent = `${req.label} (${req.allowedFormats.join(', ').toUpperCase()})`;
    if (req.id === activeRequirementId) opt.selected = true;
    requirementSelect.appendChild(opt);
  }
}

function renderProfileMeta() {
  profileMeta.replaceChildren();
  const dl = document.createElement('dl');
  dl.className = 'meta-dl';

  const statusSpan = document.createElement('span');
  statusSpan.className = statusBadgeClass(activeProfile.status);
  const statusInfo = PROFILE_STATUS_META[activeProfile.status];
  statusSpan.textContent = `${activeProfile.status.toUpperCase()} — ${statusInfo.label}`;

  addMetaRow(dl, 'Status', statusSpan);
  addMetaRow(dl, 'Profile ID', `${activeProfile.id} (v${activeProfile.version}, schema ${activeProfile.schemaVersion})`);
  addMetaRow(dl, 'Description', activeProfile.description);
  addMetaRow(dl, 'Status meaning', statusInfo.summary);
  if (activeProfile.cycle) addMetaRow(dl, 'Cycle', activeProfile.cycle);
  if (activeProfile.issuingAuthority) addMetaRow(dl, 'Authority', activeProfile.issuingAuthority);
  if (activeProfile.validFrom || activeProfile.validUntil) {
    addMetaRow(
      dl,
      'Validity window',
      `${activeProfile.validFrom || 'unspecified'} to ${activeProfile.validUntil || 'unspecified'}`
    );
  }
  if (activeProfile.provenance?.lastVerifiedAt) {
    addMetaRow(dl, 'Last verified', activeProfile.provenance.lastVerifiedAt);
  }
  if (activeProfile.provenance?.reviewer) {
    addMetaRow(dl, 'Reviewer', activeProfile.provenance.reviewer);
  }
  if (activeProfile.provenance?.reviewNotes) {
    addMetaRow(dl, 'Verification note', activeProfile.provenance.reviewNotes);
  }

  if (Array.isArray(activeProfile.sources) && activeProfile.sources.length > 0) {
    const list = document.createElement('ul');
    list.style.margin = '0';
    list.style.paddingLeft = '18px';
    for (const src of activeProfile.sources) {
      const li = document.createElement('li');
      if (isSafeHttpUrl(src.url)) {
        const a = document.createElement('a');
        a.href = src.url;
        a.target = '_blank';
        a.rel = 'noopener noreferrer';
        a.textContent = src.title;
        li.appendChild(a);
      } else {
        const span = document.createElement('span');
        span.textContent = src.title;
        li.appendChild(span);
      }
      const metaText = document.createTextNode(
        ` — ${src.publisher} (${src.locator}, retrieved ${src.retrievedAt})`
      );
      li.appendChild(metaText);
      list.appendChild(li);
    }
    addMetaRow(dl, 'Sources', list);
  } else {
    addMetaRow(dl, 'Sources', 'None recorded (not an official verified source)');
  }

  profileMeta.appendChild(dl);
}

/**
 * @param {import('../core/types.js').ValidationReport} report
 * @param {HTMLElement} summaryEl
 * @param {HTMLElement} tbodyEl
 */
function renderReportTable(report, summaryEl, tbodyEl) {
  summaryEl.replaceChildren();
  const badges = [
    [`Pass: ${report.summary.pass}`, 'badge badge-pass'],
    [`Fail: ${report.summary.fail}`, 'badge badge-fail'],
    [`Warning: ${report.summary.warning}`, 'badge badge-warning'],
    [`Not checked: ${report.summary.notChecked}`, 'badge badge-neutral'],
  ];
  for (const [text, cls] of badges) {
    const span = document.createElement('span');
    span.className = cls;
    span.textContent = text;
    summaryEl.appendChild(span);
  }

  tbodyEl.replaceChildren();
  for (const r of report.results) {
    const tr = document.createElement('tr');

    const tdRule = document.createElement('td');
    tdRule.textContent = r.ruleId;

    const tdStatus = document.createElement('td');
    const stBadge = document.createElement('span');
    stBadge.className = statusBadgeClass(r.status);
    stBadge.textContent = r.status;
    tdStatus.appendChild(stBadge);

    const tdActual = document.createElement('td');
    tdActual.textContent = r.actual !== undefined ? String(r.actual) : '—';

    const tdExpected = document.createElement('td');
    tdExpected.textContent = r.expected || '—';

    const tdMsg = document.createElement('td');
    const pMain = document.createElement('div');
    pMain.textContent = r.message;
    tdMsg.appendChild(pMain);
    if (r.explanation) {
      const pExp = document.createElement('div');
      pExp.className = 'hint';
      pExp.textContent = r.explanation;
      tdMsg.appendChild(pExp);
    }
    if (r.limitation) {
      const pLim = document.createElement('div');
      pLim.className = 'hint';
      pLim.textContent = `Limitation: ${r.limitation}`;
      tdMsg.appendChild(pLim);
    }

    tr.append(tdRule, tdStatus, tdActual, tdExpected, tdMsg);
    tbodyEl.appendChild(tr);
  }
}

function syncTransformDefaults() {
  const req = activeProfile.requirements.find((r) => r.id === activeRequirementId);
  if (!req || !lastInspection) return;
  const isRaster =
    (lastInspection.detectedFormat === 'jpeg' || lastInspection.detectedFormat === 'png') &&
    !lastInspection.capExceeded &&
    !lastInspection.preflightError &&
    !lastInspection.decodeError;

  transformSection.hidden = !isRaster;
  if (!isRaster) {
    revokeActiveOutputUrl();
    txResult.hidden = true;
    return;
  }

  txWidth.value = String(req.exactWidth || req.minWidth || req.maxWidth || lastInspection.width || 200);
  txHeight.value = String(req.exactHeight || req.minHeight || req.maxHeight || lastInspection.height || 200);
  if (req.allowedFormats.includes('jpeg')) {
    txFormat.value = 'jpeg';
  } else if (req.allowedFormats.includes('png')) {
    txFormat.value = 'png';
  }
  updateQualityVisibility();
}

function updateQualityVisibility() {
  const isJpeg = txFormat.value === 'jpeg';
  txQualityField.hidden = !isJpeg;
  txPngNote.hidden = isJpeg;
}

async function runInspectionAndReport() {
  if (!selectedFile) return;
  const seq = ++inspectionSequence;
  // The previous report belongs to the old file or requirement. Do not allow
  // it to be exported, or its transform settings reused, during inspection.
  lastInspection = null;
  lastReport = null;
  fileSummary.hidden = true;
  reportSection.hidden = true;
  transformSection.hidden = true;
  showError(null);
  txError.hidden = true;
  txResult.hidden = true;
  revokeActiveOutputUrl();

  /** @type {import('../core/types.js').InspectedFile} */
  let inspected;
  try {
    inspected = await inspectLocalFile(selectedFile);
  } catch (err) {
    if (seq !== inspectionSequence) return;
    showError(`Could not inspect selected file: ${err instanceof Error ? err.message : String(err)}`, true);
    return;
  }
  // Ignore stale async results if user selected another file rapidly
  if (seq !== inspectionSequence) return;

  lastInspection = inspected;
  const report = evaluateRequirement(activeProfile, activeRequirementId, inspected);
  lastReport = report;

  fileSummary.replaceChildren();
  const dl = document.createElement('dl');
  dl.className = 'meta-dl';
  addMetaRow(dl, 'Filename', inspected.name);
  addMetaRow(dl, 'Actual size', formatBytes(inspected.size));
  addMetaRow(dl, 'Detected signature', inspected.detectedFormat.toUpperCase());
  if (inspected.width && inspected.height) {
    addMetaRow(dl, 'Measured dimensions', `${inspected.width} x ${inspected.height} px`);
  }
  fileSummary.appendChild(dl);
  fileSummary.hidden = false;

  mechanicalNotice.textContent = report.mechanicalOnlyNotice;
  renderReportTable(report, reportSummary, reportTbody);
  reportSection.hidden = false;
  syncTransformDefaults();

  announce(
    `Validation complete for ${inspected.name}: ${report.summary.pass} passed, ${report.summary.fail} failed, ${report.summary.warning} warnings, ${report.summary.notChecked} not checked.`
  );
}

/**
 * @param {string} filename
 * @param {unknown} data
 */
function downloadJsonFile(filename, data) {
  const blob = new Blob([JSON.stringify(data, null, 2) + '\n'], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

// Event bindings
profileSelect.addEventListener('change', () => {
  const found = profiles.find((p) => profileSelectionValue(p) === profileSelect.value);
  if (!found) return;
  activeProfile = found;
  activeRequirementId = activeProfile.requirements[0].id;
  renderProfileSelectors();
  renderProfileMeta();
  if (selectedFile) runInspectionAndReport();
});

requirementSelect.addEventListener('change', () => {
  activeRequirementId = requirementSelect.value;
  if (selectedFile) runInspectionAndReport();
});

toggleCustomBtn.addEventListener('click', () => {
  const nextHidden = !customPanel.hidden;
  customPanel.hidden = nextHidden;
  toggleCustomBtn.setAttribute('aria-expanded', String(!nextHidden));
  if (!nextHidden) {
    importPanel.hidden = true;
    toggleImportBtn.setAttribute('aria-expanded', 'false');
    document.getElementById('custom-title')?.focus();
  }
});

toggleImportBtn.addEventListener('click', () => {
  const nextHidden = !importPanel.hidden;
  importPanel.hidden = nextHidden;
  toggleImportBtn.setAttribute('aria-expanded', String(!nextHidden));
  if (!nextHidden) {
    customPanel.hidden = true;
    toggleCustomBtn.setAttribute('aria-expanded', 'false');
    importTextArea.focus();
  }
});

exportProfileBtn.addEventListener('click', () => {
  downloadJsonFile(`${activeProfile.id}-v${activeProfile.version}.json`, activeProfile);
});

exportReportBtn.addEventListener('click', () => {
  if (!lastReport) return;
  downloadJsonFile(`intakelens-report-${lastReport.profileId}.json`, lastReport);
});

customPanel.addEventListener('submit', (ev) => {
  ev.preventDefault();
  showError(null);
  const title = /** @type {HTMLInputElement} */ (document.getElementById('custom-title')).value.trim();
  const label = /** @type {HTMLInputElement} */ (document.getElementById('custom-req-label')).value.trim();
  const formatChecks = Array.from(
    customPanel.querySelectorAll('input[name="custom-format"]:checked')
  ).map((el) => /** @type {HTMLInputElement} */ (el).value);

  /** @param {string} id */
  const parseOptInt = (id) => {
    const val = /** @type {HTMLInputElement} */ (document.getElementById(id)).value.trim();
    return val === '' ? undefined : Number(val);
  };

  /** @type {Record<string, unknown>} */
  const reqObj = {
    id: 'custom-rule',
    label: label || 'Custom file rule',
    allowedFormats: formatChecks,
  };
  const minBytes = parseOptInt('custom-min-bytes');
  const maxBytes = parseOptInt('custom-max-bytes');
  const exactWidth = parseOptInt('custom-exact-w');
  const exactHeight = parseOptInt('custom-exact-h');
  if (minBytes !== undefined) reqObj.minBytes = minBytes;
  if (maxBytes !== undefined) reqObj.maxBytes = maxBytes;
  if (exactWidth !== undefined) reqObj.exactWidth = exactWidth;
  if (exactHeight !== undefined) reqObj.exactHeight = exactHeight;

  const customId = `custom-${Date.now().toString(36)}`;
  const candidate = {
    schemaVersion: '1.0',
    id: customId,
    version: '1.0.0',
    title: title || 'Custom Local Profile',
    description: 'User-defined custom local profile. Unverified.',
    status: 'custom',
    requirements: [reqObj],
    provenance: {
      verificationStatus: 'unverified',
      reviewNotes: 'Created locally by user.',
    },
  };

  const parsed = validateProfile(candidate);
  if (!parsed.ok || !parsed.profile) {
    showError(parsed.errors.map((e) => `${e.path}: ${e.message}`).join(' | '));
    return;
  }

  profiles.push(parsed.profile);
  activeProfile = parsed.profile;
  activeRequirementId = parsed.profile.requirements[0].id;
  renderProfileSelectors();
  renderProfileMeta();
  customPanel.hidden = true;
  toggleCustomBtn.setAttribute('aria-expanded', 'false');
  announce(`Loaded custom profile ${parsed.profile.title}.`);
  if (selectedFile) runInspectionAndReport();
});

importFileInput.addEventListener('change', async () => {
  const seq = ++profileImportSequence;
  applyImportBtn.disabled = false;
  const f = importFileInput.files?.[0];
  if (!f) return;
  // A newly selected file replaces the previous draft. Do not apply the
  // previous text while its replacement is being read.
  importTextArea.value = '';
  if (f.size > RESOURCE_LIMITS.MAX_PROFILE_JSON_BYTES) {
    showError(
      `Profile JSON file (${f.size} bytes) exceeds the ${RESOURCE_LIMITS.MAX_PROFILE_JSON_BYTES}-byte import limit.`
    );
    importFileInput.value = '';
    return;
  }
  showError(null);
  applyImportBtn.disabled = true;
  try {
    const text = await f.text();
    if (seq !== profileImportSequence) return;
    importTextArea.value = text;
  } catch (err) {
    if (seq !== profileImportSequence) return;
    showError(
      `Could not read selected profile JSON file: ${err instanceof Error ? err.message : String(err)}`
    );
    importFileInput.value = '';
  } finally {
    if (seq === profileImportSequence) applyImportBtn.disabled = false;
  }
});

importTextArea.addEventListener('input', () => {
  // Manual edits supersede pending file reads.
  profileImportSequence++;
  importFileInput.value = '';
  applyImportBtn.disabled = false;
});

applyImportBtn.addEventListener('click', () => {
  if (applyImportBtn.disabled) return;
  showError(null);
  const parsed = parseProfileJson(importTextArea.value);
  if (!parsed.ok || !parsed.profile) {
    showError(parsed.errors.map((e) => `${e.path}: ${e.message}`).join(' | '));
    return;
  }
  const sanitized = sanitizeImportedProfile(parsed.profile);
  const importedProfile = sanitized.profile;
  // Replace previous local imports only. A bundled profile remains available
  // even if the user edits and re-imports its exported JSON.
  const existingIdx = profiles.findIndex((p) =>
    !BUNDLED_PROFILES.includes(p) && p.id === importedProfile.id
  );
  if (existingIdx >= 0) {
    profiles[existingIdx] = importedProfile;
  } else {
    profiles.push(importedProfile);
  }
  activeProfile = importedProfile;
  activeRequirementId = importedProfile.requirements[0].id;
  renderProfileSelectors();
  renderProfileMeta();
  importPanel.hidden = true;
  toggleImportBtn.setAttribute('aria-expanded', 'false');
  announce(
    sanitized.wasDowngraded
      ? `Imported local profile ${importedProfile.title} (downgraded from ${sanitized.originalStatus} to unverified custom).`
      : `Imported local profile ${importedProfile.title} (not independently verified).`
  );
  if (selectedFile) runInspectionAndReport();
});

const fileDropzone = document.getElementById('file-dropzone');
if (fileDropzone) {
  fileDropzone.addEventListener('dragover', (ev) => {
    ev.preventDefault();
    fileDropzone.classList.add('is-dragover');
  });
  fileDropzone.addEventListener('dragleave', () => {
    fileDropzone.classList.remove('is-dragover');
  });
  fileDropzone.addEventListener('drop', (ev) => {
    ev.preventDefault();
    fileDropzone.classList.remove('is-dragover');
    const dropped = ev.dataTransfer?.files?.[0] || null;
    if (!dropped) return;
    // The chooser may still contain the previous file. Clear it so it does
    // not misidentify the dropped document or suppress reselecting that file.
    fileInput.value = '';
    selectedFile = dropped;
    runInspectionAndReport();
  });
}

fileInput.addEventListener('change', () => {
  selectedFile = fileInput.files?.[0] || null;
  if (!selectedFile) {
    // Invalidate any in-flight async inspection/transform (TLC AppAsyncSession ClearFile race fix)
    inspectionSequence++;
    transformSequence++;
    lastInspection = null;
    lastReport = null;
    if (inspectionErrorVisible) showError(null);
    reportSection.hidden = true;
    transformSection.hidden = true;
    fileSummary.hidden = true;
    txResult.hidden = true;
    revokeActiveOutputUrl();
    return;
  }
  runInspectionAndReport();
});

txFormat.addEventListener('change', updateQualityVisibility);
txQuality.addEventListener('input', () => {
  txQualityValue.textContent = Number(txQuality.value).toFixed(2);
});

transformForm.addEventListener('submit', async (ev) => {
  ev.preventDefault();
  if (!selectedFile || !lastInspection || transformSection.hidden) return;
  const txSeq = ++transformSequence;
  const inspSeq = inspectionSequence;
  // Once a new resize starts, the previous output is no longer current.
  revokeActiveOutputUrl();
  txResult.hidden = true;
  txError.hidden = true;
  txError.textContent = '';

  try {
    const res = await transformAndRevalidateImage({
      file: selectedFile,
      profile: activeProfile,
      requirementId: activeRequirementId,
      targetWidth: Number(txWidth.value),
      targetHeight: Number(txHeight.value),
      outputFormat: /** @type {'jpeg' | 'png'} */ (txFormat.value),
      fitMode: /** @type {'contain' | 'cover' | 'stretch'} */ (txFit.value),
      quality: Number(txQuality.value),
    });

    if (txSeq !== transformSequence || inspSeq !== inspectionSequence) return;
    revokeActiveOutputUrl();
    activeOutputUrl = URL.createObjectURL(res.outputBlob);
    txPreviewImg.src = activeOutputUrl;
    txDownloadLink.href = activeOutputUrl;
    txDownloadLink.download = res.outputName;

    txOutputMeta.replaceChildren();
    const dl = document.createElement('dl');
    dl.className = 'meta-dl';
    addMetaRow(dl, 'Output filename', res.outputName);
    addMetaRow(dl, 'Output size', formatBytes(res.outputInspection.size));
    addMetaRow(
      dl,
      'Output dimensions',
      `${res.outputInspection.width || '?'} x ${res.outputInspection.height || '?'} px`
    );
    addMetaRow(
      dl,
      'Parameters',
      `${res.parameters.outputFormat.toUpperCase()}, fit=${res.parameters.fitMode}` +
        (res.parameters.quality !== null ? `, quality=${res.parameters.quality}` : '')
    );
    txOutputMeta.appendChild(dl);

    renderReportTable(res.outputReport, txReportSummary, txReportTbody);
    txResult.hidden = false;
    announce(
      `Resized copy created and revalidated: ${res.outputReport.summary.pass} passed, ${res.outputReport.summary.fail} failed.`
    );
  } catch (err) {
    if (txSeq !== transformSequence || inspSeq !== inspectionSequence) return;
    revokeActiveOutputUrl();
    txResult.hidden = true;
    txError.textContent = err instanceof Error ? err.message : String(err);
    txError.hidden = false;
    txError.focus();
  }
});

window.addEventListener('pagehide', () => {
  profileImportSequence++;
  importFileInput.value = '';
  applyImportBtn.disabled = false;
  // A page may be suspended and restored from the back/forward cache.
  // Invalidate pending completions before releasing the current file session.
  inspectionSequence++;
  transformSequence++;
  selectedFile = null;
  fileInput.value = '';
  lastInspection = null;
  lastReport = null;
  if (inspectionErrorVisible) showError(null);
  fileSummary.hidden = true;
  reportSection.hidden = true;
  transformSection.hidden = true;
  txResult.hidden = true;
  txError.hidden = true;
  revokeActiveOutputUrl();
});

// Initial render
renderProfileSelectors();
renderProfileMeta();
updateQualityVisibility();
document.getElementById('main-content')?.setAttribute('data-app-ready', 'true');
