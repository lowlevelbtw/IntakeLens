// @ts-check

/**
 * Bundled registry profiles embedded as static JS data so the browser app
 * needs zero runtime network fetches.
 * Mirrors registry/profiles/*.json exactly (enforced by tests/profile-and-registry.test.mjs).
 *
 * @type {ReadonlyArray<import('../core/types.js').RequirementProfile>}
 */
export const BUNDLED_PROFILES = Object.freeze([
  {
    $schema: '../../schemas/profile.schema.json',
    schemaVersion: '1.0',
    id: 'example-fictional-photo',
    version: '1.0.0',
    title: 'Fictional Demo Photo Requirement — NOT OFFICIAL',
    description:
      'Synthetic fixture used only to test validation. These values are invented and must never be presented as an actual portal requirement.',
    status: 'fictional',
    jurisdiction: 'Example only',
    issuingAuthority: 'No real authority — fictional fixture',
    application: 'Demonstration form',
    cycle: 'TEST-FIXTURE-ONLY',
    requirements: [
      {
        id: 'photo-main',
        label: 'Sample photograph (fictional values)',
        description: 'Synthetic fixture: JPEG/PNG only, no claim about any real application.',
        allowedFormats: ['jpeg', 'png'],
        minBytes: 20480,
        maxBytes: 51200,
        exactWidth: 200,
        exactHeight: 230,
      },
    ],
    sources: [],
    provenance: {
      verificationStatus: 'unverified',
      reviewNotes: 'Fictional test fixture. Not based on an official source.',
    },
  },
  {
    $schema: '../../schemas/profile.schema.json',
    schemaVersion: '1.0',
    id: 'us-dos-visa-digital-photo',
    version: '1.0.0',
    title: 'U.S. Visa Digital Photo (Primary-Source Community Profile)',
    description:
      'Mechanical file-format, byte-size, and pixel-dimension constraints from the U.S. Department of State Digital Image Requirements page. Submitted as community status pending independent maintainer review. Does not check square aspect ratio (width === height), 24-bit sRGB color space, <= 20:1 JPEG compression ratio, or visual photo composition.',
    status: 'community',
    jurisdiction: 'United States',
    issuingAuthority: 'U.S. Department of State — Bureau of Consular Affairs',
    application: 'U.S. Visa online application (digital photo upload)',
    requirements: [
      {
        id: 'visa-digital-photo',
        label: 'Digital visa photograph (JPEG, 600-1200 px, <= 240 kB)',
        description:
          'Mechanical checks only: JPEG signature, conservative 240,000-byte maximum, and 600-1200 px width and height bounds. Square aspect ratio (1:1), 24-bit sRGB color space, <= 20:1 JPEG compression ratio, and visual composition must be checked separately.',
        allowedFormats: ['jpeg'],
        maxBytes: 240000,
        minWidth: 600,
        maxWidth: 1200,
        minHeight: 600,
        maxHeight: 1200,
      },
    ],
    sources: [
      {
        url: 'https://travel.state.gov/content/travel/en/us-visas/visa-information-resources/photos/digital-image-requirements.html',
        title: 'Digital Image Requirements',
        publisher: 'U.S. Department of State — Bureau of Consular Affairs',
        retrievedAt: '2026-12-07T20:15:38Z',
        locator:
          "Section 'Digital Image Requirements' -> 'The digital image must adhere to the following specifications:'",
        supports: [
          'visa-digital-photo.allowedFormats',
          'visa-digital-photo.maxBytes',
          'visa-digital-photo.minWidth',
          'visa-digital-photo.maxWidth',
          'visa-digital-photo.minHeight',
          'visa-digital-photo.maxHeight',
        ],
        notes:
          'Source states JPEG file format, <= 240 kB (encoded conservatively as 240,000 decimal bytes so passing files satisfy both 240 kB and 240 KiB), and minimum 600 x 600 px to maximum 1200 x 1200 px. Source also requires square 1:1 aspect ratio, 24-bit sRGB color space, and a compression ratio of <= 20:1, which IntakeLens v0.1 does not check.',
      },
    ],
    provenance: {
      verificationStatus: 'unverified',
      reviewNotes:
        'Primary official page directly inspected on 2026-12-07T20:15:38Z. Held at community/unverified status until an independent human maintainer reviews and promotes it.',
    },
  },
]);
