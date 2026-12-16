export type {
  SupportedFormat,
  FileFormat,
  ProfileStatus,
  VerificationStatus,
  RuleStatus,
  HeaderParseStatus,
  RequirementRule,
  ProfileSource,
  ProfileProvenance,
  RequirementProfile,
  ProfileValidationError,
  ParseProfileResult,
  SignatureResult,
  InspectedFile,
  RuleResult,
  ValidationReport,
  ResourceLimits,
} from './core/types.js';

export declare const RESOURCE_LIMITS: import('./core/types.js').ResourceLimits;
export declare const MECHANICAL_ONLY_NOTICE: string;
export declare const SUPPORTED_FORMATS: readonly ('jpeg' | 'png' | 'pdf')[];
export declare const PROFILE_STATUSES: readonly import('./core/types.js').ProfileStatus[];
export declare const VERIFICATION_STATUSES: readonly import('./core/types.js').VerificationStatus[];
export declare const PROFILE_STATUS_META: Readonly<
  Record<import('./core/types.js').ProfileStatus, { label: string; summary: string }>
>;

export declare function isSafeHttpUrl(str: string): boolean;
export declare function isReservedOrPlaceholderHost(urlStr: string): boolean;
export declare function sanitizeImportedProfile(
  profile: import('./core/types.js').RequirementProfile
): {
  profile: import('./core/types.js').RequirementProfile;
  wasDowngraded: boolean;
  originalStatus: import('./core/types.js').ProfileStatus;
};
export declare function validateProfile(raw: unknown): import('./core/types.js').ParseProfileResult;
export declare function parseProfileJson(
  jsonText: string
): import('./core/types.js').ParseProfileResult;
export declare function detectSignature(
  bytes: Uint8Array,
  scanWindowBytes?: number
): import('./core/types.js').SignatureResult;
export declare function formatFromExtension(fileName: string): import('./core/types.js').FileFormat;
export declare function formatFromMime(mime: string): import('./core/types.js').FileFormat;
export declare function evaluateRequirement(
  profile: import('./core/types.js').RequirementProfile,
  requirementId: string,
  file: import('./core/types.js').InspectedFile
): import('./core/types.js').ValidationReport;
export declare function formatBytes(bytes: number): string;
