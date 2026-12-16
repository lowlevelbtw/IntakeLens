// @ts-check
import { RESOURCE_LIMITS } from '../core/limits.js';
import { detectSignature, formatFromExtension, formatFromMime } from '../core/signature.js';

/**
 * Decode raster image dimensions using browser-native APIs with guaranteed resource cleanup.
 *
 * @param {Blob} blob
 * @returns {Promise<{ width: number, height: number }>}
 */
export async function decodeImageDimensions(blob) {
  if (typeof createImageBitmap === 'function') {
    const bitmap = await createImageBitmap(blob);
    try {
      return { width: bitmap.width, height: bitmap.height };
    } finally {
      bitmap.close();
    }
  }

  return await new Promise((resolve, reject) => {
    const url = URL.createObjectURL(blob);
    const img = new Image();
    img.onload = () => {
      const dims = { width: img.naturalWidth, height: img.naturalHeight };
      URL.revokeObjectURL(url);
      resolve(dims);
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error('Browser image decoder failed to decode this file.'));
    };
    img.src = url;
  });
}

/**
 * Inspect a local browser File/Blob within documented byte and pixel-area limits.
 * Fails closed before calling any browser image decoder when raster header dimensions
 * cannot be verified within the bounded header scan window.
 * Never uploads bytes or logs file contents.
 *
 * @param {File | Blob} file
 * @param {import('../core/types.js').ResourceLimits} [limits]
 * @returns {Promise<import('../core/types.js').InspectedFile>}
 */
export async function inspectLocalFile(file, limits = RESOURCE_LIMITS) {
  const name = 'name' in file && typeof file.name === 'string' ? file.name : 'unnamed-file';
  const size = typeof file.size === 'number' ? file.size : 0;
  const declaredMime = typeof file.type === 'string' ? file.type : '';
  const extensionFormat = formatFromExtension(name);
  const mimeFormat = formatFromMime(declaredMime);

  // 1. Enforce file byte-size cap BEFORE reading or decoding
  if (size > limits.MAX_FILE_BYTES) {
    return {
      name,
      size,
      declaredMime,
      detectedFormat: 'unknown',
      extensionFormat,
      mimeFormat,
      capExceeded: {
        kind: 'file_bytes',
        actual: size,
        limit: limits.MAX_FILE_BYTES,
        message: `File size (${size} bytes) exceeds the local safety limit (${limits.MAX_FILE_BYTES} bytes).`,
      },
    };
  }

  // 2. Read bounded header slice for byte signature + pre-decode header dimensions
  const headerSlice = file.slice(0, Math.min(size, limits.SIGNATURE_READ_BYTES));
  const buffer = await headerSlice.arrayBuffer();
  const headerBytes = new Uint8Array(buffer);
  const sig = detectSignature(headerBytes, limits.SIGNATURE_READ_BYTES);

  /** @type {import('../core/types.js').InspectedFile} */
  const inspected = {
    name,
    size,
    declaredMime,
    detectedFormat: sig.detectedFormat,
    extensionFormat,
    mimeFormat,
  };

  if (sig.detectedFormat !== 'jpeg' && sig.detectedFormat !== 'png') {
    return inspected;
  }

  // 3. Fail closed BEFORE decode if raster header dimensions could not be safely established
  if (sig.headerStatus !== 'ok' || !sig.headerDimensions) {
    inspected.preflightError =
      sig.notes ||
      'Image dimensions could not be verified within the bounded pre-decode header window; browser decode was skipped for safety.';
    return inspected;
  }

  // 4. Pre-decode pixel-area cap check from verified header dimensions
  const headerPixels = sig.headerDimensions.width * sig.headerDimensions.height;
  if (!Number.isSafeInteger(headerPixels) || headerPixels > limits.MAX_DECODED_PIXELS) {
    inspected.capExceeded = {
      kind: 'decoded_pixels',
      actual: headerPixels,
      limit: limits.MAX_DECODED_PIXELS,
      message: `Image header declares ${sig.headerDimensions.width}x${sig.headerDimensions.height} (${headerPixels} px), exceeding the ${limits.MAX_DECODED_PIXELS} px decode cap.`,
    };
    return inspected;
  }

  // 5. Browser-native decode to confirm decodability and obtain actual pixel dimensions
  try {
    const dims = await decodeImageDimensions(file);
    const decodedPixels = dims.width * dims.height;
    if (!Number.isSafeInteger(decodedPixels) || decodedPixels > limits.MAX_DECODED_PIXELS) {
      inspected.capExceeded = {
        kind: 'decoded_pixels',
        actual: decodedPixels,
        limit: limits.MAX_DECODED_PIXELS,
        message: `Decoded image area (${dims.width}x${dims.height} = ${decodedPixels} px) exceeds the ${limits.MAX_DECODED_PIXELS} px cap.`,
      };
      return inspected;
    }
    inspected.width = dims.width;
    inspected.height = dims.height;
  } catch (err) {
    inspected.decodeError =
      err instanceof Error ? err.message : 'Unable to decode image in browser.';
  }

  return inspected;
}
