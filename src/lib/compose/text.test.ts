import { describe, expect, it } from "vitest";
import {
  bskyPostUrl,
  countGraphemes,
  findFirstUrl,
  insertAtSelection,
  insertHashtagAt,
  isSendBlocked,
  parseBskyPostUrl,
  removeUrlFromText,
  textAfterSending,
  trimPostContent,
  unsentText,
} from "./text";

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

describe("insertHashtagAt", () => {
  it("completes a hashtag being typed", () => {
    expect(insertHashtagAt("今日 #今", "今日のごはん", 5, 5)).toEqual({ text: "今日 #今日のごはん ", cursor: 11 });
  });
  it("appends at the end with spacing", () => {
    expect(insertHashtagAt("hello", "tag", 5, 5)).toEqual({ text: "hello #tag ", cursor: 11 });
  });
  it("inserts in the middle without doubling spaces", () => {
    expect(insertHashtagAt("a b", "x", 2, 2)).toEqual({ text: "a #x b", cursor: 5 });
  });
});

describe("parseBskyPostUrl", () => {
  it("reads handle and rkey", () => {
    expect(parseBskyPostUrl("https://bsky.app/profile/alice.bsky.social/post/3kxyz")).toEqual({
      actor: "alice.bsky.social",
      rkey: "3kxyz",
    });
  });
  it("accepts a DID", () => {
    expect(parseBskyPostUrl("https://bsky.app/profile/did:plc:abc/post/3k")?.actor).toBe("did:plc:abc");
  });
  it("ignores other URLs", () => {
    expect(parseBskyPostUrl("https://bsky.app/profile/alice.bsky.social")).toBeNull();
    expect(parseBskyPostUrl("https://example.com/profile/a/post/b")).toBeNull();
  });
});

describe("removeUrlFromText", () => {
  it("removes the URL and keeps the rest", () => {
    expect(removeUrlFromText("これ見て https://bsky.app/x 面白い", "https://bsky.app/x")).toBe("これ見て 面白い");
    expect(removeUrlFromText("感想\nhttps://bsky.app/x", "https://bsky.app/x")).toBe("感想");
    expect(removeUrlFromText("https://bsky.app/x", "https://bsky.app/x")).toBe("");
  });
});

describe("unsentText", () => {
  it("is empty when nothing was added while sending", () => {
    expect(unsentText("送った文", "送った文")).toBe("");
    expect(unsentText("送った文", "送った文\n")).toBe("");
    expect(unsentText("送った文", "")).toBe("");
  });
  it("keeps only what was added after the sent text", () => {
    expect(unsentText("送った文", "送った文次の文")).toBe("次の文");
    expect(unsentText("送った文", "送った文\n\n次の文\n続き")).toBe("次の文\n続き");
  });
  it("keeps everything when the sent text itself was edited", () => {
    expect(unsentText("送った文", "先頭に送った文")).toBe("先頭に送った文");
    expect(unsentText("送った文", "送ったぶん")).toBe("送ったぶん");
  });
});

describe("sending while an IME conversion is open", () => {
  it("blocks another send until the typed text is merged back", () => {
    expect(isSendBlocked(true, null)).toBe(true);
    expect(isSendBlocked(false, "原稿つぎ")).toBe(true);
    expect(isSendBlocked(false, "")).toBe(true);
    expect(isSendBlocked(false, null)).toBe(false);
  });
  it("keeps the whole text after a failed post", () => {
    expect(textAfterSending("原稿", "原稿", "原稿確定")).toBe("原稿確定");
  });
  it("keeps only the unsent part after a successful post", () => {
    expect(textAfterSending("原稿", "", "原稿確定")).toBe("確定");
  });
  it("keeps the text typed after an image-only post", () => {
    expect(textAfterSending("", "", "つぎ")).toBe("つぎ");
  });
});
