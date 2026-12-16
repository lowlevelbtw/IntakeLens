// @ts-check
import { RESOURCE_LIMITS } from '../core/limits.js';
import { evaluateRequirement } from '../core/validate.js';
import { inspectLocalFile } from './inspect.js';

const VALID_FIT_MODES = new Set(['contain', 'cover', 'stretch']);

/**
 * Build a distinct output filename that never overwrites the original name.
 *
 * @param {string} originalName
 * @param {number} width
 * @param {number} height
 * @param {'jpeg' | 'png'} format
 * @returns {string}
 */
export function buildOutputFileName(originalName, width, height, format) {
  const safeBase = (originalName || 'image')
    .replace(/\.[^.]+$/, '')
    .replace(/[^a-zA-Z0-9._-]/g, '_')
    .slice(0, 64);
  const ext = format === 'jpeg' ? 'jpg' : 'png';
  return `${safeBase || 'image'}-intakelens-${width}x${height}.${ext}`;
}

/**
 * Compute source and destination draw rectangles for explicit fit modes.
 *
 * @param {number} srcW
 * @param {number} srcH
 * @param {number} dstW
 * @param {number} dstH
 * @param {'contain' | 'cover' | 'stretch'} fitMode
 */
export function computeDrawRect(srcW, srcH, dstW, dstH, fitMode) {
  if (
    !Number.isFinite(srcW) || srcW <= 0 ||
    !Number.isFinite(srcH) || srcH <= 0 ||
    !Number.isFinite(dstW) || dstW <= 0 ||
    !Number.isFinite(dstH) || dstH <= 0
  ) {
    throw new Error('Source and destination dimensions must be positive finite numbers.');
  }
  if (!VALID_FIT_MODES.has(fitMode)) {
    throw new Error(`Unsupported fit mode "${String(fitMode)}". Expected contain, cover, or stretch.`);
  }
  if (fitMode === 'stretch') {
    return { sx: 0, sy: 0, sw: srcW, sh: srcH, dx: 0, dy: 0, dw: dstW, dh: dstH };
  }
  const srcAspect = srcW / srcH;
  const dstAspect = dstW / dstH;

  if (fitMode === 'cover') {
    if (srcAspect > dstAspect) {
      const sw = srcH * dstAspect;
      return { sx: (srcW - sw) / 2, sy: 0, sw, sh: srcH, dx: 0, dy: 0, dw: dstW, dh: dstH };
    }
    const sh = srcW / dstAspect;
    return { sx: 0, sy: (srcH - sh) / 2, sw: srcW, sh, dx: 0, dy: 0, dw: dstW, dh: dstH };
  }

  // Default: 'contain' preserves full image aspect ratio without cropping
  if (srcAspect > dstAspect) {
    const dh = dstW / srcAspect;
    return { sx: 0, sy: 0, sw: srcW, sh: srcH, dx: 0, dy: (dstH - dh) / 2, dw: dstW, dh };
  }
  const dw = dstH * srcAspect;
  return { sx: 0, sy: 0, sw: srcW, sh: srcH, dx: (dstW - dw) / 2, dy: 0, dw, dh: dstH };
}

/**
 * Decode a Blob into a drawable image source with an explicit cleanup callback.
 *
 * @param {Blob} blob
 * @returns {Promise<{ source: CanvasImageSource, width: number, height: number, cleanup: () => void }>}
 */
async function decodeDrawable(blob) {
  if (typeof createImageBitmap === 'function') {
    const bitmap = await createImageBitmap(blob);
    return {
      source: bitmap,
      width: bitmap.width,
      height: bitmap.height,
      cleanup: () => bitmap.close(),
    };
  }

  return await new Promise((resolve, reject) => {
    const url = URL.createObjectURL(blob);
    const img = new Image();
    img.onload = () => {
      resolve({
        source: img,
        width: img.naturalWidth,
        height: img.naturalHeight,
        cleanup: () => URL.revokeObjectURL(url),
      });
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error('Unable to decode source image for transformation.'));
    };
    img.src = url;
  });
}

/**
 * Create a separate resized JPEG or PNG copy in browser memory and immediately revalidate it
 * with the same inspection and core validation pipeline. Never mutates the original file.
 *
 * @param {{
 *   file: File,
 *   profile: import('../core/types.js').RequirementProfile,
 *   requirementId: string,
 *   targetWidth: number,
 *   targetHeight: number,
 *   outputFormat: 'jpeg' | 'png',
 *   quality?: number,
 *   fitMode?: 'contain' | 'cover' | 'stretch',
 *   limits?: import('../core/types.js').ResourceLimits
 * }} options
 */
