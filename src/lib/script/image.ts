import { BSKY_IMAGE_MAX_BYTES, BSKY_IMAGE_MAX_DIMENSION } from "./bsky";
import { translate } from "../i18n";

const SUPPORTED_IMAGE_TYPES = new Set([
  "image/jpeg",
  "image/png",
  "image/webp",
]);

const LOSSY_QUALITIES = [0.92, 0.84, 0.76, 0.68, 0.6, 0.52, 0.44, 0.36];

export type ImagePreprocessConfig = {
  maxBytes: number;
  maxDimension: number;
  /** Upper bound on width × height, for servers that limit the pixel count rather than the long side */
  maxPixels?: number;
  forceWebP?: boolean;
  /**
   * Keep the original file when it already fits. Off by default: re-encoding on the device drops
   * EXIF data such as the GPS location of a phone photo before it leaves the device.
   */
  keepOriginalWhenFits?: boolean;
};

// Bluesky allows up to 2 MB per image (was 1 MB) and shows images up to 2000 px on the long side
export const BLUESKY_IMAGE_CONFIG: ImagePreprocessConfig = {
  maxBytes: BSKY_IMAGE_MAX_BYTES,
  maxDimension: BSKY_IMAGE_MAX_DIMENSION,
};

export const NOSTR_DEFAULT_MAX_BYTES = 4_000_000;

// Nostr media servers keep what they get, so send a sharper image in a compact format (WebP).
// The size cap follows the media server's own limit when it publishes one (NIP-96 plans).
export function nostrImageConfig(serverMaxBytes?: number | null): ImagePreprocessConfig {
  const maxBytes = Math.min(serverMaxBytes && serverMaxBytes > 0 ? serverMaxBytes : NOSTR_DEFAULT_MAX_BYTES, NOSTR_DEFAULT_MAX_BYTES);
  return { maxBytes, maxDimension: 2560, forceWebP: true };
}

export const NOSTR_IMAGE_CONFIG: ImagePreprocessConfig = nostrImageConfig();

// Mastodon-API servers publish their limits (bytes and total pixels); stay within both
export function mastodonImageConfig(limits: { imageSizeLimit: number; imageMatrixLimit: number }): ImagePreprocessConfig {
  return {
    maxBytes: Math.min(limits.imageSizeLimit, 8_000_000),
    maxDimension: 3840,
    maxPixels: limits.imageMatrixLimit,
  };
}

export type ProcessedImageResult =
  | {
      ok: true;
      file: File;
      width: number;
      height: number;
      bytes: number;
      resized: boolean;
      outputType: string;
      convertedFrom: string | null;
    }
  | {
      ok: false;
      /** The file can't be used anywhere (wrong type or broken), as opposed to not fitting these limits */
      unusable?: boolean;
      error: string;
      width: number;
      height: number;
      bytes: number;
    };

type LoadedImage = {
  bitmap: ImageBitmap | HTMLImageElement;
  width: number;
  height: number;
  cleanup: () => void;
};

export async function preprocessImage(
  file: File,
  config: ImagePreprocessConfig = BLUESKY_IMAGE_CONFIG
): Promise<ProcessedImageResult> {
  if (!SUPPORTED_IMAGE_TYPES.has(file.type)) {
    return {
      ok: false,
      unusable: true,
      error: translate("error.image.unsupported"),
      width: 0,
      height: 0,
      bytes: file.size,
    };
  }

  const { maxBytes, maxDimension, forceWebP, maxPixels, keepOriginalWhenFits } = config;
  let loaded: LoadedImage;
  try {
    loaded = await loadImage(file);
  } catch {
    return {
      ok: false,
      unusable: true,
      error: translate("error.image.loadFailed"),
      width: 0,
      height: 0,
      bytes: file.size,
    };
  }
  const { width, height } = fitWithinPixels(
    fitWithinBounds(loaded.width, loaded.height, maxDimension),
    maxPixels
  );
  const resized = width !== loaded.width || height !== loaded.height;
  const outputType = forceWebP ? "image/webp" : file.type;
  const needsConversion = !!forceWebP && file.type !== "image/webp";

  try {
    if (keepOriginalWhenFits && !resized && !needsConversion && file.size <= maxBytes) {
      return {
        ok: true,
        file,
        width: loaded.width,
        height: loaded.height,
        bytes: file.size,
        resized: false,
        outputType: file.type,
        convertedFrom: null,
      };
    }

    const bgColor = (outputType === "image/jpeg" || (file.type === "image/png" && outputType !== "image/png"))
      ? "#ffffff"
      : undefined;
    const canvas = renderToCanvas(loaded.bitmap, width, height, bgColor);
    if (!canvas) {
      return {
        ok: false,
        error: translate("error.image.processFailed"),
        width,
        height,
        bytes: file.size,
      };
    }

    if (outputType === "image/png" && !forceWebP) {
      const pngBlob = await canvasToBlob(canvas, "image/png");
      if (!pngBlob) {
        return {
          ok: false,
          error: translate("error.image.pngConvertFailed"),
          width,
          height,
          bytes: file.size,
        };
      }
      if (pngBlob.size > maxBytes) {
        const jpegCanvas = renderToCanvas(loaded.bitmap, width, height, "#ffffff");
        if (!jpegCanvas) {
          return {
            ok: false,
            error: translate("error.image.pngToJpegFailed"),
            width,
            height,
            bytes: pngBlob.size,
          };
        }
        const jpegResult = await encodeLossyWithinLimit(jpegCanvas, file, "image/jpeg", maxBytes);
        if (jpegResult) {
          return {
            ok: true,
            file: jpegResult.file,
            width,
            height,
            bytes: jpegResult.file.size,
            resized: true,
            outputType: jpegResult.file.type,
            convertedFrom: file.type,
          };
        }
        return {
          ok: false,
          error: translate("error.image.pngTooLarge", { maxKB: formatKB(maxBytes) }),
          width,
          height,
          bytes: pngBlob.size,
        };
      }

      return {
        ok: true,
        file: new File([pngBlob], file.name, {
          type: file.type,
          lastModified: Date.now(),
        }),
        width,
        height,
        bytes: pngBlob.size,
        resized: true,
        outputType: file.type,
        convertedFrom: null,
      };
    }

    const targetType = forceWebP ? "image/webp" : outputType;
    let lossyResult = await encodeLossyWithinLimit(canvas, file, targetType, maxBytes);
    if (!lossyResult && targetType === "image/webp") {
      // Safari can't write WebP: use JPEG there
      const jpegCanvas = renderToCanvas(loaded.bitmap, width, height, "#ffffff");
      if (jpegCanvas) lossyResult = await encodeLossyWithinLimit(jpegCanvas, file, "image/jpeg", maxBytes);
    }
    if (lossyResult) {
      return {
        ok: true,
        file: lossyResult.file,
        width,
        height,
        bytes: lossyResult.file.size,
        resized: resized || needsConversion,
        outputType: lossyResult.file.type,
        convertedFrom: lossyResult.convertedFrom,
      };
    }

    return {
      ok: false,
      error: translate("error.image.tooLarge", { label: mimeLabel(file.type), maxKB: formatKB(maxBytes) }),
      width,
      height,
      bytes: file.size,
    };
  } finally {
    loaded.cleanup();
  }
}

