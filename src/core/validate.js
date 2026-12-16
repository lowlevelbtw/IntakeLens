// @ts-check
import { MECHANICAL_ONLY_NOTICE } from './limits.js';
import { PROFILE_STATUS_META } from './profile.js';

/**
 * Format exact byte count with human-readable presentation suffix.
 * Calculation always uses exact integer bytes.
 *
 * @param {number} bytes
 * @returns {string}
 */
export function formatBytes(bytes) {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${bytes} B (${(bytes / 1024).toFixed(2)} KiB)`;
  return `${bytes} B (${(bytes / (1024 * 1024)).toFixed(2)} MiB)`;
}

/**
 * Evaluate a single requirement from a validated profile against an inspected file.
 * Pure, deterministic, framework-independent.
 *
 * @param {import('./types.js').RequirementProfile} profile
 * @param {string} requirementId
 * @param {import('./types.js').InspectedFile} file
 * @returns {import('./types.js').ValidationReport}
 */
export function evaluateRequirement(profile, requirementId, file) {
  const requirement = profile.requirements.find((r) => r.id === requirementId);
  if (!requirement) {
    throw new Error(`Requirement "${requirementId}" not found in profile "${profile.id}".`);
  }

  /** @type {import('./types.js').RuleResult[]} */
  const results = [];

  // 0. Profile lifecycle advisory (never conflate fictional/custom/expired/withdrawn with verified)
  if (profile.status !== 'verified') {
    const meta = PROFILE_STATUS_META[profile.status];
    results.push({
      ruleId: 'profile-status',
      status: 'warning',
      message: `Profile status is "${profile.status}" (${meta.label}).`,
      actual: profile.status,
      expected: 'verified (for maintainer-checked official sources)',
      explanation: meta.summary,
    });
  }

  // 1. Resource cap enforcement (A-018)
  if (file.capExceeded) {
    results.push({
      ruleId: 'resource-limit',
      status: 'fail',
      message: file.capExceeded.message,
      actual: file.capExceeded.actual,
      expected: `<= ${file.capExceeded.limit}`,
      explanation:
        'Processing stopped before expensive decoding to protect browser memory.',
    });
  }

  // 2. File format signature check (A-010, A-011)
  const expectedFormats = requirement.allowedFormats.join(', ');
  if (file.capExceeded && file.capExceeded.kind === 'file_bytes') {
    results.push({
      ruleId: 'format-signature',
      status: 'not_checked',
      message: 'Format signature was not checked because the file exceeded the byte-size cap.',
      expected: expectedFormats,
      limitation: 'File exceeded maximum local inspection size limit.',
    });
  } else if (file.detectedFormat === 'unknown') {
    results.push({
      ruleId: 'format-signature',
      status: 'fail',
      message: 'File signature does not match supported formats (JPEG, PNG, or PDF).',
      actual: 'unknown',
      expected: expectedFormats,
      explanation:
        'Format is checked from actual file header bytes, not filename extension or browser MIME.',
    });
  } else if (requirement.allowedFormats.includes(file.detectedFormat)) {
    results.push({
      ruleId: 'format-signature',
      status: 'pass',
      message: `Detected ${file.detectedFormat.toUpperCase()} signature is allowed.`,
      actual: file.detectedFormat,
      expected: expectedFormats,
    });
  } else {
    results.push({
      ruleId: 'format-signature',
      status: 'fail',
      message: `Detected ${file.detectedFormat.toUpperCase()} signature is not allowed by this requirement.`,
      actual: file.detectedFormat,
      expected: expectedFormats,
    });
  }

  // 3. Extension / MIME vs signature disagreement (A-012)
  if (!file.capExceeded || file.capExceeded.kind !== 'file_bytes') {
    const mismatches = [];
    if (file.extensionFormat !== 'unknown' && file.extensionFormat !== file.detectedFormat) {
      mismatches.push(`filename extension suggests ${file.extensionFormat}`);
    }
    if (file.mimeFormat !== 'unknown' && file.mimeFormat !== file.detectedFormat) {
      mismatches.push(`browser MIME "${file.declaredMime}" suggests ${file.mimeFormat}`);
    }
    if (mismatches.length > 0) {
      results.push({
        ruleId: 'metadata-consistency',
        status: 'warning',
        message: `File metadata disagrees with detected byte signature (${file.detectedFormat}).`,
        actual: mismatches.join('; '),
        expected: `Matches detected signature (${file.detectedFormat})`,
        explanation:
          'Some upload portals reject files whose extension or MIME type does not match their actual bytes.',
      });
    }
  }

  // 4. Byte-size bounds (inclusive, exact integer bytes) (A-013)
  if (requirement.minBytes !== undefined || requirement.maxBytes !== undefined) {
    const minB = requirement.minBytes;
    const maxB = requirement.maxBytes;
    const expectedParts = [];
    if (minB !== undefined) expectedParts.push(`>= ${formatBytes(minB)}`);
    if (maxB !== undefined) expectedParts.push(`<= ${formatBytes(maxB)}`);
    const expectedStr = expectedParts.join(' and ');

    if (!Number.isInteger(file.size) || file.size < 0) {
      results.push({
        ruleId: 'size-bytes',
        status: 'not_checked',
        message: 'File byte size could not be measured.',
        expected: expectedStr,
      });
    } else {
      const belowMin = minB !== undefined && file.size < minB;
      const aboveMax = maxB !== undefined && file.size > maxB;
      if (!belowMin && !aboveMax) {
        results.push({
          ruleId: 'size-bytes',
          status: 'pass',
          message: `File size (${formatBytes(file.size)}) is within allowed byte bounds.`,
          actual: file.size,
          expected: expectedStr,
        });
      } else {
        const reason = belowMin
          ? `File is ${minB - file.size} byte(s) smaller than minimum (${minB} B).`
          : `File is ${file.size - /** @type {number} */ (maxB)} byte(s) larger than maximum (${maxB} B).`;
        results.push({
          ruleId: 'size-bytes',
          status: 'fail',
          message: reason,
          actual: file.size,
          expected: expectedStr,
          explanation: 'Size limits are inclusive exact byte counts.',
        });
      }
    }
  }

  // 5. Raster dimension rules (A-014, A-016, A-017)
  const hasWidthRule =
    requirement.exactWidth !== undefined ||
    requirement.minWidth !== undefined ||
    requirement.maxWidth !== undefined;
  const hasHeightRule =
    requirement.exactHeight !== undefined ||
    requirement.minHeight !== undefined ||
    requirement.maxHeight !== undefined;

  if (hasWidthRule || hasHeightRule) {
    const widthExpected = describeDimensionConstraint(
      'width',
      requirement.exactWidth,
      requirement.minWidth,
      requirement.maxWidth
    );
    const heightExpected = describeDimensionConstraint(
      'height',
      requirement.exactHeight,
      requirement.minHeight,
      requirement.maxHeight
    );

    if (file.detectedFormat === 'pdf') {
      if (hasWidthRule) {
        results.push({
          ruleId: 'image-width',
          status: 'not_checked',
          message: 'Pixel width is not checked for PDF files.',
          expected: widthExpected,
          limitation: 'First-release PDF checks cover signature and byte size only.',
        });
      }
      if (hasHeightRule) {
        results.push({
          ruleId: 'image-height',
          status: 'not_checked',
          message: 'Pixel height is not checked for PDF files.',
          expected: heightExpected,
          limitation: 'First-release PDF checks cover signature and byte size only.',
        });
      }
    } else if (
      file.capExceeded ||
      file.detectedFormat === 'unknown' ||
      file.preflightError ||
      file.decodeError ||
      typeof file.width !== 'number' ||
      typeof file.height !== 'number' ||
      !Number.isInteger(file.width) ||
      !Number.isInteger(file.height) ||
      file.width < 1 ||
      file.height < 1
    ) {
      const reason = file.capExceeded
        ? 'Image was not decoded because a resource limit was exceeded.'
        : file.preflightError
          ? `Image was not decoded for safety: ${file.preflightError}`
        : file.decodeError
          ? `Image could not be decoded: ${file.decodeError}`
          : file.detectedFormat === 'unknown'
            ? 'Image dimensions cannot be checked for an unknown file format.'
            : 'Image dimensions were not available from the decoder.';
      if (hasWidthRule) {
        results.push({
          ruleId: 'image-width',
          status: 'not_checked',
          message: reason,
          expected: widthExpected,
          limitation: 'Undecodable or unsupported files never pass dimension checks.',
        });
      }
      if (hasHeightRule) {
        results.push({
          ruleId: 'image-height',
          status: 'not_checked',
          message: reason,
          expected: heightExpected,
          limitation: 'Undecodable or unsupported files never pass dimension checks.',
        });
      }
    } else {
      if (hasWidthRule) {
        const wOk = checkDimensionValue(
          file.width,
          requirement.exactWidth,
          requirement.minWidth,
          requirement.maxWidth
        );
        results.push({
          ruleId: 'image-width',
          status: wOk ? 'pass' : 'fail',
          message: wOk
            ? `Image width (${file.width} px) matches requirement.`
            : `Image width is ${file.width} px, expected ${widthExpected}.`,
          actual: file.width,
          expected: widthExpected,
        });
      }
      if (hasHeightRule) {
        const hOk = checkDimensionValue(
          file.height,
          requirement.exactHeight,
          requirement.minHeight,
          requirement.maxHeight
        );
        results.push({
          ruleId: 'image-height',
          status: hOk ? 'pass' : 'fail',
          message: hOk
            ? `Image height (${file.height} px) matches requirement.`
            : `Image height is ${file.height} px, expected ${heightExpected}.`,
          actual: file.height,
          expected: heightExpected,
        });
      }
    }
  } else if (file.preflightError || file.decodeError) {
    results.push({
      ruleId: 'image-integrity',
      status: 'not_checked',
      message: file.preflightError
        ? `Image header could not be safely verified before decode: ${file.preflightError}`
        : `Image could not be decoded: ${file.decodeError}`,
      limitation: 'Corrupt, truncated, or preflight-blocked images are never silently treated as fully verified.',
    });
  } else if (file.detectedFormat === 'pdf') {
    results.push({
      ruleId: 'pdf-scope',
      status: 'not_checked',
      message: 'PDF content checks (page count, text, PDF/A, encryption) are not performed.',
      limitation: 'First-release PDF support is limited to signature identification and byte-size rules.',
    });
  }

  const summary = { pass: 0, fail: 0, warning: 0, notChecked: 0 };
  for (const r of results) {
    if (r.status === 'pass') summary.pass++;
    else if (r.status === 'fail') summary.fail++;
    else if (r.status === 'warning') summary.warning++;
    else summary.notChecked++;
  }

  return {
    profileId: profile.id,
    profileVersion: profile.version,
    profileStatus: profile.status,
    requirementId: requirement.id,
    requirementLabel: requirement.label,
    fileName: file.name,
    fileSizeBytes: file.size,
    detectedFormat: file.detectedFormat,
    results,
    summary,
    mechanicalOnlyNotice: MECHANICAL_ONLY_NOTICE,
  };
}

/**
 * @param {string} axis
 * @param {number | undefined} exact
 * @param {number | undefined} min
 * @param {number | undefined} max
 * @returns {string}
 */
function describeDimensionConstraint(axis, exact, min, max) {
  if (exact !== undefined) return `exact ${exact} px ${axis}`;
  const parts = [];
  if (min !== undefined) parts.push(`>= ${min} px`);
  if (max !== undefined) parts.push(`<= ${max} px`);
  return `${parts.join(' and ')} ${axis}`;
}

/**
 * @param {number} value
 * @param {number | undefined} exact
 * @param {number | undefined} min
 * @param {number | undefined} max
 * @returns {boolean}
 */
function checkDimensionValue(value, exact, min, max) {
  if (exact !== undefined && value !== exact) return false;
  if (min !== undefined && value < min) return false;
  if (max !== undefined && value > max) return false;
  return true;
}
