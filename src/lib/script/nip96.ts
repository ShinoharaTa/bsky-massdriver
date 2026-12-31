import { finalizeEvent } from "nostr-tools";
import { translate, type MessageKey } from "../i18n";

const NIP98_AUTH_KIND = 27235;
const PROCESSING_TIMEOUT_SECONDS = 60;
const PROCESSING_POLL_MS = 1000;

type Nip96Info = {
  api_url: string;
  download_url?: string;
  delegated_to_url?: string;
  content_types?: string[];
  plans?: Record<string, { max_byte_size?: number } | undefined>;
};

/** What a successful NIP-96 upload gives back: the URL and the server's NIP-94 tags (x, ox, m, dim, blurhash…) */
export type Nip96Upload = {
  url: string;
  tags: string[][];
};

type Nip96Response = {
  status: string;
  message?: string;
  processing_url?: string;
  nip94_event?: {
    tags: string[][];
  };
};

/**
 * URLs from a media server end up in the signed post and in signed auth events, so take only an absolute
 * https URL. White space, line breaks and control characters could smuggle in text the user never wrote.
 */
export function requireHttpsUrl(value: unknown): string {
  if (typeof value === "string" && /^https:\/\//i.test(value) && !/[\s\p{C}]/u.test(value)) {
    try {
      if (new URL(value).protocol === "https:") return value;
    } catch {
      // not a URL
    }
  }
  throw new Error(translate("error.nip96.badUrl"));
}

const infoCache = new Map<string, Promise<Nip96Info>>();

async function loadNip96Info(origin: string, depth = 0): Promise<Nip96Info> {
  const url = new URL(requireHttpsUrl(origin));
  url.pathname = "/.well-known/nostr/nip96.json";
  const response = await fetch(url.toString());
  if (!response.ok) {
    throw new Error(translate("error.nip96.infoFailed", { status: response.status }));
  }
  const info = (await response.json()) as Nip96Info;
  // NIP-96: a server can hand uploads over to another server through delegated_to_url
  if (!info.api_url && info.delegated_to_url && depth < 2) {
    return loadNip96Info(info.delegated_to_url, depth + 1);
  }
  return info;
}

export function fetchNip96Info(origin: string): Promise<Nip96Info> {
  let cached = infoCache.get(origin);
  if (!cached) {
    cached = loadNip96Info(origin);
    cached.catch(() => infoCache.delete(origin));
    infoCache.set(origin, cached);
  }
  return cached;
}

function maxBytesOf(info: Nip96Info): number | null {
  const size = info.plans?.free?.max_byte_size;
  return typeof size === "number" && Number.isSafeInteger(size) && size > 0 ? size : null;
}

/** The largest file the server takes on its free plan, if it says so */
export async function getNip96MaxBytes(origin: string): Promise<number | null> {
  try {
    return maxBytesOf(await fetchNip96Info(origin));
  } catch {
    return null;
  }
}

function createNip98AuthEvent(
  secretKey: Uint8Array,
  apiUrl: string,
  method: string
): string {
  const event = finalizeEvent(
    {
      kind: NIP98_AUTH_KIND,
      content: "",
      tags: [
        ["u", apiUrl],
        ["method", method],
      ],
      created_at: Math.floor(Date.now() / 1000),
    },
    secretKey
  );
  return btoa(JSON.stringify(event));
}

function readUpload(data: Nip96Response, missing: MessageKey): Nip96Upload {
  const raw = data.nip94_event?.tags;
  const tags = Array.isArray(raw) ? raw.filter((tag) => Array.isArray(tag)) : [];
  const url = tags.find((tag) => tag[0] === "url")?.[1];
  if (!url) throw new Error(translate(missing));
  return { url: requireHttpsUrl(url), tags };
}

