// Cross-posting to the fediverse (ActivityPub) through the Mastodon client API.
// Works with Mastodon and servers that implement the same API (e.g. Pleroma / Akkoma, GoToSocial).
// Everything runs in the browser: these servers allow cross-origin requests to their API and OAuth
// token endpoint, so no server of our own is needed. The app registers itself on each instance
// the first time someone signs in there.

import { addAccount, type MastodonStoredAccount } from "./accounts";
import type { MultiPostResult, PostImageInput } from "./bsky";
import { itemPrint, resumeIndex, type ThreadProgress } from "../compose/progress";
import { padForImages, splitIntoThread } from "../compose/thread";
import { translate } from "../i18n";
import { describeError, isNetworkError } from "./errors";

const SCOPES = "read:accounts write:statuses write:media";
const PENDING_KEY = "mastodonOAuthPending";
const APPS_KEY = "mastodonApps";
const CALLBACK_PATH = "/oauth/mastodon";
const MEDIA_POLL_MS = 1000;
const MEDIA_TIMEOUT_MS = 60_000;

export const DEFAULT_MASTODON_LIMITS = {
  maxCharacters: 500,
  maxMediaAttachments: 4,
  imageSizeLimit: 16 * 1024 * 1024,
  imageMatrixLimit: 3840 * 2160,
};

export type MastodonLimits = typeof DEFAULT_MASTODON_LIMITS;

type RegisteredApp = { clientId: string; clientSecret: string; redirectUri: string };

type PendingLogin = {
  instance: string;
  state: string;
  verifier: string;
  clientId: string;
  clientSecret: string;
  redirectUri: string;
};

// "mastodon.social", "@me@mastodon.social" or "https://mastodon.social/" -> "https://mastodon.social"
export function normalizeInstance(input: string): string | null {
  let value = input.trim();
  if (!value) return null;
  const at = value.lastIndexOf("@");
  if (at > 0 && !value.includes("://")) value = value.slice(at + 1);
  if (!/^https?:\/\//i.test(value)) value = `https://${value}`;
  try {
    const url = new URL(value);
    if (url.protocol !== "https:") return null;
    if (!url.hostname.includes(".")) return null;
    return url.origin;
  } catch {
    return null;
  }
}

function randomString(bytes = 32): string {
  const data = crypto.getRandomValues(new Uint8Array(bytes));
  return base64Url(data);
}

function base64Url(data: Uint8Array): string {
  let binary = "";
  for (const byte of data) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

async function pkceChallenge(verifier: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(verifier));
  return base64Url(new Uint8Array(digest));
}

function readApps(): Record<string, RegisteredApp> {
  try {
    return JSON.parse(localStorage.getItem(APPS_KEY) ?? "{}");
  } catch {
    return {};
  }
}

/** fetch for the sign-in steps, where "no answer" most often means a mistyped address */
async function reachInstance(url: string, init: RequestInit): Promise<Response> {
  try {
    return await fetch(url, init);
  } catch (error) {
    throw isNetworkError(error) ? new Error(translate("error.mastodon.unreachable")) : error;
  }
}

async function registerApp(instance: string, redirectUri: string): Promise<RegisteredApp> {
  const apps = readApps();
  const known = apps[instance];
  if (known && known.redirectUri === redirectUri) return known;

  const response = await reachInstance(`${instance}/api/v1/apps`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      client_name: "Mass Driver",
      redirect_uris: redirectUri,
      scopes: SCOPES,
      website: location.origin,
    }),
  });
  // Servers without this API answer "not found" or with a web page
  if (response.status === 404 || response.status === 405) {
    throw new Error(translate("error.mastodon.unsupported"));
  }
  if (!response.ok) {
    throw new Error(translate("error.mastodon.registerFailed", { status: response.status }));
  }
  const data = (await response.json().catch(() => null)) as { client_id?: string; client_secret?: string } | null;
  if (!data?.client_id || !data.client_secret) throw new Error(translate("error.mastodon.unsupported"));
  const app = { clientId: data.client_id, clientSecret: data.client_secret, redirectUri };
  localStorage.setItem(APPS_KEY, JSON.stringify({ ...apps, [instance]: app }));
  return app;
}

