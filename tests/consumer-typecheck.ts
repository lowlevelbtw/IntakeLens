// Compile-time TypeScript consumer fixture verified by `npm run typecheck` (tsc --noEmit).
import {
  RESOURCE_LIMITS,
  detectSignature,
  evaluateRequirement,
  parseProfileJson,
  sanitizeImportedProfile,
} from '../src/index.js';
import type { InspectedFile, ValidationReport } from '../src/index.js';
import { buildOutputFileName, computeDrawRect } from '../src/browser/index.js';

export function verifyConsumerTypes(rawJson: string, header: Uint8Array): ValidationReport | null {
  const parsed = parseProfileJson(rawJson);
  if (!parsed.ok || !parsed.profile) return null;

  const { profile } = sanitizeImportedProfile(parsed.profile);
  const sig = detectSignature(header, RESOURCE_LIMITS.SIGNATURE_READ_BYTES);
  const inspected: InspectedFile = {
    name: buildOutputFileName('photo.png', 200, 230, 'jpeg'),
    size: 25000,
    declaredMime: 'image/jpeg',
    detectedFormat: sig.detectedFormat,
    extensionFormat: 'jpeg',
    mimeFormat: 'jpeg',
    width: 200,
    height: 230,
  };
  computeDrawRect(400, 460, 200, 230, 'contain');
  return evaluateRequirement(profile, profile.requirements[0].id, inspected);
}
