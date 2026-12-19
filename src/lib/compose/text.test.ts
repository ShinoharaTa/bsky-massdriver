import { describe, expect, it } from "vitest";
import { bskyPostUrl, countGraphemes, findFirstUrl, insertAtSelection, trimPostContent } from "./text";

describe("countGraphemes", () => {
  it("counts emoji sequences as one", () => {
    expect(countGraphemes("👨‍👩‍👧")).toBe(1);
    expect(countGraphemes("👍🏽")).toBe(1);
    expect("👨‍👩‍👧".length).toBeGreaterThan(1);
  });
  it("counts Japanese characters one by one", () => {
    expect(countGraphemes("今日のごはん")).toBe(6);
  });
  it("returns 0 for empty text", () => {
    expect(countGraphemes("")).toBe(0);
  });
});

describe("trimPostContent", () => {
  it("trims full-width spaces and newlines", () => {
    expect(trimPostContent("\u3000 hello\n\n")).toBe("hello");
  });
});

describe("findFirstUrl", () => {
  it("finds the first URL and drops trailing punctuation", () => {
    expect(findFirstUrl("読んだ https://example.com/a?b=1。 よかった")).toBe("https://example.com/a?b=1");
  });
  it("stops at Japanese brackets", () => {
    expect(findFirstUrl("「https://example.com/x」")).toBe("https://example.com/x");
  });
  it("returns null without a URL", () => {
    expect(findFirstUrl("no link here")).toBeNull();
  });
  it("can be called repeatedly", () => {
    expect(findFirstUrl("https://a.example")).toBe("https://a.example");
    expect(findFirstUrl("https://b.example")).toBe("https://b.example");
  });
});

describe("bskyPostUrl", () => {
  it("builds a bsky.app URL from an at-uri", () => {
    expect(bskyPostUrl("alice.bsky.social", "at://did:plc:abc/app.bsky.feed.post/3kxyz")).toBe(
      "https://bsky.app/profile/alice.bsky.social/post/3kxyz"
    );
  });
  it("falls back to the DID without a handle", () => {
    expect(bskyPostUrl("", "at://did:plc:abc/app.bsky.feed.post/3kxyz")).toBe(
      "https://bsky.app/profile/did:plc:abc/post/3kxyz"
    );
  });
  it("returns null for other records", () => {
    expect(bskyPostUrl("a", "at://did:plc:abc/app.bsky.feed.like/1")).toBeNull();
  });
});

describe("insertAtSelection", () => {
  it("adds a space before the snippet when needed", () => {
    expect(insertAtSelection("hello", "#tag ", 5, 5)).toEqual({ text: "hello #tag ", cursor: 11 });
  });
  it("replaces the selection", () => {
    expect(insertAtSelection("a XX b", "Y", 2, 4)).toEqual({ text: "a Y b", cursor: 3 });
  });
  it("inserts into empty text without a space", () => {
    expect(insertAtSelection("", "hi", 0, 0)).toEqual({ text: "hi", cursor: 2 });
  });
});