/** Step 1: sends the browser to the instance's sign-in page. */
export async function startMastodonLogin(instanceInput: string): Promise<void> {
  const instance = normalizeInstance(instanceInput);
  if (!instance) throw new Error(translate("error.mastodon.badInstance"));
  const redirectUri = `${location.origin}${CALLBACK_PATH}`;
  const app = await registerApp(instance, redirectUri);
  const verifier = randomString(48);
  const state = randomString(16);
  const pending: PendingLogin = { instance, state, verifier, ...app };
  sessionStorage.setItem(PENDING_KEY, JSON.stringify(pending));

  const url = new URL(`${instance}/oauth/authorize`);
  url.searchParams.set("client_id", app.clientId);
  url.searchParams.set("redirect_uri", redirectUri);
  url.searchParams.set("response_type", "code");
  url.searchParams.set("scope", SCOPES);
  url.searchParams.set("state", state);
  url.searchParams.set("code_challenge", await pkceChallenge(verifier));
  url.searchParams.set("code_challenge_method", "S256");
  location.assign(url.toString());
}

function readPending(): PendingLogin | null {
  try {
    return JSON.parse(sessionStorage.getItem(PENDING_KEY) ?? "null") as PendingLogin | null;
  } catch {
    return null;
  }
}

/** Step 2: on the callback page, trades the code for a token and saves the account. */
export async function completeMastodonLogin(params: URLSearchParams): Promise<MastodonStoredAccount> {
  const pending = readPending();
  sessionStorage.removeItem(PENDING_KEY);
  if (!pending) throw new Error(translate("error.mastodon.noPending"));

  const error = params.get("error");
  if (error === "access_denied") throw new Error(translate("error.mastodon.denied"));
  if (error) throw new Error(translate("error.mastodon.tokenFailed", { status: error }));
  const code = params.get("code");
  if (!code || params.get("state") !== pending.state) {
    throw new Error(translate("error.mastodon.stateMismatch"));
  }

  const tokenResponse = await reachInstance(`${pending.instance}/oauth/token`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      grant_type: "authorization_code",
      code,
      client_id: pending.clientId,
      client_secret: pending.clientSecret,
      redirect_uri: pending.redirectUri,
      code_verifier: pending.verifier,
      scope: SCOPES,
    }),
  });
  if (!tokenResponse.ok) {
    throw new Error(translate("error.mastodon.tokenFailed", { status: tokenResponse.status }));
  }
  const token = (await tokenResponse.json()) as { access_token: string };

  const me = await apiFetch<{ id: string; acct: string; avatar?: string }>(
    pending.instance,
    token.access_token,
    "/api/v1/accounts/verify_credentials"
  );
  const host = new URL(pending.instance).host;
  const account: MastodonStoredAccount = {
    id: `mastodon:${host}:${me.id}`,
    handle: me.acct.includes("@") ? me.acct : `${me.acct}@${host}`,
    platform: "mastodon",
    instance: pending.instance,
    accessToken: token.access_token,
    avatar: me.avatar ?? null,
  };
  addAccount(account);
  return account;
}

async function apiFetch<T>(instance: string, accessToken: string, path: string, init: RequestInit = {}): Promise<T> {
  const response = await fetch(`${instance}${path}`, {
    ...init,
    headers: { Authorization: `Bearer ${accessToken}`, ...(init.headers ?? {}) },
  });
  if (!response.ok) {
    const detail = await response.text().catch(() => "");
    let message = detail;
    try {
      message = (JSON.parse(detail) as { error?: string }).error ?? detail;
    } catch {
      // keep the raw text
    }
    if (response.status === 401) throw new Error(translate("error.mastodon.unauthorized"));
    throw new Error(
      translate("error.mastodon.requestFailed", { status: response.status, detail: message || response.statusText })
    );
  }
  return (await response.json()) as T;
}

const limitsCache = new Map<string, Promise<MastodonLimits>>();

/** The instance's own limits (post length, images per post, image size), falling back to Mastodon's defaults. */
export function getMastodonLimits(instance: string): Promise<MastodonLimits> {
  let cached = limitsCache.get(instance);
  if (!cached) {
    cached = fetch(`${instance}/api/v2/instance`)
      .then(async (res) => (res.ok ? parseInstanceLimits(await res.json()) : DEFAULT_MASTODON_LIMITS))
      .catch(() => DEFAULT_MASTODON_LIMITS);
    limitsCache.set(instance, cached);
  }
  return cached;
}

