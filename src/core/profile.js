// @ts-check
import { RESOURCE_LIMITS } from './limits.js';

export const SUPPORTED_FORMATS = Object.freeze(['jpeg', 'png', 'pdf']);
export const PROFILE_STATUSES = Object.freeze([
  'fictional',
  'custom',
  'community',
  'verified',
  'expired',
  'withdrawn',
]);
export const VERIFICATION_STATUSES = Object.freeze([
  'unverified',
  'reviewed',
  'verified',
  'expired',
  'withdrawn',
]);

export const PROFILE_STATUS_META = Object.freeze({
  fictional: {
    label: 'Fictional (Demo Only)',
    summary: 'Synthetic demonstration data. Never an official portal requirement.',
  },
  custom: {
    label: 'Custom (Local)',
    summary: 'User-defined local profile. Unverified and not published.',
  },
  community: {
    label: 'Community (Unverified)',
    summary: 'Contributed with source metadata, but not independently verified by maintainers.',
  },
  verified: {
    label: 'Verified Against Cited Source',
    summary:
      'Listed mechanical fields were checked against the cited primary source on the recorded date. Does not imply endorsement or guaranteed acceptance.',
  },
  expired: {
    label: 'Expired',
    summary: 'Known validity window has ended or a newer official source supersedes this profile.',
  },
  withdrawn: {
    label: 'Withdrawn',
    summary: 'Removed from recommendation due to error, source withdrawal, or policy.',
  },
});

const ROOT_KEYS = new Set([
  '$schema',
  'schemaVersion',
  'id',
  'version',
  'title',
  'description',
  'status',
  'jurisdiction',
  'issuingAuthority',
  'application',
  'cycle',
  'validFrom',
  'validUntil',
  'requirements',
  'sources',
  'provenance',
]);

const REQUIREMENT_KEYS = new Set([
  'id',
  'label',
  'description',
  'allowedFormats',
  'minBytes',
  'maxBytes',
  'exactWidth',
  'exactHeight',
  'minWidth',
  'maxWidth',
  'minHeight',
  'maxHeight',
]);

const SOURCE_KEYS = new Set([
  'url',
  'title',
  'publisher',
  'retrievedAt',
  'locator',
  'supports',
  'notes',
]);

const PROVENANCE_KEYS = new Set([
  'verificationStatus',
  'lastVerifiedAt',
  'reviewer',
  'reviewNotes',
]);

const FORBIDDEN_KEYS = new Set(['__proto__', 'constructor', 'prototype']);
const ID_PATTERN = /^[a-z0-9][a-z0-9._-]{2,79}$/;
const REQ_ID_PATTERN = /^[a-z0-9][a-z0-9._-]{1,79}$/;
const SEMVER_PATTERN = /^[0-9]+\.[0-9]+\.[0-9]+$/;
const ISO_DATE_PATTERN = /^(\d{4})-(\d{2})-(\d{2})$/;
const ISO_DATETIME_PATTERN =
  /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2}):(\d{2})(?:\.\d{1,9})?(?:Z|[+-]\d{2}:\d{2})$/;

/**
 * @param {unknown} value
 * @returns {value is Record<string, unknown>}
 */
function isPlainObject(value) {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return false;
  const proto = Object.getPrototypeOf(value);
  return proto === Object.prototype || proto === null;
}

/**
 * @param {string} str
 * @returns {boolean}
 */
function isValidIsoDate(str) {
  const m = ISO_DATE_PATTERN.exec(str);
  if (!m) return false;
  const year = Number(m[1]);
  const month = Number(m[2]);
  const day = Number(m[3]);
  const d = new Date(Date.UTC(year, month - 1, day));
  return d.getUTCFullYear() === year && d.getUTCMonth() === month - 1 && d.getUTCDate() === day;
}

/**
 * @param {string} str
 * @returns {boolean}
 */
