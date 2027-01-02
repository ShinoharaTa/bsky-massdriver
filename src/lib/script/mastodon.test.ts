import { afterEach, describe, expect, it, vi } from "vitest";
import {
  completeMastodonLogin,
  DEFAULT_MASTODON_LIMITS,
  normalizeInstance,
  parseInstanceLimits,
  postToMastodon,
  startMastodonLogin,
} from "./mastodon";
import { translate } from "../i18n";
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
  it.each([0.5, 0, -4, NaN, Infinity, "500"])("does not take %s as a limit", (value) => {
    expect(
      parseInstanceLimits({
        configuration: {
          statuses: { max_characters: value, max_media_attachments: value },
          media_attachments: { image_size_limit: value, image_matrix_limit: value },
        },
      })
    ).toEqual(DEFAULT_MASTODON_LIMITS);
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

  type SentStatus = { status: string; media_ids: string[]; in_reply_to_id?: string; visibility?: string };

  /** `failAt`: the n-th status request (from 1) gets an error instead */
  function stubServer(maxCharacters: number, failAt?: number) {
    const statuses: SentStatus[] = [];
    const keys: string[] = [];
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
        keys.push((init?.headers as Record<string, string>)["Idempotency-Key"]);
        if (keys.length === failAt) return Response.json({ error: "busy" }, { status: 503 });
        statuses.push(JSON.parse(String(init?.body)));
        const n = statuses.length;
        return Response.json({ id: `s${n}`, url: `https://example.social/@me/s${n}` });
      }
      return new Response("not found", { status: 404 });
    });
    vi.stubGlobal("fetch", fetchMock);
    return { statuses, keys };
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

  const image = (id: string) => ({ id, file: new File(["x"], "a.jpg", { type: "image/jpeg" }), width: 1, height: 1 });
  const sixImages = ["1", "2", "3", "4", "5", "6"].map(image);

  it("leaves the visibility to the user's default on the server", async () => {
    const { statuses } = stubServer(500);
    await postToMastodon({ ...account, instance: "https://visibility.example" }, "photos", sixImages);
    expect(statuses).toHaveLength(2);
    for (const status of statuses) expect(status).not.toHaveProperty("visibility");
  });

  it("continues a failed thread after the last posted item", async () => {
    const { statuses, keys } = stubServer(500, 2);
    const target = { ...account, instance: "https://resume.example" };
    const failed = await postToMastodon(target, "photos", sixImages);
    expect(failed.success).toBe(false);
    expect(failed.error).toContain("1/2");
    expect(failed.postUrl).toBe("https://example.social/@me/s1");

    const retried = await postToMastodon(target, "photos", sixImages, failed.resume);
    expect(retried.success).toBe(true);
    expect(retried.postUrl).toBe("https://example.social/@me/s1");
    expect(statuses.map((s) => s.status)).toEqual(["photos", ""]);
    expect(statuses[1].in_reply_to_id).toBe("s1");
    expect(statuses[1].media_ids).toHaveLength(2);
    // Same key as the failed try, so the server drops it if that one did get through
    expect(keys[2]).toBe(keys[1]);
  });

  it("uses a new key when the failed item was edited", async () => {
    const { statuses, keys } = stubServer(500, 1);
    const target = { ...account, instance: "https://edited.example" };
    const failed = await postToMastodon(target, "first try");
    expect((await postToMastodon(target, "second try", [], failed.resume)).success).toBe(true);
    expect(statuses.map((s) => s.status)).toEqual(["second try"]);
    expect(keys[1]).not.toBe(keys[0]);
  });

  it("posts nothing when the posted part was edited before the retry", async () => {
    const { statuses } = stubServer(500, 2);
    const target = { ...account, instance: "https://changed.example" };
    const failed = await postToMastodon(target, "photos", sixImages);
    const retried = await postToMastodon(target, "other text", sixImages, failed.resume);
    expect(retried.success).toBe(false);
    expect(retried.error).toContain(translate("error.thread.changed"));
    expect(retried.resume?.posted).toEqual(failed.resume?.posted);
    expect(statuses).toHaveLength(1);
  });

  it("explains a lost connection in the current language", async () => {
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new TypeError("Failed to fetch")));
    const result = await postToMastodon({ ...account, instance: "https://down.example" }, "hi");
    expect(result.error).toBe(translate("error.network"));
  });

  describe("images the server processes in the background", () => {
    afterEach(() => vi.useRealTimers());

    function stubProcessing(answer: () => Response) {
      const statuses: SentStatus[] = [];
      vi.stubGlobal(
        "fetch",
        vi.fn(async (url: string, init?: RequestInit) => {
          if (url.endsWith("/api/v2/media")) return Response.json({ id: "m1", url: null }, { status: 202 });
          if (url.endsWith("/api/v1/media/m1")) return answer();
          if (url.endsWith("/api/v1/statuses")) {
            statuses.push(JSON.parse(String(init?.body)));
            return Response.json({ id: "s1", url: "https://example.social/@me/s1" });
          }
          return Response.json({});
        })
      );
      return statuses;
    }

    it("waits while the server answers 206", async () => {
      vi.useFakeTimers();
      let polls = 0;
      const statuses = stubProcessing(() =>
        ++polls < 3 ? Response.json({ id: "m1", url: null }, { status: 206 }) : Response.json({ id: "m1", url: "https://f/1" })
      );
      const posting = postToMastodon({ ...account, instance: "https://slow.example" }, "photo", [image("1")]);
      await vi.advanceTimersByTimeAsync(5_000);
      expect((await posting).success).toBe(true);
      expect(polls).toBe(3);
      expect(statuses[0].media_ids).toEqual(["m1"]);
    });

    it("gives up after a minute without posting", async () => {
      vi.useFakeTimers();
      const statuses = stubProcessing(() => Response.json({ id: "m1", url: null }, { status: 206 }));
      const posting = postToMastodon({ ...account, instance: "https://stuck.example" }, "photo", [image("1")]);
      await vi.advanceTimersByTimeAsync(65_000);
      const result = await posting;
      expect(result.success).toBe(false);
      expect(result.error).toBe(translate("error.mastodon.mediaTimeout"));
      expect(statuses).toHaveLength(0);
    });
  });
});