export async function transformAndRevalidateImage(options) {
  const {
    file,
    profile,
    requirementId,
    targetWidth,
    targetHeight,
    outputFormat,
    quality = 0.85,
    fitMode = 'contain',
    limits = RESOURCE_LIMITS,
  } = options;

  if (outputFormat !== 'jpeg' && outputFormat !== 'png') {
    throw new Error(`Unsupported output format "${String(outputFormat)}". Only jpeg or png allowed.`);
  }
  if (!VALID_FIT_MODES.has(fitMode)) {
    throw new Error(`Unsupported fit mode "${String(fitMode)}". Expected contain, cover, or stretch.`);
  }
  if (
    !Number.isInteger(targetWidth) ||
    targetWidth < 1 ||
    !Number.isInteger(targetHeight) ||
    targetHeight < 1
  ) {
    throw new Error('Target width and height must be positive integers.');
  }
  const targetPixels = targetWidth * targetHeight;
  if (!Number.isSafeInteger(targetPixels) || targetPixels > limits.MAX_DECODED_PIXELS) {
    throw new Error(
      `Requested output (${targetWidth}x${targetHeight}) exceeds the ${limits.MAX_DECODED_PIXELS} px limit.`
    );
  }
  if (outputFormat === 'jpeg') {
    if (typeof quality !== 'number' || !Number.isFinite(quality) || quality < 0.1 || quality > 1) {
      throw new Error('JPEG quality must be a finite number between 0.10 and 1.00.');
    }
  }

  const sourceInspection = await inspectLocalFile(file, limits);
  if (sourceInspection.capExceeded) {
    throw new Error(sourceInspection.capExceeded.message);
  }
  if (sourceInspection.detectedFormat !== 'jpeg' && sourceInspection.detectedFormat !== 'png') {
    throw new Error(
      `Image transformation only supports JPEG and PNG sources (detected: ${sourceInspection.detectedFormat}).`
    );
  }
  if (sourceInspection.preflightError) {
    throw new Error(sourceInspection.preflightError);
  }
  if (sourceInspection.decodeError) {
    throw new Error(sourceInspection.decodeError);
  }

  const drawable = await decodeDrawable(file);
  /** @type {Blob} */
  let outputBlob;
  try {
    const canvas = document.createElement('canvas');
    canvas.width = targetWidth;
    canvas.height = targetHeight;
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      throw new Error('Browser 2D canvas context is unavailable.');
    }

    if (outputFormat === 'jpeg') {
      // JPEG has no alpha channel; fill neutral white background before drawing
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, targetWidth, targetHeight);
    }

    const rect = computeDrawRect(
      drawable.width,
      drawable.height,
      targetWidth,
      targetHeight,
      fitMode
    );
    ctx.drawImage(
      drawable.source,
      rect.sx,
      rect.sy,
      rect.sw,
      rect.sh,
      rect.dx,
      rect.dy,
      rect.dw,
      rect.dh
    );

    const mime = outputFormat === 'jpeg' ? 'image/jpeg' : 'image/png';
    const clampedQuality =
      outputFormat === 'jpeg' ? Math.min(1, Math.max(0.1, quality)) : undefined;

    outputBlob = await new Promise((resolve, reject) => {
      canvas.toBlob(
        (blob) => {
          if (!blob) {
            reject(new Error('Browser failed to encode the transformed image.'));
            return;
          }
          resolve(blob);
        },
        mime,
        clampedQuality
      );
    });
  } finally {
    drawable.cleanup();
  }

  const outputName = buildOutputFileName(file.name, targetWidth, targetHeight, outputFormat);
  const outputFile = new File([outputBlob], outputName, {
    type: outputFormat === 'jpeg' ? 'image/jpeg' : 'image/png',
  });

  // Re-run the exact same local inspection + pure core evaluator on the output
  const outputInspection = await inspectLocalFile(outputFile, limits);
  const outputReport = evaluateRequirement(profile, requirementId, outputInspection);

  return {
    outputFile,
    outputBlob,
    outputName,
    outputInspection,
    outputReport,
    parameters: {
      targetWidth,
      targetHeight,
      outputFormat,
      fitMode,
      quality: outputFormat === 'jpeg' ? Math.min(1, Math.max(0.1, quality)) : null,
    },
  };
}