function isValidIsoDateTime(str) {
  const m = ISO_DATETIME_PATTERN.exec(str);
  if (!m) return false;
  if (!isValidIsoDate(`${m[1]}-${m[2]}-${m[3]}`)) return false;
  const hh = Number(m[4]);
  const mm = Number(m[5]);
  const ss = Number(m[6]);
  // The offset has its own hour and minute bounds (RFC 3339).
  const offset = /([+-])(\d{2}):(\d{2})$/.exec(str);
  const offsetValid = !offset || (Number(offset[2]) <= 23 && Number(offset[3]) <= 59);
  return hh <= 23 && mm <= 59 && ss <= 59 && offsetValid;
}

/**
 * @param {string} str
 * @returns {boolean}
 */
export function isSafeHttpUrl(str) {
  try {
    const u = new URL(str);
    return u.protocol === 'https:' || u.protocol === 'http:';
  } catch {
    return false;
  }
}

const RESERVED_EXACT_HOSTS = new Set([
  'example.com',
  'example.org',
  'example.net',
  'example.invalid',
  'localhost',
  '127.0.0.1',
  '0.0.0.0',
]);
const RESERVED_SUFFIXES = ['.example', '.test', '.invalid', '.localhost'];

/**
 * Detect RFC 2606 / RFC 6761 reserved, test, or loopback hosts that cannot serve as
 * primary official provenance for a verified registry profile.
 * Note: passing this check does NOT prove a domain is an official authority; human
 * primary-source review is always required.
 *
 * @param {string} urlStr
 * @returns {boolean}
 */
export function isReservedOrPlaceholderHost(urlStr) {
  try {
    const host = new URL(urlStr).hostname.toLowerCase().replace(/\.$/, '');
    if (RESERVED_EXACT_HOSTS.has(host)) return true;
    return RESERVED_SUFFIXES.some((sfx) => host.endsWith(sfx));
  } catch {
    return true;
  }
}

/**
 * @param {unknown} node
 * @param {number} depth
 * @param {number} maxDepth
 * @returns {boolean}
 */
function exceedsDepth(node, depth, maxDepth) {
  if (depth > maxDepth) return true;
  if (Array.isArray(node)) {
    for (const item of node) {
      if (exceedsDepth(item, depth + 1, maxDepth)) return true;
    }
  } else if (node !== null && typeof node === 'object') {
    for (const key of Object.keys(node)) {
      if (exceedsDepth(/** @type {Record<string, unknown>} */ (node)[key], depth + 1, maxDepth)) {
        return true;
      }
    }
  }
  return false;
}

/**
 * @param {Record<string, unknown>} obj
 * @param {Set<string>} allowed
 * @param {string} basePath
 * @param {import('./types.js').ProfileValidationError[]} errors
 */
function checkAllowedKeys(obj, allowed, basePath, errors) {
  for (const key of Object.keys(obj)) {
    if (FORBIDDEN_KEYS.has(key)) {
      errors.push({
        path: `${basePath}.${key}`,
        code: 'forbidden_key',
        message: `Forbidden key "${key}" is not allowed.`,
      });
    } else if (!allowed.has(key)) {
      errors.push({
        path: `${basePath}.${key}`,
        code: 'unknown_property',
        message: `Unknown property "${key}" is rejected by the strict schema.`,
      });
    }
  }
}

/**
 * @param {unknown} raw
 * @returns {import('./types.js').ParseProfileResult}
 */
