// @ts-check
import { RESOURCE_LIMITS } from './limits.js';

/**
 * Map a filename extension to a known format hint (never trusted over byte signature).
 *
 * @param {string} fileName
 * @returns {import('./types.js').FileFormat}
 */
export function formatFromExtension(fileName) {
  if (typeof fileName !== 'string') return 'unknown';
  const dot = fileName.lastIndexOf('.');
  if (dot < 0) return 'unknown';
  const ext = fileName.slice(dot + 1).toLowerCase();
  if (ext === 'jpg' || ext === 'jpeg' || ext === 'jpe') return 'jpeg';
  if (ext === 'png') return 'png';
  if (ext === 'pdf') return 'pdf';
  return 'unknown';
}

/**
 * Map a browser-declared MIME type to a known format hint (never trusted over byte signature).
 *
 * @param {string} mime
 * @returns {import('./types.js').FileFormat}
 */
export function formatFromMime(mime) {
  if (typeof mime !== 'string') return 'unknown';
  const clean = mime.split(';')[0].trim().toLowerCase();
  if (clean === 'image/jpeg' || clean === 'image/jpg') return 'jpeg';
  if (clean === 'image/png') return 'png';
  if (clean === 'application/pdf') return 'pdf';
  return 'unknown';
}

/**
 * Strictly parse PNG IHDR dimensions from header bytes.
 * Fails closed if IHDR is missing, truncated, malformed, or declares invalid dimensions.
 *
 * @param {Uint8Array} bytes
 * @returns {{ headerStatus: import('./types.js').HeaderParseStatus, headerDimensions?: { width: number, height: number }, notes?: string }}
 */
function parsePngHeaderDimensions(bytes) {
  // 8-byte PNG signature + 4-byte chunk length + 4-byte "IHDR" + 13-byte IHDR payload = 29 bytes
  if (bytes.byteLength < 29) {
    return {
      headerStatus: 'missing_or_truncated',
      notes: 'PNG header is truncated before a complete IHDR chunk could be read.',
    };
  }
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const chunkLen = view.getUint32(8, false);
  if (chunkLen !== 13) {
    return {
      headerStatus: 'malformed_header',
      notes: `PNG first chunk length is ${chunkLen}, expected 13 bytes for IHDR.`,
    };
  }
  if (bytes[12] !== 0x49 || bytes[13] !== 0x48 || bytes[14] !== 0x44 || bytes[15] !== 0x52) {
    return {
      headerStatus: 'malformed_header',
      notes: 'PNG file does not begin with a valid IHDR chunk.',
    };
  }
  const width = view.getUint32(16, false);
  const height = view.getUint32(20, false);
  if (width < 1 || height < 1 || !Number.isSafeInteger(width * height)) {
    return {
      headerStatus: 'malformed_header',
      notes: `PNG IHDR declares invalid dimensions (${width}x${height}).`,
    };
  }
  return {
    headerStatus: 'ok',
    headerDimensions: { width, height },
  };
}

/**
 * Strictly parse JPEG SOF marker dimensions within the bounded header scan window.
 * Fails closed when SOF is beyond the scan window, segment lengths are malformed,
 * or dimensions are zero/unsafe.
 *
 * @param {Uint8Array} bytes
 * @param {number} scanWindowBytes
 * @returns {{ headerStatus: import('./types.js').HeaderParseStatus, headerDimensions?: { width: number, height: number }, notes?: string }}
 */