export function fitWithinPixels(size: { width: number; height: number }, maxPixels?: number) {
  if (!maxPixels || size.width * size.height <= maxPixels) return size;
  const scale = Math.sqrt(maxPixels / (size.width * size.height));
  return {
    width: Math.max(1, Math.floor(size.width * scale)),
    height: Math.max(1, Math.floor(size.height * scale)),
  };
}

export function fitWithinBounds(width: number, height: number, maxDimension: number) {
  const longest = Math.max(width, height);
  if (longest <= maxDimension) return { width, height };
  const scale = maxDimension / longest;
  return {
    width: Math.max(1, Math.round(width * scale)),
    height: Math.max(1, Math.round(height * scale)),
  };
}

function renderToCanvas(
  bitmap: ImageBitmap | HTMLImageElement,
  width: number,
  height: number,
  background?: string
) {
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const context = canvas.getContext("2d");
  if (!context) return null;
  if (background) {
    context.fillStyle = background;
    context.fillRect(0, 0, width, height);
  }
  context.drawImage(bitmap, 0, 0, width, height);
  return canvas;
}

async function loadImage(file: File): Promise<LoadedImage> {
  const objectUrl = URL.createObjectURL(file);

  if ("createImageBitmap" in window) {
    const bitmap = await createImageBitmap(file).catch((error) => {
      URL.revokeObjectURL(objectUrl);
      throw error;
    });
    return {
      bitmap,
      width: bitmap.width,
      height: bitmap.height,
      cleanup: () => {
        bitmap.close();
        URL.revokeObjectURL(objectUrl);
      },
    };
  }

  const image = await new Promise<HTMLImageElement>((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error(translate("error.image.loadFailed")));
    img.src = objectUrl;
  });

  return {
    bitmap: image,
    width: image.naturalWidth,
    height: image.naturalHeight,
    cleanup: () => URL.revokeObjectURL(objectUrl),
  };
}

function canvasToBlob(canvas: HTMLCanvasElement, type: string, quality?: number) {
  return new Promise<Blob | null>((resolve) => {
    canvas.toBlob((blob) => resolve(blob), type, quality);
  });
}

async function encodeLossyWithinLimit(
  canvas: HTMLCanvasElement,
  file: File,
  outputType: "image/jpeg" | "image/webp" | string,
  maxBytes: number = BSKY_IMAGE_MAX_BYTES
) {
  for (const quality of LOSSY_QUALITIES) {
    const blob = await canvasToBlob(canvas, outputType, quality);
    // A browser that can't write this type hands back a PNG instead
    if (!blob || blob.type !== outputType) return null;
    if (blob.size <= maxBytes) {
      return {
        file: new File([blob], renameFileExtension(file.name, outputType), {
          type: outputType,
          lastModified: Date.now(),
        }),
        convertedFrom: outputType === file.type ? null : file.type,
      };
    }
  }
  return null;
}

export function renameFileExtension(fileName: string, type: string) {
  const suffix = type === "image/jpeg" ? ".jpg" : type === "image/webp" ? ".webp" : "";
  if (!suffix) return fileName;
  return fileName.replace(/\.[^.]+$/u, "") + suffix;
}

export function formatKB(bytes: number) {
  return (bytes / 1024).toFixed(2);
}

export function mimeLabel(type: string) {
  if (type === "image/jpeg") return "JPEG";
  if (type === "image/webp") return "WebP";
  if (type === "image/png") return "PNG";
  return translate("image.generic");
}
