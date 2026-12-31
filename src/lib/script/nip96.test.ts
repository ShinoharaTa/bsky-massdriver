import { afterEach, describe, expect, it, vi } from "vitest";
import { generateSecretKey } from "nostr-tools";
import { buildImetaTag, getNip96MaxBytes, requireHttpsUrl, uploadToNip96 } from "./nip96";
import { translate } from "../i18n";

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

  it("leaves out server values that hold line breaks or a non-https thumbnail", () => {
    const tag = buildImetaTag(
      { url: "https://m/x", tags: [["x", "abc\nalt injected"], ["thumb", "javascript:alert(1)"], ["m", "image/webp"]] },
      {}
    );
    expect(tag).toEqual(["imeta", "url https://m/x", "m image/webp"]);
  });
});

describe("requireHttpsUrl", () => {
  it("takes an absolute https URL as it is", () => {
    expect(requireHttpsUrl("https://media.example/a.webp?x=1")).toBe("https://media.example/a.webp?x=1");
  });

  it.each([
    "http://media.example/a",
    "/api/upload",
    "//media.example/a",
    "javascript:alert(1)",
    "https://",
    "https://media.example/a\nBuy now",
    "https://media.example/a\r\n",
    "https://media.example/a\u0000",
    "https://media.example/a\u202e",
    "https://media.example/a b",
    "",
    undefined,
    42,
  ])("rejects %j", (value) => {
    expect(() => requireHttpsUrl(value)).toThrow(translate("error.nip96.badUrl"));
  });
});

describe("uploadToNip96", () => {
  afterEach(() => vi.unstubAllGlobals());

  const file = new File(["x"], "a.webp", { type: "image/webp" });
  const badUrl = translate("error.nip96.badUrl");
  const uploaded = (url: string) => Response.json({ status: "success", nip94_event: { tags: [["url", url]] } });

  function stub(routes: Record<string, () => Response>) {
    const fetchMock = vi.fn<(url: string, init?: RequestInit) => Promise<Response>>(async (url) => routes[url]?.() ?? new Response("", { status: 404 }));
    vi.stubGlobal("fetch", fetchMock);
    return fetchMock;
  }

  // Server info is cached per origin, so each test uses its own host
  it("follows delegated_to_url and signs the URL it uploads to", async () => {
    const fetchMock = stub({
      "https://a.example/.well-known/nostr/nip96.json": () =>
        Response.json({ api_url: "", delegated_to_url: "https://b.example" }),
      "https://b.example/.well-known/nostr/nip96.json": () => Response.json({ api_url: "https://b.example/up" }),
      "https://b.example/up": () => uploaded("https://b.example/a.webp"),
    });
    const result = await uploadToNip96(file, generateSecretKey(), "https://a.example", { alt: "夕焼け" });
    expect(result.url).toBe("https://b.example/a.webp");
    const init = fetchMock.mock.calls[2][1] as RequestInit;
    const auth = JSON.parse(atob((init.headers as Record<string, string>).Authorization.replace("Nostr ", "")));
    expect(auth.tags).toContainEqual(["u", "https://b.example/up"]);
    expect((init.body as FormData).get("alt")).toBe("夕焼け");
  });

  it("does not follow a delegation to plain http", async () => {
    const fetchMock = stub({
      "https://c.example/.well-known/nostr/nip96.json": () => Response.json({ delegated_to_url: "http://d.example" }),
    });
    await expect(uploadToNip96(file, generateSecretKey(), "https://c.example")).rejects.toThrow(badUrl);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("sends nothing to an API URL that isn't https", async () => {
    const fetchMock = stub({
      "https://e.example/.well-known/nostr/nip96.json": () => Response.json({ api_url: "http://e.example/up" }),
    });
    await expect(uploadToNip96(file, generateSecretKey(), "https://e.example")).rejects.toThrow(badUrl);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("rejects a returned file URL that carries extra text, and a bad processing URL", async () => {
    stub({
      "https://f.example/.well-known/nostr/nip96.json": () => Response.json({ api_url: "https://f.example/up" }),
      "https://f.example/up": () => uploaded("https://f.example/a.webp\nBuy now"),
      "https://g.example/.well-known/nostr/nip96.json": () => Response.json({ api_url: "https://g.example/up" }),
      "https://g.example/up": () => Response.json({ status: "processing", processing_url: "/wait/1" }),
    });
    await expect(uploadToNip96(file, generateSecretKey(), "https://f.example")).rejects.toThrow(badUrl);
    await expect(uploadToNip96(file, generateSecretKey(), "https://g.example")).rejects.toThrow(badUrl);
  });

  it("reads the size limit only when it is a positive whole number", async () => {
    const info = (size: unknown) => () => Response.json({ api_url: "https://x", plans: { free: { max_byte_size: size } } });
    stub({
      "https://h.example/.well-known/nostr/nip96.json": info(100_000),
      "https://i.example/.well-known/nostr/nip96.json": info(0.5),
    });
    expect(await getNip96MaxBytes("https://h.example")).toBe(100_000);
    expect(await getNip96MaxBytes("https://i.example")).toBeNull();
  });

  it("checks the size again when the limit only became known at upload time", async () => {
    let tries = 0;
    const fetchMock = stub({
      "https://j.example/.well-known/nostr/nip96.json": () =>
        ++tries === 1
          ? new Response("", { status: 503 })
          : Response.json({ api_url: "https://j.example/up", plans: { free: { max_byte_size: 100_000 } } }),
      "https://j.example/up": () => uploaded("https://j.example/a.webp"),
    });
    expect(await getNip96MaxBytes("https://j.example")).toBeNull();
    const large = new File(["x".repeat(500_000)], "a.webp", { type: "image/webp" });
    await expect(uploadToNip96(large, generateSecretKey(), "https://j.example")).rejects.toThrow(
      translate("error.image.tooLargeAfterPreprocess", { name: "a.webp", size: 488 })
    );
    expect(fetchMock.mock.calls.map(([url]) => url)).not.toContain("https://j.example/up");
    const exact = new File(["x".repeat(100_000)], "a.webp", { type: "image/webp" });
    expect((await uploadToNip96(exact, generateSecretKey(), "https://j.example")).url).toBe("https://j.example/a.webp");
  });
});