export async function uploadToNip96(
  file: File,
  secretKey: Uint8Array,
  serverUrl: string,
  options: { alt?: string } = {}
): Promise<Nip96Upload> {
  const nip96Info = await fetchNip96Info(serverUrl);
  if (!nip96Info.api_url) {
    throw new Error(translate("error.nip96.apiUrlMissing"));
  }

  // The limit may not have been known when the image was converted (the server info failed to load then)
  const maxBytes = maxBytesOf(nip96Info);
  if (maxBytes !== null && file.size > maxBytes) {
    throw new Error(
      translate("error.image.tooLargeAfterPreprocess", { name: file.name, size: Math.round(file.size / 1024) })
    );
  }

  const apiUrl = requireHttpsUrl(nip96Info.api_url);
  const method = "POST";
  const authToken = createNip98AuthEvent(secretKey, apiUrl, method);

  // NIP-96 form fields. The image is already resized and compressed on the device,
  // so ask the server to keep it as is (servers may still transform it).
  const form = new FormData();
  form.append("file", file);
  form.append("size", String(file.size));
  if (file.type) form.append("content_type", file.type);
  if (options.alt) form.append("alt", options.alt);
  form.append("no_transform", "true");

  const response = await fetch(apiUrl, {
    method,
    headers: {
      Authorization: `Nostr ${authToken}`,
    },
    body: form,
  });

  if (!response.ok) {
    const errorText = await response.text().catch(() => "");
    throw new Error(
      translate("error.nip96.uploadFailed", {
        status: response.status,
        detail: errorText || response.statusText,
      })
    );
  }

  const data = (await response.json()) as Nip96Response;

  if (data.processing_url) {
    return await waitForProcessing(requireHttpsUrl(data.processing_url), secretKey);
  }

  return readUpload(data, "error.nip96.noUrl");
}

async function waitForProcessing(
  processingUrl: string,
  secretKey: Uint8Array
): Promise<Nip96Upload> {
  const startTime = Math.floor(Date.now() / 1000);

  while (true) {
    const authToken = createNip98AuthEvent(secretKey, processingUrl, "GET");

    const res = await fetch(processingUrl, {
      headers: {
        Authorization: `Nostr ${authToken}`,
      },
    });

    if (!res.ok) {
      throw new Error(
        translate("error.nip96.statusFailed", { status: res.status })
      );
    }

    const data = (await res.json()) as Nip96Response;

    if (data.status === "success") {
      return readUpload(data, "error.nip96.noProcessedUrl");
    }

    if (data.status === "error") {
      throw new Error(
        translate("error.nip96.processingError", {
          reason: data.message ?? translate("common.unknownError"),
        })
      );
    }

    const elapsed = Math.floor(Date.now() / 1000) - startTime;
    if (elapsed > PROCESSING_TIMEOUT_SECONDS) {
      throw new Error(translate("error.nip96.timeout"));
    }

    await new Promise((resolve) => setTimeout(resolve, PROCESSING_POLL_MS));
  }
}

// NIP-92 imeta tag for an uploaded file: the server's NIP-94 fields (hashes, type, size, blurhash)
// come first, and what we know locally fills any gaps.
const IMETA_FIELDS = ["m", "x", "ox", "dim", "blurhash", "thumb", "size"];

function isPlainValue(name: string, value: unknown): value is string {
  if (typeof value !== "string" || !value || /\p{C}/u.test(value)) return false;
  if (name !== "thumb") return true;
  try {
    return requireHttpsUrl(value) === value;
  } catch {
    return false;
  }
}

export function buildImetaTag(
  upload: Nip96Upload,
  local: { type?: string; width?: number; height?: number; alt?: string }
): string[] {
  const parts = [`url ${upload.url}`];
  const seen = new Set<string>();
  for (const [name, value] of upload.tags) {
    if (IMETA_FIELDS.includes(name) && isPlainValue(name, value) && !seen.has(name)) {
      parts.push(`${name} ${value}`);
      seen.add(name);
    }
  }
  if (!seen.has("m") && local.type) parts.push(`m ${local.type}`);
  if (!seen.has("dim") && local.width && local.height) parts.push(`dim ${local.width}x${local.height}`);
  if (local.alt) parts.push(`alt ${local.alt}`);
  return ["imeta", ...parts];
}
