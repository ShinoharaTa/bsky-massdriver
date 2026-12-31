import { describe, expect, it } from "vitest";
import { countGraphemes } from "./text";
import { hasManualBreak, joinForSinglePost, padForImages, splitIntoThread } from "./thread";

describe("limits that come from a server", () => {
  it.each([0.5, 0, -1, NaN, Infinity])("ignores a limit of %s instead of looping forever", (max) => {
    expect(splitIntoThread("hello", max)).toEqual(["hello"]);
  });

  it("rounds a fractional limit down", () => {
    expect(splitIntoThread("aaaa", 2.9)).toEqual(["aa", "aa"]);
  });

  it("adds items for the images past the per-post limit", () => {
    expect(padForImages(["a"], 6, 4)).toEqual(["a", ""]);
    expect(padForImages(["a", "b"], 6, 4)).toEqual(["a", "b"]);
    expect(padForImages([], 0, 4)).toEqual([""]);
    expect(padForImages(["a"], 2, 0.5)).toEqual(["a", ""]);
  });
});

describe("splitIntoThread", () => {
  it("keeps a short post as one item", () => {
    expect(splitIntoThread("hello")).toEqual(["hello"]);
  });

  it("splits on --- lines", () => {
    expect(splitIntoThread("one\n---\ntwo\n  ---  \nthree")).toEqual(["one", "two", "three"]);
    expect(hasManualBreak("a\n---\nb")).toBe(true);
    expect(hasManualBreak("a --- b")).toBe(false);
  });

  it("cuts long text at a blank line when it can", () => {
    const first = "あ".repeat(200);
    const second = "い".repeat(200);
    expect(splitIntoThread(`${first}\n\n${second}`)).toEqual([first, second]);
  });

  it("cuts at the end of a sentence", () => {
    const sentence = "これはテストの文章です。";
    const text = sentence.repeat(40);
    const parts = splitIntoThread(text);
    expect(parts.length).toBeGreaterThan(1);
    for (const part of parts) {
      expect(countGraphemes(part)).toBeLessThanOrEqual(300);
      expect(part.endsWith("。")).toBe(true);
    }
    expect(parts.join("")).toBe(text);
  });

  it("hard-cuts text with no natural break", () => {
    const parts = splitIntoThread("x".repeat(650));
    expect(parts.map((p) => p.length)).toEqual([300, 300, 50]);
  });

  it("never splits an emoji sequence", () => {
    const parts = splitIntoThread("👨‍👩‍👧".repeat(301));
    expect(parts.map(countGraphemes)).toEqual([300, 1]);
  });

  it("drops empty sections", () => {
    expect(splitIntoThread("---\n\na\n---\n---\n")).toEqual(["a"]);
  });
});

describe("joinForSinglePost", () => {
  it("removes the --- lines", () => {
    expect(joinForSinglePost("one\n---\ntwo")).toBe("one\n\ntwo");
  });
});
