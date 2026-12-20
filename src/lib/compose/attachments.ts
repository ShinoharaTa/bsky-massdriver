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

// Bluesky and most Mastodon servers take 4 images per post; past that, the images continue
// in the following posts of a thread (Nostr takes them all in one note).
export const MAX_ATTACHMENTS = 16;
export const IMAGES_PER_POST = 4;
