// Helpers for the compose screen: counting like Bluesky does, finding links, building post URLs.

export const BSKY_MAX_GRAPHEMES = 300;

let segmenter: Intl.Segmenter | null = null;

// Bluesky limits posts by grapheme clusters, not UTF-16 code units,
// so "👨‍👩‍👧" counts as 1 and "が" (with a combining mark) also counts as 1.
export function countGraphemes(text: string): number {
  if (!text) return 0;
  if (typeof Intl !== "undefined" && "Segmenter" in Intl) {
    segmenter ??= new Intl.Segmenter(undefined, { granularity: "grapheme" });
    let count = 0;
    for (const _ of segmenter.segment(text)) count++;
    return count;
  }
  return Array.from(text).length;
}

export function trimPostContent(postContent: string): string {
  return postContent.replace(/^[ \t\n\r\u3000]+|[ \t\n\r\u3000]+$/g, "");
}

const URL_PATTERN = /https?:\/\/[^\s<>"'「」『』（）()]+/giu;

// The first http(s) URL in the text, without trailing punctuation. Used for the link card.
export function findFirstUrl(text: string): string | null {
  URL_PATTERN.lastIndex = 0;
  const match = URL_PATTERN.exec(text);
  if (!match) return null;
  const cleaned = match[0].replace(/[.,!?;:。、！？]+$/u, "");
  try {
    const parsed = new URL(cleaned);
    if (parsed.protocol !== "http:" && parsed.protocol !== "https:") return null;
    return cleaned;
  } catch {
    return null;
  }
}

// at://did:plc:xxx/app.bsky.feed.post/3kabc -> https://bsky.app/profile/<handle>/post/3kabc
export function bskyPostUrl(handle: string, uri: string): string | null {
  const match = uri.match(/^at:\/\/([^/]+)\/app\.bsky\.feed\.post\/([^/]+)$/);
  if (!match) return null;
  const actor = handle || match[1];
  return `https://bsky.app/profile/${actor}/post/${match[2]}`;
}

// Inserts `snippet` at the selection, adding a space before it when needed.
export function insertAtSelection(
  source: string,
  snippet: string,
  start: number,
  end: number
): { text: string; cursor: number } {
  const safeStart = Math.max(0, Math.min(start, source.length));
  const safeEnd = Math.max(safeStart, Math.min(end, source.length));
  const before = source.slice(0, safeStart);
  const after = source.slice(safeEnd);
  const needsSpace = before.length > 0 && !/\s$/u.test(before) && !/^\s/u.test(snippet);
  const inserted = `${needsSpace ? " " : ""}${snippet}`;
  return { text: `${before}${inserted}${after}`, cursor: before.length + inserted.length };
}