export function validateProfile(raw) {
  /** @type {import('./types.js').ProfileValidationError[]} */
  const errors = [];

  if (exceedsDepth(raw, 0, RESOURCE_LIMITS.MAX_PROFILE_JSON_DEPTH)) {
    return {
      ok: false,
      errors: [
        {
          path: '$',
          code: 'max_depth_exceeded',
          message: `Profile nesting exceeds maximum allowed depth (${RESOURCE_LIMITS.MAX_PROFILE_JSON_DEPTH}).`,
        },
      ],
    };
  }

  if (!isPlainObject(raw)) {
    return {
      ok: false,
      errors: [{ path: '$', code: 'invalid_type', message: 'Profile must be a JSON object.' }],
    };
  }

  checkAllowedKeys(raw, ROOT_KEYS, '$', errors);

  if (raw.$schema !== undefined && typeof raw.$schema !== 'string') {
    errors.push({ path: '$.$schema', code: 'invalid_type', message: '$schema must be a string.' });
  }

  if (raw.schemaVersion !== '1.0') {
    errors.push({
      path: '$.schemaVersion',
      code: 'unsupported_schema_version',
      message: `Unsupported or missing schemaVersion "${String(raw.schemaVersion)}". Expected "1.0".`,
    });
  }

  if (typeof raw.id !== 'string' || !ID_PATTERN.test(raw.id)) {
    errors.push({
      path: '$.id',
      code: 'invalid_id',
      message: 'id must be 3-80 characters matching ^[a-z0-9][a-z0-9._-]{2,79}$.',
    });
  }

  if (typeof raw.version !== 'string' || !SEMVER_PATTERN.test(raw.version)) {
    errors.push({
      path: '$.version',
      code: 'invalid_version',
      message: 'version must follow MAJOR.MINOR.PATCH (e.g., "1.0.0").',
    });
  }

  if (typeof raw.title !== 'string' || raw.title.length < 1 || raw.title.length > 120) {
    errors.push({
      path: '$.title',
      code: 'invalid_title',
      message: 'title must be a non-empty string up to 120 characters.',
    });
  }

  if (
    typeof raw.description !== 'string' ||
    raw.description.length < 1 ||
    raw.description.length > 1000
  ) {
    errors.push({
      path: '$.description',
      code: 'invalid_description',
      message: 'description must be a non-empty string up to 1000 characters.',
    });
  }

  if (typeof raw.status !== 'string' || !PROFILE_STATUSES.includes(/** @type {any} */ (raw.status))) {
    errors.push({
      path: '$.status',
      code: 'invalid_status',
      message: `status must be one of: ${PROFILE_STATUSES.join(', ')}.`,
    });
  }

  /** @type {Array<[string, number]>} */
  const optionalStrings = [
    ['jurisdiction', 120],
    ['issuingAuthority', 200],
    ['application', 200],
    ['cycle', 120],
  ];
  for (const [field, maxLen] of optionalStrings) {
    const val = raw[field];
    if (val !== undefined && (typeof val !== 'string' || val.length > maxLen)) {
      errors.push({
        path: `$.${field}`,
        code: 'invalid_string',
        message: `${field} must be a string with at most ${maxLen} characters.`,
      });
    }
  }

  if (raw.validFrom !== undefined) {
    if (typeof raw.validFrom !== 'string' || !isValidIsoDate(raw.validFrom)) {
      errors.push({
        path: '$.validFrom',
        code: 'invalid_date',
        message: 'validFrom must be a valid YYYY-MM-DD date.',
      });
    }
  }
  if (raw.validUntil !== undefined) {
    if (typeof raw.validUntil !== 'string' || !isValidIsoDate(raw.validUntil)) {
      errors.push({
        path: '$.validUntil',
        code: 'invalid_date',
        message: 'validUntil must be a valid YYYY-MM-DD date.',
      });
    }
  }
  if (
    typeof raw.validFrom === 'string' &&
    typeof raw.validUntil === 'string' &&
    isValidIsoDate(raw.validFrom) &&
    isValidIsoDate(raw.validUntil) &&
    raw.validFrom > raw.validUntil
  ) {
    errors.push({
      path: '$.validUntil',
      code: 'inverted_date_range',
      message: `validUntil (${raw.validUntil}) cannot be earlier than validFrom (${raw.validFrom}).`,
    });
  }

  // Validate requirements[]
  if (!Array.isArray(raw.requirements) || raw.requirements.length < 1) {
    errors.push({
      path: '$.requirements',
      code: 'missing_requirements',
      message: 'requirements must be a non-empty array.',
    });
  } else {
    const seenReqIds = new Set();
    raw.requirements.forEach((req, idx) => {
      const reqPath = `$.requirements[${idx}]`;
      if (!isPlainObject(req)) {
        errors.push({ path: reqPath, code: 'invalid_type', message: 'Requirement must be an object.' });
        return;
      }
      checkAllowedKeys(req, REQUIREMENT_KEYS, reqPath, errors);

      if (typeof req.id !== 'string' || !REQ_ID_PATTERN.test(req.id)) {
        errors.push({
          path: `${reqPath}.id`,
          code: 'invalid_requirement_id',
          message: 'Requirement id must match ^[a-z0-9][a-z0-9._-]{1,79}$.',
        });
      } else if (seenReqIds.has(req.id)) {
        errors.push({
          path: `${reqPath}.id`,
          code: 'duplicate_requirement_id',
          message: `Duplicate requirement id "${req.id}" within profile.`,
        });
      } else {
        seenReqIds.add(req.id);
      }

      if (typeof req.label !== 'string' || req.label.length < 1 || req.label.length > 120) {
        errors.push({
          path: `${reqPath}.label`,
          code: 'invalid_label',
          message: 'Requirement label must be 1-120 characters.',
        });
      }

      if (
        req.description !== undefined &&
        (typeof req.description !== 'string' || req.description.length > 500)
      ) {
        errors.push({
          path: `${reqPath}.description`,
          code: 'invalid_description',
          message: 'Requirement description must be a string up to 500 characters.',
        });
      }

      let hasRasterFormat = false;
      if (!Array.isArray(req.allowedFormats) || req.allowedFormats.length < 1) {
        errors.push({
          path: `${reqPath}.allowedFormats`,
          code: 'invalid_allowed_formats',
          message: 'allowedFormats must be a non-empty array of jpeg, png, or pdf.',
        });
      } else {
        const seenFormats = new Set();
        req.allowedFormats.forEach((fmt, fIdx) => {
          if (typeof fmt !== 'string' || !SUPPORTED_FORMATS.includes(/** @type {any} */ (fmt))) {
            errors.push({
              path: `${reqPath}.allowedFormats[${fIdx}]`,
              code: 'unsupported_format',
              message: `Unsupported format "${String(fmt)}". Allowed: jpeg, png, pdf.`,
            });
          } else {
            if (seenFormats.has(fmt)) {
              errors.push({
                path: `${reqPath}.allowedFormats[${fIdx}]`,
                code: 'duplicate_format',
                message: `Duplicate format "${fmt}" in allowedFormats.`,
              });
            }
            seenFormats.add(fmt);
            if (fmt === 'jpeg' || fmt === 'png') hasRasterFormat = true;
          }
        });
      }

      /** @type {Array<[string, number]>} */
      const intFields = [
        ['minBytes', 0],
        ['maxBytes', 1],
        ['exactWidth', 1],
        ['exactHeight', 1],
        ['minWidth', 1],
        ['maxWidth', 1],
        ['minHeight', 1],
        ['maxHeight', 1],
      ];
      for (const [f, minVal] of intFields) {
        const v = req[f];
        if (v !== undefined) {
          if (typeof v !== 'number' || !Number.isSafeInteger(v) || v < minVal) {
            errors.push({
              path: `${reqPath}.${f}`,
              code: 'invalid_integer',
              message: `${f} must be an integer >= ${minVal}.`,
            });
          }
        }
      }

      // Range consistency checks (A-015)
      if (
        typeof req.minBytes === 'number' &&
        typeof req.maxBytes === 'number' &&
        req.minBytes > req.maxBytes
      ) {
        errors.push({
          path: `${reqPath}.minBytes`,
          code: 'inverted_byte_range',
          message: `minBytes (${req.minBytes}) cannot exceed maxBytes (${req.maxBytes}).`,
        });
      }

      const hasDimensionRule =
        req.exactWidth !== undefined ||
        req.exactHeight !== undefined ||
        req.minWidth !== undefined ||
        req.maxWidth !== undefined ||
        req.minHeight !== undefined ||
        req.maxHeight !== undefined;

      if (hasDimensionRule && Array.isArray(req.allowedFormats) && req.allowedFormats.length > 0 && !hasRasterFormat) {
        errors.push({
          path: reqPath,
          code: 'dimensions_on_non_raster',
          message:
            'Raster pixel dimension rules cannot be set on a PDF-only requirement (PDF v0.1 checks signature and byte size only).',
        });
      }

      if (
        typeof req.minWidth === 'number' &&
        typeof req.maxWidth === 'number' &&
        req.minWidth > req.maxWidth
      ) {
        errors.push({
          path: `${reqPath}.minWidth`,
          code: 'inverted_dimension_range',
          message: `minWidth (${req.minWidth}) cannot exceed maxWidth (${req.maxWidth}).`,
        });
      }
      if (
        typeof req.minHeight === 'number' &&
        typeof req.maxHeight === 'number' &&
        req.minHeight > req.maxHeight
      ) {
        errors.push({
          path: `${reqPath}.minHeight`,
          code: 'inverted_dimension_range',
          message: `minHeight (${req.minHeight}) cannot exceed maxHeight (${req.maxHeight}).`,
        });
      }
      if (typeof req.exactWidth === 'number') {
        if (typeof req.minWidth === 'number' && req.exactWidth < req.minWidth) {
          errors.push({
            path: `${reqPath}.exactWidth`,
            code: 'contradictory_dimensions',
            message: `exactWidth (${req.exactWidth}) conflicts with minWidth (${req.minWidth}).`,
          });
        }
        if (typeof req.maxWidth === 'number' && req.exactWidth > req.maxWidth) {
          errors.push({
            path: `${reqPath}.exactWidth`,
            code: 'contradictory_dimensions',
            message: `exactWidth (${req.exactWidth}) conflicts with maxWidth (${req.maxWidth}).`,
          });
        }
      }
      if (typeof req.exactHeight === 'number') {
        if (typeof req.minHeight === 'number' && req.exactHeight < req.minHeight) {
          errors.push({
            path: `${reqPath}.exactHeight`,
            code: 'contradictory_dimensions',
            message: `exactHeight (${req.exactHeight}) conflicts with minHeight (${req.minHeight}).`,
          });
        }
        if (typeof req.maxHeight === 'number' && req.exactHeight > req.maxHeight) {
          errors.push({
            path: `${reqPath}.exactHeight`,
            code: 'contradictory_dimensions',
            message: `exactHeight (${req.exactHeight}) conflicts with maxHeight (${req.maxHeight}).`,
          });
        }
      }
    });
  }

  // Validate sources[]
  if (raw.sources !== undefined) {
    if (!Array.isArray(raw.sources)) {
      errors.push({ path: '$.sources', code: 'invalid_type', message: 'sources must be an array.' });
    } else {
      raw.sources.forEach((src, idx) => {
        const sPath = `$.sources[${idx}]`;
        if (!isPlainObject(src)) {
          errors.push({ path: sPath, code: 'invalid_type', message: 'Source entry must be an object.' });
          return;
        }
        checkAllowedKeys(src, SOURCE_KEYS, sPath, errors);
        if (typeof src.url !== 'string' || !isSafeHttpUrl(src.url)) {
          errors.push({
            path: `${sPath}.url`,
            code: 'invalid_uri',
            message: 'Source url must be a valid http(s) URI.',
          });
        }
        if (typeof src.title !== 'string' || src.title.length < 1) {
          errors.push({ path: `${sPath}.title`, code: 'invalid_string', message: 'Source title is required.' });
        }
        if (typeof src.publisher !== 'string' || src.publisher.length < 1) {
          errors.push({
            path: `${sPath}.publisher`,
            code: 'invalid_string',
            message: 'Source publisher is required.',
          });
        }
        if (typeof src.retrievedAt !== 'string' || !isValidIsoDateTime(src.retrievedAt)) {
          errors.push({
            path: `${sPath}.retrievedAt`,
            code: 'invalid_datetime',
            message: 'Source retrievedAt must be an ISO 8601 date-time with timezone.',
          });
        }
        if (typeof src.locator !== 'string' || src.locator.length < 1) {
          errors.push({
            path: `${sPath}.locator`,
            code: 'invalid_string',
            message: 'Source locator (page/section/heading) is required.',
          });
        }
        if (
          !Array.isArray(src.supports) ||
          src.supports.length < 1 ||
          !src.supports.every((item) => typeof item === 'string' && item.length > 0)
        ) {
          errors.push({
            path: `${sPath}.supports`,
            code: 'invalid_supports',
            message: 'Source supports must be a non-empty array of non-empty strings.',
          });
        }
        if (src.notes !== undefined && (typeof src.notes !== 'string' || src.notes.length > 1000)) {
          errors.push({
            path: `${sPath}.notes`,
            code: 'invalid_string',
            message: 'Source notes must be a string up to 1000 characters.',
          });
        }
      });
    }
  }

  // Validate provenance
  if (raw.provenance !== undefined) {
    if (!isPlainObject(raw.provenance)) {
      errors.push({
        path: '$.provenance',
        code: 'invalid_type',
        message: 'provenance must be an object.',
      });
    } else {
      checkAllowedKeys(raw.provenance, PROVENANCE_KEYS, '$.provenance', errors);
      if (
        raw.provenance.verificationStatus !== undefined &&
        (typeof raw.provenance.verificationStatus !== 'string' ||
          !VERIFICATION_STATUSES.includes(/** @type {any} */ (raw.provenance.verificationStatus)))
      ) {
        errors.push({
          path: '$.provenance.verificationStatus',
          code: 'invalid_verification_status',
          message: `verificationStatus must be one of: ${VERIFICATION_STATUSES.join(', ')}.`,
        });
      }
      if (
        raw.provenance.lastVerifiedAt !== undefined &&
        (typeof raw.provenance.lastVerifiedAt !== 'string' ||
          !isValidIsoDateTime(raw.provenance.lastVerifiedAt))
      ) {
        errors.push({
          path: '$.provenance.lastVerifiedAt',
          code: 'invalid_datetime',
          message: 'lastVerifiedAt must be an ISO 8601 date-time with timezone.',
        });
      }
      if (
        raw.provenance.reviewer !== undefined &&
        (typeof raw.provenance.reviewer !== 'string' || raw.provenance.reviewer.length > 120)
      ) {
        errors.push({
          path: '$.provenance.reviewer',
          code: 'invalid_string',
          message: 'reviewer must be a string up to 120 characters.',
        });
      }
      if (
        raw.provenance.reviewNotes !== undefined &&
        (typeof raw.provenance.reviewNotes !== 'string' || raw.provenance.reviewNotes.length > 2000)
      ) {
        errors.push({
          path: '$.provenance.reviewNotes',
          code: 'invalid_string',
          message: 'reviewNotes must be a string up to 2000 characters.',
        });
      }
    }
  }

  // Collect valid requirement IDs for source supports[] cross-referencing
  /** @type {Set<string>} */
  const validReqIds = new Set();
  if (Array.isArray(raw.requirements)) {
    for (const r of raw.requirements) {
      if (isPlainObject(r) && typeof r.id === 'string' && REQ_ID_PATTERN.test(r.id)) {
        validReqIds.add(r.id);
      }
    }
  }

  // Every sources[].supports[] entry must reference an actual requirements[].id (or reqId.field)
  /** @type {Set<string>} */
  const supportedReqIds = new Set();
  if (Array.isArray(raw.sources)) {
    raw.sources.forEach((src, sIdx) => {
      if (!isPlainObject(src) || !Array.isArray(src.supports)) return;
      src.supports.forEach((sup, supIdx) => {
        if (typeof sup !== 'string' || sup.length < 1) return;
        const targetReqId = sup.split('.')[0];
        if (validReqIds.size > 0 && !validReqIds.has(targetReqId)) {
          errors.push({
            path: `$.sources[${sIdx}].supports[${supIdx}]`,
            code: 'unknown_support_requirement',
            message: `Source support target "${sup}" does not match any requirement id in this profile.`,
          });
        } else {
          supportedReqIds.add(targetReqId);
        }
      });
    });
  }

  // Conditional lifecycle rules aligned with schemas/profile.schema.json
  if (raw.status === 'verified') {
    if (!Array.isArray(raw.sources) || raw.sources.length < 1) {
      errors.push({
        path: '$.sources',
        code: 'verified_requires_sources',
        message: 'A verified profile must include at least one inspected primary source.',
      });
    } else {
      raw.sources.forEach((src, sIdx) => {
        if (isPlainObject(src) && typeof src.url === 'string' && isReservedOrPlaceholderHost(src.url)) {
          errors.push({
            path: `$.sources[${sIdx}].url`,
            code: 'placeholder_source_url',
            message: `Verified profile cannot cite reserved/placeholder host in "${src.url}".`,
          });
        }
      });
      for (const reqId of validReqIds) {
        if (!supportedReqIds.has(reqId)) {
          errors.push({
            path: '$.sources',
            code: 'unsupported_requirement',
            message: `Verified profile requirement "${reqId}" is not covered by any entry in sources[].supports[].`,
          });
        }
      }
    }
    if (typeof raw.cycle !== 'string' || raw.cycle.trim().length < 1) {
      errors.push({
        path: '$.cycle',
        code: 'verified_requires_cycle',
        message: 'A verified profile must specify an application cycle.',
      });
    }
    if (!isPlainObject(raw.provenance)) {
      errors.push({
        path: '$.provenance',
        code: 'verified_requires_provenance',
        message: 'A verified profile must include provenance metadata.',
      });
    } else {
      if (raw.provenance.verificationStatus !== 'verified') {
        errors.push({
          path: '$.provenance.verificationStatus',
          code: 'verified_status_mismatch',
          message: 'A verified profile must have provenance.verificationStatus === "verified".',
        });
      }
      if (typeof raw.provenance.lastVerifiedAt !== 'string') {
        errors.push({
          path: '$.provenance.lastVerifiedAt',
          code: 'verified_requires_last_verified_at',
          message: 'A verified profile must record provenance.lastVerifiedAt.',
        });
      }
      if (typeof raw.provenance.reviewer !== 'string' || raw.provenance.reviewer.trim().length < 1) {
        errors.push({
          path: '$.provenance.reviewer',
          code: 'verified_requires_reviewer',
          message: 'A verified profile must record provenance.reviewer.',
        });
      }
    }
  }

  if (raw.status === 'community') {
    if (!Array.isArray(raw.sources) || raw.sources.length < 1) {
      errors.push({
        path: '$.sources',
        code: 'community_requires_sources',
        message: 'A community profile must include at least one source entry.',
      });
    }
    if (isPlainObject(raw.provenance) && raw.provenance.verificationStatus === 'verified') {
      errors.push({
        path: '$.provenance.verificationStatus',
        code: 'unverified_status_conflict',
        message: 'A community profile cannot have provenance.verificationStatus === "verified".',
      });
    }
  }

  if (raw.status === 'fictional') {
    if (Array.isArray(raw.sources) && raw.sources.length > 0) {
      errors.push({
        path: '$.sources',
        code: 'fictional_must_not_have_sources',
        message: 'A fictional profile must not list official sources (sources must be empty).',
      });
    }
    if (isPlainObject(raw.provenance) && raw.provenance.verificationStatus === 'verified') {
      errors.push({
        path: '$.provenance.verificationStatus',
        code: 'unverified_status_conflict',
        message: 'A fictional profile cannot have provenance.verificationStatus === "verified".',
      });
    }
  }

  if (raw.status === 'custom' || raw.status === 'expired' || raw.status === 'withdrawn') {
    if (isPlainObject(raw.provenance) && raw.provenance.verificationStatus === 'verified') {
      errors.push({
        path: '$.provenance.verificationStatus',
        code: 'unverified_status_conflict',
        message: `A ${raw.status} profile cannot have provenance.verificationStatus === "verified".`,
      });
    }
  }

  if (errors.length > 0) {
    return { ok: false, errors };
  }

  // Return a clean, plain-object copy to prevent prototype pollution or external mutation
  const normalized = /** @type {import('./types.js').RequirementProfile} */ (
    JSON.parse(JSON.stringify(raw))
  );
  return { ok: true, profile: normalized, errors: [] };
}

