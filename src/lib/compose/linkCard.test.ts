import { describe, expect, it, vi } from "vitest";
import { CARD_SERVICE, fetchLinkCard, parseCardResponse } from "./linkCard";

describe("parseCardResponse", () => {
  it("keeps title, description and an https image", () => {
    expect(
      parseCardResponse("https://example.com", {
        title: " Title ",
        description: "Desc",
        image: "https://cardyb.bsky.app/v1/image?url=x",
      })
    ).toEqual({
      uri: "https://example.com",
      title: "Title",
      description: "Desc",
      image: "https://cardyb.bsky.app/v1/image?url=x",
    });
  });
  it("drops non-https images", () => {
    expect(parseCardResponse("https://e.com", { title: "T", image: "http://x" })?.image).toBeNull();
  });
  it("returns null on error or empty metadata", () => {
    expect(parseCardResponse("https://e.com", { error: "boom" })).toBeNull();
    expect(parseCardResponse("https://e.com", {})).toBeNull();
  });
});

describe("fetchLinkCard", () => {
  it("asks the card service with the encoded URL", async () => {
    const fetchImpl = vi.fn(async () => new Response(JSON.stringify({ title: "Hi" }), { status: 200 }));
    const card = await fetchLinkCard("https://example.com/a?b=1", { fetchImpl });
    expect(fetchImpl).toHaveBeenCalledWith(
      `${CARD_SERVICE}?url=${encodeURIComponent("https://example.com/a?b=1")}`,
      expect.anything()
    );
    expect(card?.title).toBe("Hi");
  });
  it("returns null when the service fails", async () => {
    const fetchImpl = vi.fn(async () => new Response("", { status: 500 }));
    expect(await fetchLinkCard("https://example.com", { fetchImpl })).toBeNull();
  });
});
