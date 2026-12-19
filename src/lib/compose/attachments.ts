export type AttachmentStatus = "processing" | "ready" | "error";

export type AttachmentItem = {
  id: string;
  originalFile: File;
  processedFile: File | null;
  previewUrl: string;
  status: AttachmentStatus;
  errorMessage: string;
  originalSize: number;
  processedSize: number | null;
  width: number | null;
  height: number | null;
  outputType: string | null;
  convertedFrom: string | null;
  alt: string;
};

export const MAX_ATTACHMENTS = 4;