export function parseInstanceLimits(data: unknown): MastodonLimits {
  const config = (data as { configuration?: Record<string, Record<string, unknown>> })?.configuration ?? {};
  const statuses = config.statuses ?? {};
  const media = config.media_attachments ?? {};
  // Only positive whole numbers: a limit such as 0.5 or 0 would keep the splitting from ever finishing
  const num = (value: unknown, fallback: number) =>
    typeof value === "number" && Number.isSafeInteger(value) && value > 0 ? value : fallback;
  return {
    maxCharacters: num(statuses.max_characters, DEFAULT_MASTODON_LIMITS.maxCharacters),
    maxMediaAttachments: num(statuses.max_media_attachments, DEFAULT_MASTODON_LIMITS.maxMediaAttachments),
    imageSizeLimit: num(media.image_size_limit, DEFAULT_MASTODON_LIMITS.imageSizeLimit),
    imageMatrixLimit: num(media.image_matrix_limit, DEFAULT_MASTODON_LIMITS.imageMatrixLimit),
  };
}

async function uploadMedia(account: MastodonStoredAccount, image: PostImageInput): Promise<string> {
  const form = new FormData();
  form.append("file", image.file);
  if (image.alt) form.append("description", image.alt);
  const media = await apiFetch<{ id: string; url: string | null }>(
    account.instance,
    account.accessToken,
    "/api/v2/media",
    { method: "POST", body: form }
  );
  // Large files are processed asynchronously: wait until the server has a URL for them
  const started = Date.now();
  let current = media;
  while (!current.url) {
    if (Date.now() - started > MEDIA_TIMEOUT_MS) throw new Error(translate("error.mastodon.mediaTimeout"));
    await new Promise((resolve) => setTimeout(resolve, MEDIA_POLL_MS));
    const res = await fetch(`${account.instance}/api/v1/media/${media.id}`, {
      headers: { Authorization: `Bearer ${account.accessToken}` },
    });
    if (res.status === 206) continue;
    if (!res.ok) throw new Error(translate("error.mastodon.mediaFailed", { status: res.status }));
    current = (await res.json()) as { id: string; url: string | null };
  }
  return media.id;
}

/** The posts a text becomes on a server with these limits; images past the per-post limit get posts of their own */
export function planMastodonThread(text: string, imageCount: number, limits: MastodonLimits): string[] {
  return padForImages(text ? splitIntoThread(text, limits.maxCharacters) : [], imageCount, limits.maxMediaAttachments);
}

/**
 * Posts to a Mastodon-API account. Text longer than the instance allows becomes a thread,
 * and images beyond the per-post limit continue in the following thread items.
 *
 * `visibility` is left out on purpose: the server then applies the default the user chose in their own
 * account settings (e.g. followers only), instead of this app making the post public.
 *
 * With `resume` (from an earlier failed result), only the items after the last posted one are sent.
 */
export async function postToMastodon(
  account: MastodonStoredAccount,
  text: string,
  images: PostImageInput[] = [],
  resume?: ThreadProgress
): Promise<MultiPostResult> {
  const progress: ThreadProgress = { ...resume, posted: [...(resume?.posted ?? [])] };
  let total = 1;
  try {
    const limits = await getMastodonLimits(account.instance);
    const items = planMastodonThread(text, images.length, limits);
    const imagesOf = (index: number) =>
      images.slice(index * limits.maxMediaAttachments, (index + 1) * limits.maxMediaAttachments);
    const prints = items.map((item, index) => itemPrint(item, imagesOf(index)));
    total = items.length;

    for (let index = resumeIndex(resume, prints); index < items.length; index++) {
      const print = prints[index];
      const key = progress.pending?.print === print ? progress.pending.key : crypto.randomUUID();
      progress.pending = { print, key };
      const mediaIds = await Promise.all(imagesOf(index).map((image) => uploadMedia(account, image)));
      const status = await apiFetch<{ id: string; url: string }>(account.instance, account.accessToken, "/api/v1/statuses", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          // The server ignores a repeat of the same request, so a flaky connection can't post an item twice
          "Idempotency-Key": key,
        },
        body: JSON.stringify({
          status: items[index],
          media_ids: mediaIds,
          in_reply_to_id: progress.last?.id,
        }),
      });
      progress.root ??= { id: status.id };
      progress.url ??= status.url;
      progress.last = { id: status.id };
      progress.posted.push(print);
      progress.pending = undefined;
    }
    return { accountId: account.id, handle: account.handle, platform: "mastodon", success: true, postUrl: progress.url };
  } catch (error) {
    const message = describeError(error);
    const posted = progress.posted.length;
    return {
      accountId: account.id,
      handle: account.handle,
      platform: "mastodon",
      success: false,
      error:
        posted > 0 && posted < total
          ? translate("error.thread.partial", { posted, total, reason: message })
          : message,
      postUrl: progress.url,
      resume: progress,
    };
  }
}
