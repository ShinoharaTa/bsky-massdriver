// A thread is posted one item at a time, so it can stop halfway. ThreadProgress is what is needed to
// go on from there: a retry continues after the last posted item instead of posting the start again.

import { translate } from "../i18n";

export type PostedRef = {
  /** AT URI on Bluesky, status id on Mastodon */
  id: string;
  /** Bluesky only */
  cid?: string;
};

export type ThreadProgress = {
  /** Fingerprints of the items already posted, in order */
  posted: string[];
  root?: PostedRef;
  last?: PostedRef;
  /** Web URL of the first post */
  url?: string;
  /**
   * The item that failed and the idempotency key it was sent with. If the server did accept it and only
   * the answer got lost, sending it again with the same key gives back the same post (Mastodon).
   */
  pending?: { print: string; key: string };
};

type PrintableImage = { id: string } | { id?: string; file: { name: string; size: number } };

export function itemPrint(text: string, images: PrintableImage[]): string {
  return JSON.stringify([text, images.map((image) => ("file" in image && !image.id ? `${image.file.name}:${image.file.size}` : image.id))]);
}

/** Fingerprints of all items of a thread whose posts take `perPost` images each */
export function threadPrints(items: string[], images: PrintableImage[], perPost: number): string[] {
  return items.map((item, index) => itemPrint(item, images.slice(index * perPost, (index + 1) * perPost)));
}

/**
 * The index of the first item still to post. Throws when the part that is already public was edited:
 * continuing would leave a thread that doesn't match the text, and starting over would post it twice.
 */
export function resumeIndex(progress: ThreadProgress | undefined, prints: string[]): number {
  const posted = progress?.posted ?? [];
  if (posted.some((print, index) => print !== prints[index])) {
    throw new Error(translate("error.thread.changed"));
  }
  return posted.length;
}