/**
 * Safely parse and validate a profile JSON string with size and depth guards.
 *
 * @param {string} jsonText
 * @returns {import('./types.js').ParseProfileResult}
 */
export function parseProfileJson(jsonText) {
  if (typeof jsonText !== 'string') {
    return {
      ok: false,
      errors: [{ path: '$', code: 'invalid_type', message: 'Profile input must be a JSON string.' }],
    };
  }

  // Fast-fail before allocating a UTF-8 buffer for giant pasted strings (UTF-8 >= UTF-16 length for ASCII)
  if (jsonText.length > RESOURCE_LIMITS.MAX_PROFILE_JSON_BYTES) {
    return {
      ok: false,
      errors: [
        {
          path: '$',
          code: 'profile_too_large',
          message: `Profile JSON (${jsonText.length} chars) exceeds limit of ${RESOURCE_LIMITS.MAX_PROFILE_JSON_BYTES} bytes.`,
        },
      ],
    };
  }
  const byteLen = new TextEncoder().encode(jsonText).byteLength;
  if (byteLen > RESOURCE_LIMITS.MAX_PROFILE_JSON_BYTES) {
    return {
      ok: false,
      errors: [
        {
          path: '$',
          code: 'profile_too_large',
          message: `Profile JSON (${byteLen} bytes) exceeds limit of ${RESOURCE_LIMITS.MAX_PROFILE_JSON_BYTES} bytes.`,
        },
      ],
    };
  }

  let parsed;
  try {
    parsed = JSON.parse(jsonText, (key, value) => {
      if (FORBIDDEN_KEYS.has(key)) {
        throw new Error(`Forbidden key "${key}"`);
      }
      return value;
    });
  } catch (err) {
    return {
      ok: false,
      errors: [
        {
          path: '$',
          code: 'malformed_json',
          message: `Malformed JSON: ${err instanceof Error ? err.message : String(err)}`,
        },
      ],
    };
  }

  return validateProfile(parsed);
}


