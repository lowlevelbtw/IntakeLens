import type {
  InspectedFile,
  RequirementProfile,
  ResourceLimits,
  ValidationReport,
} from '../core/types.js';

export declare function decodeImageDimensions(
  blob: Blob
): Promise<{ width: number; height: number }>;

export declare function inspectLocalFile(
  file: File | Blob,
  limits?: ResourceLimits
): Promise<InspectedFile>;

export declare function buildOutputFileName(
  originalName: string,
  width: number,
  height: number,
  format: 'jpeg' | 'png'
): string;

export declare function computeDrawRect(
  srcW: number,
  srcH: number,
  dstW: number,
  dstH: number,
  fitMode: 'contain' | 'cover' | 'stretch'
): {
  sx: number;
  sy: number;
  sw: number;
  sh: number;
  dx: number;
  dy: number;
  dw: number;
  dh: number;
};

export interface TransformOptions {
  file: File;
  profile: RequirementProfile;
  requirementId: string;
  targetWidth: number;
  targetHeight: number;
  outputFormat: 'jpeg' | 'png';
  quality?: number;
  fitMode?: 'contain' | 'cover' | 'stretch';
  limits?: ResourceLimits;
}

export interface TransformResult {
  outputFile: File;
  outputBlob: Blob;
  outputName: string;
  outputInspection: InspectedFile;
  outputReport: ValidationReport;
  parameters: {
    targetWidth: number;
    targetHeight: number;
    outputFormat: 'jpeg' | 'png';
    fitMode: 'contain' | 'cover' | 'stretch';
    quality: number | null;
  };
}

export declare function transformAndRevalidateImage(
  options: TransformOptions
): Promise<TransformResult>;
