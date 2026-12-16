// @ts-check
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { isReservedOrPlaceholderHost, parseProfileJson } from '../src/index.js';

/**
 * Validate all JSON profiles in a directory against the IntakeLens schema and registry policy.
 *
 * @param {string} directory
 * @param {{ referenceDate?: string }} [options]
 * @returns {{ ok: boolean, checkedFiles: number, errors: Array<{ file: string, profileId: string | null, path: string, code: string, message: string }> }}
 */
export function validateRegistryDirectory(directory, options = {}) {
  const todayIso = options.referenceDate || new Date().toISOString().slice(0, 10);
  /** @type {Array<{ file: string, profileId: string | null, path: string, code: string, message: string }>} */
  const errors = [];

  if (!fs.existsSync(directory)) {
    return {
      ok: false,
      checkedFiles: 0,
      errors: [
        {
          file: directory,
          profileId: null,
          path: '$',
          code: 'missing_directory',
          message: `Registry directory does not exist: ${directory}`,
        },
      ],
    };
  }

  const files = fs
    .readdirSync(directory)
    .filter((f) => f.endsWith('.json'))
    .sort();

  const seenProfileIds = new Map();

  for (const fileName of files) {
    const fullPath = path.join(directory, fileName);
    const rawText = fs.readFileSync(fullPath, 'utf8');
    const parsed = parseProfileJson(rawText);

    if (!parsed.ok || !parsed.profile) {
      for (const err of parsed.errors) {
        errors.push({
          file: fullPath,
          profileId: null,
          path: err.path,
          code: err.code,
          message: err.message,
        });
      }
      continue;
    }

    const profile = parsed.profile;

    if (seenProfileIds.has(profile.id)) {
      errors.push({
        file: fullPath,
        profileId: profile.id,
        path: '$.id',
        code: 'duplicate_profile_id',
        message: `Duplicate profile id "${profile.id}" (already defined in ${seenProfileIds.get(profile.id)}).`,
      });
    } else {
      seenProfileIds.set(profile.id, fullPath);
    }

    if (profile.status === 'verified') {
      if (profile.validUntil && profile.validUntil < todayIso) {
        errors.push({
          file: fullPath,
          profileId: profile.id,
          path: '$.validUntil',
          code: 'stale_verified_profile',
          message: `Verified profile validUntil (${profile.validUntil}) is earlier than ${todayIso}; mark expired or re-verify.`,
        });
      }
      if (profile.provenance?.lastVerifiedAt) {
        const verifiedDate = profile.provenance.lastVerifiedAt.slice(0, 10);
        if (verifiedDate > todayIso) {
          errors.push({
            file: fullPath,
            profileId: profile.id,
            path: '$.provenance.lastVerifiedAt',
            code: 'future_verification_date',
            message: `Verified profile lastVerifiedAt (${verifiedDate}) is in the future relative to ${todayIso}.`,
          });
        }
      }
      for (let i = 0; i < (profile.sources || []).length; i++) {
        const src = /** @type {import('../src/core/types.js').ProfileSource[]} */ (profile.sources)[i];
        if (isReservedOrPlaceholderHost(src.url)) {
          errors.push({
            file: fullPath,
            profileId: profile.id,
            path: `$.sources[${i}].url`,
            code: 'placeholder_source_url',
            message: `Verified profile cannot cite reserved/placeholder host in "${src.url}".`,
          });
        }
      }
    }
  }

  return { ok: errors.length === 0, checkedFiles: files.length, errors };
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
  const targets = [
    path.join(rootDir, 'registry', 'profiles'),
    path.join(rootDir, 'examples'),
  ];
  let totalFiles = 0;
  let failed = false;

  for (const dir of targets) {
    const res = validateRegistryDirectory(dir);
    totalFiles += res.checkedFiles;
    if (!res.ok) {
      failed = true;
      for (const e of res.errors) {
        console.error(
          `[FAIL] ${path.relative(rootDir, e.file)} (${e.profileId || 'unknown'}) ${e.path} [${e.code}]: ${e.message}`
        );
      }
    }
  }

  if (failed) {
    process.exit(1);
  }
  console.log(`Registry validation passed (${totalFiles} profile file(s) checked).`);
}
