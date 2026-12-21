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
export function splitIntoThread(text: string, max: number = BSKY_MAX_GRAPHEMES): string[] {
  const sections = text.split(MANUAL_BREAK).map(trimEdges).filter(Boolean);
  return sections.flatMap((section) => splitLong(section, max));
}

// Text for platforms without a length limit (Nostr): the whole post, without the "---" lines.
export function joinForSinglePost(text: string): string {
  return text.split(MANUAL_BREAK).map(trimEdges).filter(Boolean).join("\n\n");
}
