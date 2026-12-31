import { beforeEach, describe, expect, it, vi } from "vitest";

// A stand-in for AtpAgent that records what would be posted
const calls = vi.hoisted(() => ({ posts: [] as Record<string, unknown>[], uploads: 0 }));

vi.mock("@atproto/api", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@atproto/api")>();
  class FakeAgent {
    resumeSession = vi.fn(async () => undefined);
    uploadBlob = vi.fn(async () => {
      calls.uploads++;
      return { data: { blob: { ref: `blob${calls.uploads}` } } };
    });
    resolveHandle = vi.fn(async () => ({ data: { did: "did:plc:quoted" } }));
    getPosts = vi.fn(async ({ uris }: { uris: string[] }) => ({
      data: { posts: [{ uri: uris[0], cid: "cid-quoted", author: { handle: "q.test" }, record: { text: "q" } }] },
    }));
    post = vi.fn(async (record: Record<string, unknown>) => {
      calls.posts.push(record);
      const n = calls.posts.length;
      return { uri: `at://did:plc:me/app.bsky.feed.post/r${n}`, cid: `c${n}` };
    });
  }
  return { ...actual, AtpAgent: FakeAgent };
});

import { postToBluesky, type BlueskyStoredAccount } from "./bsky";

const account = {
  id: "did:plc:me",
  handle: "me.test",
  platform: "bluesky",
  session: {},
} as unknown as BlueskyStoredAccount;

beforeEach(() => {
  calls.posts = [];
  calls.uploads = 0;
});

describe("postToBluesky", () => {
  it("posts a thread as a reply chain and links to the first post", async () => {
    const result = await postToBluesky(account, "one", [], { continuation: ["two", "three"] });
    expect(result.success).toBe(true);
    expect(result.postUrl).toBe("https://bsky.app/profile/me.test/post/r1");
    expect(calls.posts.map((p) => p.text)).toEqual(["one", "two", "three"]);
    expect(calls.posts[0].reply).toBeUndefined();
    expect(calls.posts[1].reply).toEqual({
      root: { uri: "at://did:plc:me/app.bsky.feed.post/r1", cid: "c1" },
      parent: { uri: "at://did:plc:me/app.bsky.feed.post/r1", cid: "c1" },
    });
    expect(calls.posts[2].reply).toEqual({
      root: { uri: "at://did:plc:me/app.bsky.feed.post/r1", cid: "c1" },
      parent: { uri: "at://did:plc:me/app.bsky.feed.post/r2", cid: "c2" },
    });
  });

  it("quotes a post by handle", async () => {
    const result = await postToBluesky(account, "look", [], { quote: { actor: "q.test", rkey: "abc" } });
    expect(result.success).toBe(true);
    expect(calls.posts[0].embed).toEqual({
      $type: "app.bsky.embed.record",
      record: { uri: "at://did:plc:quoted/app.bsky.feed.post/abc", cid: "cid-quoted" },
    });
  });

  it("puts the link card on the thread item that holds its URL", async () => {
    await postToBluesky(account, "intro", [], {
      continuation: ["read https://example.com/a"],
      linkCard: { uri: "https://example.com/a", title: "A", description: "" },
    });
    expect(calls.posts[0].embed).toBeUndefined();
    expect(calls.posts[1].embed).toMatchObject({
      $type: "app.bsky.embed.external",
      external: { uri: "https://example.com/a", title: "A" },
    });
  });

  it("reports how far a thread got when a later item fails", async () => {
    // Make the second post call throw
    let n = 0;
    const spy = vi.spyOn(calls.posts, "push").mockImplementation((...items) => {
      n++;
      if (n === 2) throw new Error("boom");
      return Array.prototype.push.apply(calls.posts, items);
    });
    const result = await postToBluesky(account, "one", [], { continuation: ["two", "three"] });
    spy.mockRestore();
    expect(result.success).toBe(false);
    expect(result.error).toContain("1/3");
    expect(result.postUrl).toBe("https://bsky.app/profile/me.test/post/r1");
  });

  it("continues a failed thread after the last posted item", async () => {
    const image = (id: string) => ({ id, file: new File(["x"], "a.jpg", { type: "image/jpeg" }), width: 10, height: 10, alt: "" });
    const images = Array.from({ length: 12 }, (_, i) => image(`i${i}`));
    let n = 0;
    const spy = vi.spyOn(calls.posts, "push").mockImplementation((...items) => {
      n++;
      if (n === 2) throw new Error("boom");
      return Array.prototype.push.apply(calls.posts, items);
    });
    const failed = await postToBluesky(account, "photos", images);
    spy.mockRestore();
    expect(failed.success).toBe(false);
    expect(failed.resume?.posted).toHaveLength(1);

    calls.uploads = 0;
    const retried = await postToBluesky(account, "photos", images, { resume: failed.resume });
    expect(retried.success).toBe(true);
    expect(retried.postUrl).toBe("https://bsky.app/profile/me.test/post/r1");
    expect(calls.posts.map((p) => p.text)).toEqual(["photos", ""]);
    expect(calls.uploads).toBe(2);
    expect(calls.posts[1].reply).toEqual({
      root: { uri: "at://did:plc:me/app.bsky.feed.post/r1", cid: "c1" },
      parent: { uri: "at://did:plc:me/app.bsky.feed.post/r1", cid: "c1" },
    });
  });

  it("does not post anything when the posted part was edited before the retry", async () => {
    const resume = { posted: ["something else"], root: { id: "at://x", cid: "c" }, last: { id: "at://x", cid: "c" }, url: "https://u" };
    const result = await postToBluesky(account, "edited", [], { continuation: ["two"], resume });
    expect(result.success).toBe(false);
    expect(result.postUrl).toBe("https://u");
    expect(result.resume).toEqual(resume);
    expect(calls.posts).toHaveLength(0);
  });

  it("keeps up to 4 images in the images embed", async () => {
    const image = { file: new File(["x"], "a.jpg", { type: "image/jpeg" }), width: 10, height: 10, alt: "" };
    await postToBluesky(account, "photos", Array(4).fill(image));
    expect(calls.posts).toHaveLength(1);
    expect((calls.posts[0].embed as { $type: string }).$type).toBe("app.bsky.embed.images");
  });

  it("puts 5 to 10 images in one gallery post", async () => {
    const image = { file: new File(["x"], "a.jpg", { type: "image/jpeg" }), width: 10, height: 10, alt: "a" };
    const result = await postToBluesky(account, "photos", Array(7).fill(image));
    expect(result.success).toBe(true);
    expect(calls.posts).toHaveLength(1);
    const embed = calls.posts[0].embed as { $type: string; items: Record<string, unknown>[] };
    expect(embed.$type).toBe("app.bsky.embed.gallery");
    expect(embed.items).toHaveLength(7);
    expect(embed.items[0]).toMatchObject({
      $type: "app.bsky.embed.gallery#image",
      alt: "a",
      aspectRatio: { width: 10, height: 10 },
    });
  });

  it("continues past 10 images in the thread", async () => {
    const image = { file: new File(["x"], "a.jpg", { type: "image/jpeg" }), width: 10, height: 10, alt: "" };
    await postToBluesky(account, "photos", Array(12).fill(image));
    expect(calls.posts.map((p) => p.text)).toEqual(["photos", ""]);
    expect((calls.posts[0].embed as { items: unknown[] }).items).toHaveLength(10);
    expect((calls.posts[1].embed as { $type: string; images: unknown[] }).images).toHaveLength(2);
    expect(calls.posts[1].reply).toBeDefined();
  });
});
