// @ts-check

/**
 * Conservative, documented resource caps enforced before expensive parsing or decoding.
 * These protect browser memory against oversize files, pixel bombs, and deeply nested JSON.
 *
 * @type {import('./types.js').ResourceLimits}
 */
export const RESOURCE_LIMITS = Object.freeze({
  /** 25 MiB cap on selected local file bytes before reading or decoding. */
  MAX_FILE_BYTES: 25 * 1024 * 1024,
  /** 25 megapixels (e.g., 5000 x 5000) cap on decoded raster image area. */
  MAX_DECODED_PIXELS: 25_000_000,
  /** 256 KiB cap on imported profile JSON text. */
  MAX_PROFILE_JSON_BYTES: 256 * 1024,
  /** Maximum JSON nesting depth allowed when parsing untrusted profile JSON. */
  MAX_PROFILE_JSON_DEPTH: 12,
  /** Bounded header window read for signature + PNG IHDR / JPEG SOF pre-decode verification. */
  SIGNATURE_READ_BYTES: 65_536,
});

export const MECHANICAL_ONLY_NOTICE =
  'IntakeLens checks only the mechanical rules configured in this profile (format signature, byte size, and raster dimensions). It does not guarantee portal acceptance, document authenticity, legal eligibility, or semantic correctness.';