describe("signing in", () => {
  afterEach(() => vi.unstubAllGlobals());

  const pending = {
    instance: "https://example.social",
    state: "expected",
    verifier: "v",
    clientId: "c",
    clientSecret: "s",
    redirectUri: "https://app.example/oauth/mastodon",
  };

  function stubStorage(value: string | null) {
    const store = new Map<string, string>();
    if (value !== null) store.set("mastodonOAuthPending", value);
    const storage = {
      getItem: (key: string) => store.get(key) ?? null,
      setItem: (key: string, v: string) => store.set(key, v),
      removeItem: (key: string) => store.delete(key),
    };
    vi.stubGlobal("sessionStorage", storage);
    vi.stubGlobal("localStorage", storage);
    vi.stubGlobal("location", { origin: "https://app.example", assign: vi.fn() });
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);
    return { store, fetchMock };
  }

  it("refuses a callback whose state doesn't match, without asking for a token", async () => {
    const { store, fetchMock } = stubStorage(JSON.stringify(pending));
    await expect(completeMastodonLogin(new URLSearchParams("code=abc&state=other"))).rejects.toThrow(
      translate("error.mastodon.stateMismatch")
    );
    expect(fetchMock).not.toHaveBeenCalled();
    expect(store.size).toBe(0);
  });

  it("explains a declined permission and a lost sign-in", async () => {
    stubStorage(JSON.stringify(pending));
    await expect(
      completeMastodonLogin(new URLSearchParams("error=access_denied&error_description=The+resource+owner+denied"))
    ).rejects.toThrow(translate("error.mastodon.denied"));
    stubStorage("{broken");
    await expect(completeMastodonLogin(new URLSearchParams("code=abc"))).rejects.toThrow(
      translate("error.mastodon.noPending")
    );
  });

  it("tells an unsupported server from one that can't be reached", async () => {
    const { fetchMock } = stubStorage(null);
    fetchMock.mockResolvedValueOnce(new Response("not found", { status: 404 }));
    await expect(startMastodonLogin("misskey.example")).rejects.toThrow(translate("error.mastodon.unsupported"));
    fetchMock.mockResolvedValueOnce(new Response("<html></html>"));
    await expect(startMastodonLogin("web.example")).rejects.toThrow(translate("error.mastodon.unsupported"));
    fetchMock.mockRejectedValueOnce(new TypeError("Failed to fetch"));
    await expect(startMastodonLogin("typo.example")).rejects.toThrow(translate("error.mastodon.unreachable"));
  });
});
