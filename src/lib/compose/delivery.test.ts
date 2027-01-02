import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { StoredAccount } from "../script/accounts";

const state = vi.hoisted(() => ({ accounts: [] as unknown[], bluesky: [] as string[], blueskyFailAt: 0 }));
vi.mock("../script/accounts", async (original) => ({
  ...(await original<typeof import("../script/accounts")>()),
  readAccounts: () => state.accounts,
}));
vi.mock("@atproto/api", async (original) => {
  let calls = 0;
  class FakeAgent {
    resumeSession = async () => undefined;
    post = async (record: { text: string }) => {
      calls++;
      if (state.blueskyFailAt && record.text.startsWith("c")) {
        state.blueskyFailAt = 0;
        throw new Error("boom");
      }
      state.bluesky.push(record.text);
      return { uri: `at://did:plc:me/app.bsky.feed.post/r${calls}`, cid: `c${calls}` };
    };
  }
  return { ...(await original<typeof import("@atproto/api")>()), AtpAgent: FakeAgent };
});

import { isPostedPartUnchanged, publishToAccounts } from "../script/posting";
import { planSend, recordResults, type DeliverySession } from "./delivery";
import { splitIntoThread } from "./thread";

const mastodon = (id: string, host: string): StoredAccount => ({
  id,
  handle: `me@${host}`,
  platform: "mastodon",
  instance: `https://${host}`,
  accessToken: "t",
});

// Sends the way the compose screen does. The session is all it carries from one send to the next:
// nothing here knows about the result panel.
let session: DeliverySession | null;
async function send(text: string, accountIds: string[], { retry = false, blueskyMax = 300 } = {}) {
  const content = { items: splitIntoThread(text, blueskyMax), fullText: text };
  const plan = await planSend(
    session,
    accountIds,
    text,
    (id, progress) => isPostedPartUnchanged(id, { ...content, imageIds: [] }, progress),
    retry
  );
  if (plan.kind !== "send") return plan.kind;
  const results = await publishToAccounts(content, plan.accountIds, plan.resume);
  session = recordResults(session, text, results, plan.continues);
  return results.every((r) => r.success) ? "ok" : "failed";
}

describe("sending again after a thread stopped halfway", () => {
  let posted: string[];
  let failNext: (host: string, status: string) => boolean;

  beforeEach(() => {
    session = null;
    posted = [];
    state.bluesky = [];
    state.accounts = [mastodon("m", "five.example"), mastodon("n", "other.example")];
    failNext = () => false;
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: string, init?: RequestInit) => {
        const { host, pathname } = new URL(url);
        if (pathname === "/api/v2/instance") {
          return Response.json({ configuration: { statuses: { max_characters: host === "five.example" ? 5 : 500 } } });
        }
        const { status } = JSON.parse(String(init?.body));
        if (failNext(host, status)) {
          failNext = () => false;
          return Response.json({ error: "busy" }, { status: 503 });
        }
        posted.push(`${host[0]}:${status}`);
        return Response.json({ id: `s${posted.length}`, url: `https://${host}/${posted.length}` });
      })
    );
  });
  afterEach(() => vi.unstubAllGlobals());

  it("continues from the normal post button when only the unsent end was edited", async () => {
    failNext = (_, status) => status === "fghij";
    expect(await send("abcdefghij", ["m"])).toBe("failed");
    expect(await send("abcdefghix", ["m"])).toBe("ok");
    expect(posted).toEqual(["f:abcde", "f:fghix"]);
    expect(session).toBeNull();
  });

  it("does the same for Bluesky", async () => {
    state.accounts = [{ id: "b", handle: "me.test", platform: "bluesky", session: {} }];
    state.blueskyFailAt = 1;
    expect(await send("aaaaa\n---\nccccc", ["b"])).toBe("failed");
    expect(await send("aaaaa\n---\nccccx", ["b"])).toBe("ok");
    expect(state.bluesky).toEqual(["aaaaa", "ccccx"]);
  });

  it("sends nothing to anyone when the posted part was edited, until the user starts over", async () => {
    failNext = (_, status) => status === "fghij";
    await send("abcdefghij", ["m"]);
    expect(await send("Xbcdefghij", ["m", "n"])).toBe("changed");
    expect(await send("Xbcdefghij", ["m"], { retry: true })).toBe("changed");
    expect(posted).toEqual(["f:abcde"]);
    // Undoing the edit makes it possible to go on
    expect(await send("abcdefghij", ["m"])).toBe("ok");
    expect(posted).toEqual(["f:abcde", "f:fghij"]);
  });

  it("skips accounts that already have the whole post", async () => {
    failNext = (_, status) => status === "fghij";
    await send("abcdefghij", ["m", "n"]);
    expect(await send("abcdefghij", ["n"])).toBe("delivered");
    expect(await send("abcdefghix", ["m", "n"])).toBe("ok");
    expect(posted.filter((p) => p.startsWith("o:"))).toEqual(["o:abcdefghij"]);
    expect(posted.filter((p) => p.startsWith("f:"))).toEqual(["f:abcde", "f:fghix"]);
  });

  it("treats other text as a new post when nothing was left halfway", async () => {
    failNext = (host) => host === "five.example";
    await send("one", ["m", "n"]);
    expect(await send("two", ["m", "n"])).toBe("ok");
    expect(posted.sort()).toEqual(["f:two", "o:one", "o:two"]);
  });

  it("remembers a halfway thread while a new post to another account fails", async () => {
    failNext = (_, status) => status === "fghij";
    await send("abcdefghij", ["m"]);
    failNext = (host) => host === "other.example";
    expect(await send("abcdefghix", ["n"])).toBe("failed");
    expect(await send("abcdefghix", ["m", "n"])).toBe("ok");
    expect(posted.sort()).toEqual(["f:abcde", "f:fghix", "o:abcdefghix"]);
  });

  it("stays open while another account still waits for its retry", async () => {
    failNext = (_, status) => status === "fghij";
    await send("abcdefghij", ["m"]);
    expect(await send("abcdefghij", ["n"])).toBe("ok");
    expect(Object.keys(session?.failed ?? {})).toEqual(["m"]);
  });
});