/**
 * Enforce the profile trust boundary for user-imported JSON profiles.
 * Unsigned imported JSON can never retain or impersonate maintainer-verified registry status.
 * Preserves mechanical requirement rules while downgrading status to "custom" and clearing
 * self-asserted reviewer/verification claims.
 *
 * @param {import('./types.js').RequirementProfile} profile
 * @returns {{
 *   profile: import('./types.js').RequirementProfile,
 *   wasDowngraded: boolean,
 *   originalStatus: import('./types.js').ProfileStatus
 * }}
 */
export function sanitizeImportedProfile(profile) {
  const originalStatus = profile.status;
  const wasDowngraded =
    originalStatus !== 'custom' ||
    profile.provenance?.verificationStatus === 'verified' ||
    Boolean(profile.provenance?.reviewer) ||
    Boolean(profile.provenance?.lastVerifiedAt) ||
    Boolean(profile.cycle) ||
    Boolean(profile.issuingAuthority);

  const cloned = /** @type {import('./types.js').RequirementProfile} */ (
    JSON.parse(JSON.stringify(profile))
  );
  cloned.status = 'custom';
  delete cloned.cycle;
  delete cloned.validFrom;
  delete cloned.validUntil;
  delete cloned.issuingAuthority;
  cloned.provenance = {
    verificationStatus: 'unverified',
    reviewNotes:
      originalStatus === 'custom'
        ? 'Imported local profile — not independently verified.'
        : `Imported local profile — not independently verified (original self-asserted status "${originalStatus}" was downgraded).`,
  };

  return { profile: cloned, wasDowngraded, originalStatus };
}
