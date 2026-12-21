// Link card (app.bsky.embed.external) support.
// Metadata comes from Bluesky's own card service, the same one the official web app uses,
// so this works from the browser without a server of our own.

export const CARD_SERVICE = "https://cardyb.bsky.app/v1/extract";

export type LinkCard = {
  uri: string;
  title: string;
  description: string;
  image: string | null;
};

type CardServiceResponse = {
  error?: string;
  url?: string;
  title?: string;
  description?: string;
  image?: string;
};

export function parseCardResponse(requestedUrl: string, data: CardServiceResponse): LinkCard | null {
  if (!data || data.error) return null;
  const title = (data.title ?? "").trim();
  const description = (data.description ?? "").trim();
  if (!title && !description) return null;
  const image = typeof data.image === "string" && /^https:\/\//.test(data.image) ? data.image : null;
  return { uri: requestedUrl, title, description, image };
}

export async function fetchLinkCard(
  url: string,
  options: { signal?: AbortSignal; fetchImpl?: typeof fetch } = {}
): Promise<LinkCard | null> {
  const fetchImpl = options.fetchImpl ?? fetch;
  const response = await fetchImpl(`${CARD_SERVICE}?url=${encodeURIComponent(url)}`, {
    signal: options.signal,
  });
  if (!response.ok) return null;
  const data = (await response.json()) as CardServiceResponse;
  return parseCardResponse(url, data);
}

// Downloads the card image so it can be uploaded as the card's thumbnail. Returns null on failure:
// a card without a thumbnail is still useful, so this never blocks posting.
export async function fetchCardImage(
  imageUrl: string,
  fetchImpl: typeof fetch = fetch
): Promise<File | null> {
  try {
    const response = await fetchImpl(imageUrl);
    if (!response.ok) return null;
    const blob = await response.blob();
    if (!blob.type.startsWith("image/")) return null;
    return new File([blob], "thumb", { type: blob.type });
  } catch {
    return null;
  }
}