function parseJpegHeaderDimensions(bytes, scanWindowBytes) {
  let offset = 2; // skip SOI (FF D8)
  const len = bytes.byteLength;
  const hitWindowLimit = len >= scanWindowBytes;

  while (offset < len) {
    if (bytes[offset] !== 0xff) {
      return {
        headerStatus: 'malformed_header',
        notes: `Malformed JPEG marker stream at byte offset ${offset}.`,
      };
    }

    // Consume one or more 0xFF fill bytes
    while (offset < len && bytes[offset] === 0xff) {
      offset++;
    }
    if (offset >= len) {
      return {
        headerStatus: hitWindowLimit ? 'sof_beyond_window' : 'missing_or_truncated',
        notes: hitWindowLimit
          ? `JPEG Start-of-Frame (SOF) marker was not found within the ${scanWindowBytes}-byte pre-decode scan window.`
          : 'JPEG header ended before a Start-of-Frame (SOF) dimension marker was found.',
      };
    }

    const marker = bytes[offset++];

    // 0xFF 0x00 is byte-stuffing valid only inside entropy-coded scan data, never a header marker
    if (marker === 0x00) {
      return {
        headerStatus: 'malformed_header',
        notes: 'Unexpected JPEG 0xFF00 stuffed byte encountered before Start-of-Frame (SOF) marker.',
      };
    }

    // Legal standalone markers without length payload (RST0-RST7, SOI, TEM)
    if (marker === 0xd8 || marker === 0x01 || (marker >= 0xd0 && marker <= 0xd7)) {
      continue;
    }

    // EOI or SOS reached before any SOF marker -> invalid/unsupported header layout
    if (marker === 0xd9 || marker === 0xda) {
      return {
        headerStatus: 'malformed_header',
        notes: 'JPEG reached image scan or end-of-image before declaring a Start-of-Frame (SOF) marker.',
      };
    }

    if (offset + 2 > len) {
      return {
        headerStatus: hitWindowLimit ? 'sof_beyond_window' : 'missing_or_truncated',
        notes: hitWindowLimit
          ? `JPEG metadata exceeded the ${scanWindowBytes}-byte pre-decode scan window before SOF could be verified.`
          : 'JPEG segment length field is truncated.',
      };
    }

    const segmentLen = (bytes[offset] << 8) | bytes[offset + 1];
    if (segmentLen < 2) {
      return {
        headerStatus: 'malformed_header',
        notes: `JPEG marker 0xFF${marker.toString(16).toUpperCase()} has invalid segment length ${segmentLen}.`,
      };
    }

    // SOF0..SOF15 excluding DHT (C4), JPG (C8), DAC (CC)
    const isSof =
      marker >= 0xc0 &&
      marker <= 0xcf &&
      marker !== 0xc4 &&
      marker !== 0xc8 &&
      marker !== 0xcc;

    if (isSof) {
      if (segmentLen < 7) {
        return {
          headerStatus: 'malformed_header',
          notes: 'JPEG SOF segment is shorter than the minimum 7 bytes required for dimensions.',
        };
      }
      if (offset + 7 > len) {
        return {
          headerStatus: hitWindowLimit ? 'sof_beyond_window' : 'missing_or_truncated',
          notes: hitWindowLimit
            ? `JPEG SOF segment crossed the ${scanWindowBytes}-byte pre-decode scan window.`
            : 'JPEG SOF segment is truncated before width and height bytes.',
        };
      }
      const height = (bytes[offset + 3] << 8) | bytes[offset + 4];
      const width = (bytes[offset + 5] << 8) | bytes[offset + 6];
      if (width < 1 || height < 1 || !Number.isSafeInteger(width * height)) {
        return {
          headerStatus: 'malformed_header',
          notes: `JPEG SOF declares invalid dimensions (${width}x${height}).`,
        };
      }
      return {
        headerStatus: 'ok',
        headerDimensions: { width, height },
      };
    }

    // Advance past non-SOF segment payload; fail closed if segment extends past bounded slice
    if (offset + segmentLen > len) {
      return {
        headerStatus: hitWindowLimit ? 'sof_beyond_window' : 'missing_or_truncated',
        notes: hitWindowLimit
          ? `JPEG metadata segment extends beyond the ${scanWindowBytes}-byte pre-decode scan window; SOF dimensions could not be verified safely before decode.`
          : 'JPEG metadata segment is truncated before the end of the file.',
      };
    }
    offset += segmentLen;
  }

  return {
    headerStatus: hitWindowLimit ? 'sof_beyond_window' : 'missing_or_truncated',
    notes: hitWindowLimit
      ? `JPEG Start-of-Frame (SOF) marker was not found within the ${scanWindowBytes}-byte pre-decode scan window.`
      : 'JPEG header contains no Start-of-Frame (SOF) dimension marker.',
  };
}

/**
 * Identify JPEG, PNG, or PDF strictly from raw file header bytes and verify bounded
 * pre-decode dimensions for raster formats.
 *
 * @param {Uint8Array} bytes
 * @param {number} [scanWindowBytes]
 * @returns {import('./types.js').SignatureResult}
 */
export function detectSignature(bytes, scanWindowBytes = RESOURCE_LIMITS.SIGNATURE_READ_BYTES) {
  if (!(bytes instanceof Uint8Array) || bytes.byteLength < 3) {
    return {
      detectedFormat: 'unknown',
      signatureMatched: false,
      headerStatus: 'not_applicable',
      notes: 'File is empty or too short to match a supported JPEG, PNG, or PDF signature.',
    };
  }

  // PNG: 89 50 4E 47 0D 0A 1A 0A
  if (
    bytes.byteLength >= 8 &&
    bytes[0] === 0x89 &&
    bytes[1] === 0x50 &&
    bytes[2] === 0x4e &&
    bytes[3] === 0x47 &&
    bytes[4] === 0x0d &&
    bytes[5] === 0x0a &&
    bytes[6] === 0x1a &&
    bytes[7] === 0x0a
  ) {
    const parsed = parsePngHeaderDimensions(bytes);
    return {
      detectedFormat: 'png',
      signatureMatched: true,
      headerStatus: parsed.headerStatus,
      headerDimensions: parsed.headerDimensions,
      notes: parsed.notes,
    };
  }

  // JPEG: FF D8 FF
  if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) {
    const parsed = parseJpegHeaderDimensions(bytes, scanWindowBytes);
    return {
      detectedFormat: 'jpeg',
      signatureMatched: true,
      headerStatus: parsed.headerStatus,
      headerDimensions: parsed.headerDimensions,
      notes: parsed.notes,
    };
  }

  // PDF: %PDF- (25 50 44 46 2D)
  if (
    bytes.byteLength >= 5 &&
    bytes[0] === 0x25 &&
    bytes[1] === 0x50 &&
    bytes[2] === 0x44 &&
    bytes[3] === 0x46 &&
    bytes[4] === 0x2d
  ) {
    return {
      detectedFormat: 'pdf',
      signatureMatched: true,
      headerStatus: 'not_applicable',
    };
  }

  return {
    detectedFormat: 'unknown',
    signatureMatched: false,
    headerStatus: 'not_applicable',
    notes: 'Header bytes do not match JPEG, PNG, or PDF signatures.',
  };
}
