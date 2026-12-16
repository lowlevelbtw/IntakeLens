export type SupportedFormat = 'jpeg' | 'png' | 'pdf';
export type FileFormat = SupportedFormat | 'unknown';

export type ProfileStatus =
  | 'fictional'
  | 'custom'
  | 'community'
  | 'verified'
  | 'expired'
  | 'withdrawn';

export type VerificationStatus =
  | 'unverified'
  | 'reviewed'
  | 'verified'
  | 'expired'
  | 'withdrawn';

export type RuleStatus = 'pass' | 'fail' | 'warning' | 'not_checked';

export type HeaderParseStatus =
  | 'ok'
  | 'missing_or_truncated'
  | 'sof_beyond_window'
  | 'malformed_header'
  | 'not_applicable';

export interface RequirementRule {
  id: string;
  label: string;
  description?: string;
  allowedFormats: SupportedFormat[];
  minBytes?: number;
  maxBytes?: number;
  exactWidth?: number;
  exactHeight?: number;
  minWidth?: number;
  maxWidth?: number;
  minHeight?: number;
  maxHeight?: number;
}

export interface ProfileSource {
  url: string;
  title: string;
  publisher: string;
  retrievedAt: string;
  locator: string;
  supports: string[];
  notes?: string;
}

export interface ProfileProvenance {
  verificationStatus?: VerificationStatus;
  lastVerifiedAt?: string;
  reviewer?: string;
  reviewNotes?: string;
}

export interface RequirementProfile {
  $schema?: string;
  schemaVersion: '1.0';
  id: string;
  version: string;
  title: string;
  description: string;
  status: ProfileStatus;
  jurisdiction?: string;
  issuingAuthority?: string;
  application?: string;
  cycle?: string;
  validFrom?: string;
  validUntil?: string;
  requirements: RequirementRule[];
  sources?: ProfileSource[];
  provenance?: ProfileProvenance;
}

export interface ProfileValidationError {
  path: string;
  code: string;
  message: string;
}

export interface ParseProfileResult {
  ok: boolean;
  profile?: RequirementProfile;
  errors: ProfileValidationError[];
}

export interface SignatureResult {
  detectedFormat: FileFormat;
  signatureMatched: boolean;
  headerStatus: HeaderParseStatus;
  headerDimensions?: {
    width: number;
    height: number;
  };
  notes?: string;
}

export interface InspectedFile {
  name: string;
  size: number;
  declaredMime: string;
  detectedFormat: FileFormat;
  extensionFormat: FileFormat;
  mimeFormat: FileFormat;
  width?: number;
  height?: number;
  preflightError?: string;
  decodeError?: string;
  capExceeded?: {
    kind: 'file_bytes' | 'decoded_pixels';
    actual: number;
    limit: number;
    message: string;
  };
}

export interface RuleResult {
  ruleId: string;
  status: RuleStatus;
  message: string;
  actual?: string | number;
  expected?: string;
  explanation?: string;
  limitation?: string;
}

export interface ValidationReport {
  profileId: string;
  profileVersion: string;
  profileStatus: ProfileStatus;
  requirementId: string;
  requirementLabel: string;
  fileName: string;
  fileSizeBytes: number;
  detectedFormat: FileFormat;
  results: RuleResult[];
  summary: {
    pass: number;
    fail: number;
    warning: number;
    notChecked: number;
  };
  mechanicalOnlyNotice: string;
}

export interface ResourceLimits {
  readonly MAX_FILE_BYTES: number;
  readonly MAX_DECODED_PIXELS: number;
  readonly MAX_PROFILE_JSON_BYTES: number;
  readonly MAX_PROFILE_JSON_DEPTH: number;
  readonly SIGNATURE_READ_BYTES: number;
}
