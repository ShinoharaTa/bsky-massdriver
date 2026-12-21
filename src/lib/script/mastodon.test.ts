import { afterEach, describe, expect, it, vi } from "vitest";
import { DEFAULT_MASTODON_LIMITS, normalizeInstance, parseInstanceLimits, postToMastodon } from "./mastodon";
import type { MastodonStoredAccount } from "./accounts";

describe("normalizeInstance", () => {
  it("accepts a domain, a handle or a URL", () => {
    expect(normalizeInstance("mastodon.social")).toBe("https://mastodon.social");
    expect(normalizeInstance("@me@fedibird.com")).toBe("https://fedibird.com");
    expect(normalizeInstance("https://mstdn.jp/about")).toBe("https://mstdn.jp");
  });
  it("rejects plain http and junk", () => {
    expect(normalizeInstance("http://example.com")).toBeNull();
    expect(normalizeInstance("localhost")).toBeNull();
    expect(normalizeInstance("")).toBeNull();
  });
});

describe("parseInstanceLimits", () => {
  it("reads the instance configuration", () => {
    expect(
      parseInstanceLimits({
        configuration: {
          statuses: { max_characters: 3000, max_media_attachments: 8 },
          media_attachments: { image_size_limit: 10485760, image_matrix_limit: 16777216 },
        },
      })
    ).toEqual({ maxCharacters: 3000, maxMediaAttachments: 8, imageSizeLimit: 10485760, imageMatrixLimit: 16777216 });
  });
  it("falls back to the defaults", () => {
    expect(parseInstanceLimits({})).toEqual(DEFAULT_MASTODON_LIMITS);
    expect(parseInstanceLimits(null)).toEqual(DEFAULT_MASTODON_LIMITS);
  });
});

describe("postToMastodon", () => {
  afterEach(() => vi.unstubAllGlobals());

  const account: MastodonStoredAccount = {
    id: "mastodon:example.social:1",
    handle: "me@example.social",
    platform: "mastodon",
    instance: "https://example.social",
    accessToken: "token",
  };

  function stubServer(maxCharacters: number) {
    const statuses: { status: string; media_ids: string[]; in_reply_to_id?: string }[] = [];
    let media = 0;
    const fetchMock = vi.fn(async (url: string, init?: RequestInit) => {
      if (url.endsWith("/api/v2/instance")) {
        return Response.json({ configuration: { statuses: { max_characters: maxCharacters, max_media_attachments: 4 } } });
      }
      if (url.endsWith("/api/v2/media")) {
        media++;
        return Response.json({ id: `m${media}`, url: `https://files.example/m${media}.jpg` });
      }
      if (url.endsWith("/api/v1/statuses")) {
        const body = JSON.parse(String(init?.body));
        statuses.push(body);
        const n = statuses.length;
        return Response.json({ id: `s${n}`, url: `https://example.social/@me/s${n}` });
      }
      return new Response("not found", { status: 404 });
    });
    vi.stubGlobal("fetch", fetchMock);
    return { statuses };
  }

  it("splits long text by the instance's limit and replies in a chain", async () => {
    const { statuses } = stubServer(1000);
    const text = `${"a".repeat(900)}\n\n${"b".repeat(900)}`;
    const result = await postToMastodon({ ...account, instance: "https://long.example" }, text);
    expect(result.success).toBe(true);
    expect(result.postUrl).toBe("https://example.social/@me/s1");
    expect(statuses.map((s) => s.status.length)).toEqual([900, 900]);
    expect(statuses[1].in_reply_to_id).toBe("s1");
  });

  it("puts 4 images per post and continues in the thread", async () => {
    const { statuses } = stubServer(500);
    const image = { file: new File(["x"], "a.jpg", { type: "image/jpeg" }), width: 1, height: 1 };
    const result = await postToMastodon({ ...account, instance: "https://img.example" }, "photos", Array(6).fill(image));
    expect(result.success).toBe(true);
    expect(statuses.map((s) => s.media_ids.length)).toEqual([4, 2]);
    expect(statuses.map((s) => s.status)).toEqual(["photos", ""]);
  });
});
