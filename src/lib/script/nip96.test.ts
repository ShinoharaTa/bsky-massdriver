import { describe, expect, it } from "vitest";
import { buildImetaTag } from "./nip96";

describe("buildImetaTag", () => {
  it("prefers the server's NIP-94 fields and adds ALT", () => {
    const tag = buildImetaTag(
      {
        url: "https://media.example/a.webp",
        tags: [
          ["url", "https://media.example/a.webp"],
          ["m", "image/webp"],
          ["x", "abc"],
          ["ox", "def"],
          ["dim", "1200x800"],
          ["blurhash", "LKO2"],
        ],
      },
      { type: "image/jpeg", width: 10, height: 10, alt: "夕焼け" }
    );
    expect(tag).toEqual([
      "imeta",
      "url https://media.example/a.webp",
      "m image/webp",
      "x abc",
      "ox def",
      "dim 1200x800",
      "blurhash LKO2",
      "alt 夕焼け",
    ]);
  });

  it("fills type and size locally when the server gives none", () => {
    expect(buildImetaTag({ url: "https://m/x", tags: [] }, { type: "image/webp", width: 3, height: 2 })).toEqual([
      "imeta",
      "url https://m/x",
      "m image/webp",
      "dim 3x2",
    ]);
  });
});
