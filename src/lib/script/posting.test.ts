import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { StoredAccount } from "./accounts";
import type { ImagePreprocessConfig } from "./image";

const sent = vi.hoisted(() => ({
  accounts: [] as unknown[],
  bluesky: vi.fn(),
  nostr: vi.fn(),
  mastodon: vi.fn(),
}));
vi.mock("./accounts", async (original) => ({
  ...(await original<typeof import("./accounts")>()),
  readAccounts: () => sent.accounts,
}));
vi.mock("./bsky", async (original) => ({ ...(await original<typeof import("./bsky")>()), postToBluesky: sent.bluesky }));
vi.mock("./nostr", async (original) => ({ ...(await original<typeof import("./nostr")>()), postToNostr: sent.nostr }));
vi.mock("./mastodon", async (original) => ({
  ...(await original<typeof import("./mastodon")>()),
  postToMastodon: sent.mastodon,
}));
vi.mock("./nip96", async (original) => ({
  ...(await original<typeof import("./nip96")>()),
  getNip96MaxBytes: async () => 100_000,
}));

import { extractHashtags, publishToAccounts } from "./posting";

describe("extractHashtags", () => {
  it("extracts simple hashtags", () => {
    expect(extractHashtags("Hello #world")).toEqual(["world"]);
  });

  it("extracts multiple hashtags", () => {
    expect(extractHashtags("#hello #world")).toEqual(["hello", "world"]);
  });

  it("normalizes to lowercase", () => {
    expect(extractHashtags("#Hello #WORLD")).toEqual(["hello", "world"]);
  });

  it("deduplicates hashtags", () => {
    expect(extractHashtags("#hello #Hello")).toEqual(["hello"]);
  });

  it("strips trailing punctuation", () => {
    expect(extractHashtags("#hello. #world!")).toEqual(["hello", "world"]);
  });

  it("strips trailing Japanese punctuation", () => {
    expect(extractHashtags("#テスト」 #挨拶）")).toEqual(["テスト", "挨拶"]);
  });

  it("handles hashtags with Japanese characters", () => {
    expect(extractHashtags("#日本語 #テスト")).toEqual(["日本語", "テスト"]);
  });

  it("returns empty for no hashtags", () => {
    expect(extractHashtags("Hello world")).toEqual([]);
  });

  it("returns empty for empty string", () => {
    expect(extractHashtags("")).toEqual([]);
  });

  it("ignores # followed by space", () => {
    expect(extractHashtags("# ")).toEqual([]);
  });

  it("handles hashtags at end of text", () => {
    expect(extractHashtags("post text #tag")).toEqual(["tag"]);
  });
});

describe("publishToAccounts", () => {
  const ok = async (account: StoredAccount) => ({
    accountId: account.id,
    handle: account.handle,
    platform: account.platform,
    success: true,
  });

  beforeEach(() => {
    sent.accounts = [
      { id: "b", handle: "b.test", platform: "bluesky", session: {} },
      { id: "n", handle: "n", platform: "nostr", nsec: "", pubkey: "" },
      { id: "m", handle: "m@ex.test", platform: "mastodon", instance: "https://ex.test", accessToken: "t" },
    ];
    for (const mock of [sent.bluesky, sent.nostr, sent.mastodon]) mock.mockReset().mockImplementation(ok);
    vi.stubGlobal("fetch", vi.fn(async () => Response.json({})));
  });
  afterEach(() => vi.unstubAllGlobals());

  const image = (bytes: number) => ({ file: new File(["x".repeat(bytes)], "a.jpg"), width: 1, height: 1 });
  const content = (imagesFor: (config: ImagePreprocessConfig) => Promise<ReturnType<typeof image>[]>) => ({
    items: ["hi"],
    fullText: "hi",
    imagesFor,
  });
  const outcome = (results: { accountId: string; success: boolean }[]) =>
    Object.fromEntries(results.map((r) => [r.accountId, r.success]));

  it("keeps a failed image conversion to the target it was for", async () => {
    const results = await publishToAccounts(
      content(async (config) => {
        if (config.maxDimension === 2000) throw new Error("too big for Bluesky");
        return [image(10)];
      }),
      ["b", "n", "m"]
    );
    expect(outcome(results)).toEqual({ b: false, n: true, m: true });
    expect(results[0].error).toBe("too big for Bluesky");
    expect(sent.bluesky).not.toHaveBeenCalled();
  });

  it("never sends an image over the media server's limit", async () => {
    const results = await publishToAccounts(content(async () => [image(500_000)]), ["b", "n"]);
    expect(outcome(results)).toEqual({ b: true, n: false });
    expect(sent.nostr).not.toHaveBeenCalled();
  });

  it("hands the earlier progress on, and keeps it when the retry fails before sending", async () => {
    const resume = { m: { posted: ["one"], url: "https://ex.test/1" } };
    await publishToAccounts({ items: ["hi"], fullText: "hi" }, ["m"], resume);
    expect(sent.mastodon.mock.calls[0][3]).toBe(resume.m);
    const [failed] = await publishToAccounts(content(async () => Promise.reject(new Error("no"))), ["m"], resume);
    expect(failed).toMatchObject({ success: false, resume: resume.m, postUrl: "https://ex.test/1" });
  });
});
