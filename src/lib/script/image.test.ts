import { afterEach, describe, expect, it, vi } from "vitest";
import {
  fitWithinBounds,
  fitWithinPixels,
  formatKB,
  mastodonImageConfig,
  mimeLabel,
  nostrImageConfig,
  preprocessImage,
  renameFileExtension,
} from "./image";
import { locale, translate } from "../i18n";

describe("fitWithinBounds", () => {
  it("returns original dimensions when within bounds", () => {
    expect(fitWithinBounds(800, 600, 2000)).toEqual({ width: 800, height: 600 });
  });

  it("scales down landscape image by longest side", () => {
    const result = fitWithinBounds(4000, 2000, 2000);
    expect(result.width).toBe(2000);
    expect(result.height).toBe(1000);
  });

  it("scales down portrait image by longest side", () => {
    const result = fitWithinBounds(1500, 3000, 2000);
    expect(result.width).toBe(1000);
    expect(result.height).toBe(2000);
  });

  it("scales down square image", () => {
    const result = fitWithinBounds(4000, 4000, 2000);
    expect(result.width).toBe(2000);
    expect(result.height).toBe(2000);
  });

  it("returns at least 1x1", () => {
    const result = fitWithinBounds(10000, 1, 100);
    expect(result.width).toBe(100);
    expect(result.height).toBeGreaterThanOrEqual(1);
  });
});

describe("renameFileExtension", () => {
  it("renames .png to .jpg for JPEG type", () => {
    expect(renameFileExtension("photo.png", "image/jpeg")).toBe("photo.jpg");
  });

  it("renames .jpg to .webp for WebP type", () => {
    expect(renameFileExtension("photo.jpg", "image/webp")).toBe("photo.webp");
  });

  it("keeps original name for PNG type", () => {
    expect(renameFileExtension("photo.png", "image/png")).toBe("photo.png");
  });

  it("handles filenames without extension", () => {
    expect(renameFileExtension("photo", "image/jpeg")).toBe("photo.jpg");
  });

  it("handles filenames with multiple dots", () => {
    expect(renameFileExtension("my.vacation.photo.png", "image/jpeg")).toBe(
      "my.vacation.photo.jpg",
    );
  });
});

describe("formatKB", () => {
  it("formats bytes to KB with 2 decimal places", () => {
    expect(formatKB(1024)).toBe("1.00");
    expect(formatKB(1_000_000)).toBe("976.56");
    expect(formatKB(512)).toBe("0.50");
  });

  it("formats 0 bytes", () => {
    expect(formatKB(0)).toBe("0.00");
  });
});

describe("mimeLabel", () => {
  it("returns JPEG for image/jpeg", () => {
    expect(mimeLabel("image/jpeg")).toBe("JPEG");
  });

  it("returns WebP for image/webp", () => {
    expect(mimeLabel("image/webp")).toBe("WebP");
  });

  it("returns PNG for image/png", () => {
    expect(mimeLabel("image/png")).toBe("PNG");
  });

  it("returns fallback for unknown types", () => {
    locale.set("ja");
    expect(mimeLabel("image/gif")).toBe(translate("image.generic"));
  });
});


describe("fitWithinPixels", () => {
  it("scales down to the pixel budget and keeps the ratio", () => {
    const out = fitWithinPixels({ width: 4000, height: 3000 }, 8_294_400);
    expect(out.width * out.height).toBeLessThanOrEqual(8_294_400);
    expect(Math.abs(out.width / out.height - 4 / 3)).toBeLessThan(0.01);
  });
  it("leaves small images alone", () => {
    expect(fitWithinPixels({ width: 100, height: 100 }, 8_294_400)).toEqual({ width: 100, height: 100 });
  });
});

describe("platform image configs", () => {
  it("caps Nostr at the server's limit", () => {
    expect(nostrImageConfig(1_000_000).maxBytes).toBe(1_000_000);
    expect(nostrImageConfig(null).maxBytes).toBe(4_000_000);
    expect(nostrImageConfig(50_000_000).maxBytes).toBe(4_000_000);
    expect(nostrImageConfig().forceWebP).toBe(true);
  });
  it("follows the Mastodon server's limits", () => {
    const config = mastodonImageConfig({ imageSizeLimit: 10_000_000, imageMatrixLimit: 8_294_400 });
    expect(config.maxBytes).toBe(8_000_000);
    expect(config.maxPixels).toBe(8_294_400);
  });
});

describe("preprocessImage", () => {
  afterEach(() => vi.unstubAllGlobals());

  // The canvas only ever sees pixels. `encode` decides what comes out for each requested type.
  function stubCanvas(encode: (type: string) => Blob) {
    const createImageBitmap = vi.fn<(file: File) => Promise<unknown>>(async () => ({ width: 100, height: 50, close: () => {} }));
    vi.stubGlobal("window", { createImageBitmap });
    vi.stubGlobal("createImageBitmap", createImageBitmap);
    vi.stubGlobal("document", {
      createElement: () => ({
        getContext: () => ({ fillRect: () => {}, drawImage: () => {} }),
        toBlob: (done: (blob: Blob) => void, type: string) => done(encode(type)),
      }),
    });
    return createImageBitmap;
  }

  // JPEG start, then an APP1 segment with EXIF
  const exif = new Uint8Array([0xff, 0xd8, 0xff, 0xe1, 0x00, 0x10, ...new TextEncoder().encode("Exif\0\0GPS35.68N")]);
  const photo = new File([exif], "photo.jpg", { type: "image/jpeg" });

  it("re-encodes a photo that already fits, so its EXIF data stays on the device", async () => {
    stubCanvas((type) => new Blob(["pixels"], { type }));
    for (const config of [undefined, nostrImageConfig(), mastodonImageConfig({ imageSizeLimit: 1e7, imageMatrixLimit: 1e7 })]) {
      const result = await preprocessImage(photo, config);
      if (!result.ok) throw new Error(result.error);
      expect(await result.file.text()).toBe("pixels");
    }
  });

  it("reports an image that can't fit without calling the file unusable", async () => {
    stubCanvas((type) => new Blob(["x".repeat(500)], { type }));
    const result = await preprocessImage(photo, nostrImageConfig(100));
    expect(result.ok).toBe(false);
    expect(result).not.toHaveProperty("unusable");
  });

  it("uses JPEG where the browser can't write WebP", async () => {
    stubCanvas((type) => new Blob(["pixels"], { type: type === "image/webp" ? "image/png" : type }));
    const result = await preprocessImage(photo, nostrImageConfig());
    expect(result.ok && result.file.type).toBe("image/jpeg");
    expect(result.ok && result.file.name).toBe("photo.jpg");
  });

  it("marks broken files and other types as unusable", async () => {
    stubCanvas((type) => new Blob(["pixels"], { type })).mockRejectedValueOnce(new Error("decode"));
    expect(await preprocessImage(photo)).toMatchObject({ ok: false, unusable: true, error: translate("error.image.loadFailed") });
    expect(await preprocessImage(new File(["x"], "a.gif", { type: "image/gif" }))).toMatchObject({ ok: false, unusable: true });
  });
});
