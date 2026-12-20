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

  it("posts 4 images per post and continues the rest in the thread", async () => {
    const image = { file: new File(["x"], "a.jpg", { type: "image/jpeg" }), width: 10, height: 10, alt: "" };
    const result = await postToBluesky(account, "photos", Array(6).fill(image));
    expect(result.success).toBe(true);
    expect(calls.posts.map((p) => p.text)).toEqual(["photos", ""]);
    const counts = calls.posts.map((p) => (p.embed as { images: unknown[] }).images.length);
    expect(counts).toEqual([4, 2]);
    expect(calls.posts[1].reply).toBeDefined();
  });
});
