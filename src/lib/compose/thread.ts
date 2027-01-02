import { BSKY_MAX_GRAPHEMES, countGraphemes } from "./text";

// A line that holds only "---" is an explicit break between posts of a thread.
const MANUAL_BREAK = /^[ \t\u3000]*-{3,}[ \t\u3000]*$/mu;
const SENTENCE_END = /[。！？!?．.]/u;

let segmenter: Intl.Segmenter | null = null;
function graphemes(text: string): string[] {
  if (typeof Intl !== "undefined" && "Segmenter" in Intl) {
    segmenter ??= new Intl.Segmenter(undefined, { granularity: "grapheme" });
    return Array.from(segmenter.segment(text), (s) => s.segment);
  }
  return Array.from(text);
}

function trimEdges(value: string): string {
  return value.replace(/^[ \t\n\r\u3000]+|[ \t\n\r\u3000]+$/g, "");
}

export function hasManualBreak(text: string): boolean {
  return MANUAL_BREAK.test(text);
}

// Where to cut `window` (a prefix of the remaining text that just fits): the last blank line,
// else the last line break, else the end of the last sentence, else the last space.
// Returns -1 when no break lands far enough in to be worth it.
function findBreak(window: string): number {
  const minimum = Math.floor(window.length * 0.4);
  const candidates = [
    window.lastIndexOf("\n\n"),
    window.lastIndexOf("\n"),
    lastSentenceEnd(window),
    Math.max(window.lastIndexOf(" "), window.lastIndexOf("\u3000")),
  ];
  for (const index of candidates) {
    if (index >= minimum) return index;
  }
  return -1;
}

function lastSentenceEnd(window: string): number {
  for (let i = window.length - 1; i >= 0; i--) {
    if (SENTENCE_END.test(window[i])) return i + 1;
  }
  return -1;
}

function splitLong(text: string, max: number): string[] {
  const parts: string[] = [];
  let rest = text;
  while (countGraphemes(rest) > max) {
    const window = graphemes(rest).slice(0, max).join("");
    const cut = findBreak(window);
    const at = cut > 0 ? cut : window.length;
    const piece = trimEdges(rest.slice(0, at));
    if (piece) parts.push(piece);
    rest = trimEdges(rest.slice(at));
  }
  if (rest) parts.push(rest);
  return parts;
}

// Splits a post into thread items of at most `max` graphemes each.
// "---" lines are honoured first; anything still too long is cut at natural breaks.
// `max` can come from a server: anything below 1 would never get through the text, so it is ignored.
export function splitIntoThread(text: string, max: number = BSKY_MAX_GRAPHEMES): string[] {
  const limit = positiveInt(max, BSKY_MAX_GRAPHEMES);
  const sections = text.split(MANUAL_BREAK).map(trimEdges).filter(Boolean);
  return sections.flatMap((section) => splitLong(section, limit));
}

function positiveInt(value: number, fallback: number): number {
  const whole = Math.floor(value);
  return Number.isSafeInteger(whole) && whole > 0 ? whole : fallback;
}

// Thread items for a text with images: images beyond `perPost` continue in extra items without text.
// Always at least one item.
export function padForImages(items: string[], imageCount: number, perPost: number): string[] {
  const needed = Math.max(1, Math.ceil(imageCount / positiveInt(perPost, 1)));
  return items.length >= needed ? items : [...items, ...Array<string>(needed - items.length).fill("")];
}

// Text for platforms without a length limit (Nostr): the whole post, without the "---" lines.
export function joinForSinglePost(text: string): string {
  return text.split(MANUAL_BREAK).map(trimEdges).filter(Boolean).join("\n\n");
}

/** How one target would post the current text and images */
export type ThreadPlan = {
  name: string;
  items: string[];
  imagesPerPost: number;
};

/** One plan for all Mastodon servers, or one per server when the posts would come out differently */
export function mergeServerPlans(servers: ThreadPlan[], sharedName: string): ThreadPlan[] {
  const signature = ({ items, imagesPerPost }: ThreadPlan) => JSON.stringify([items, imagesPerPost]);
  const same = servers.every((server) => signature(server) === signature(servers[0]));
  return same ? servers.slice(0, 1).map((server) => ({ ...server, name: sharedName })) : servers;
}
