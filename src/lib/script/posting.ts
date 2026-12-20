import {
  readAccounts,
  isBlueskyAccount,
  isNostrAccount,
  isMastodonAccount,
  type StoredAccount,
} from "./accounts";
import {
  postToBluesky,
  type MultiPostResult,
  type PostImageInput,
  type PostLinkCardInput,
  type QuoteTarget,
} from "./bsky";
import { getNostrMediaServer, postToNostr } from "./nostr";
import { getMastodonLimits, postToMastodon } from "./mastodon";
import { getNip96MaxBytes } from "./nip96";
import { mastodonImageConfig, nostrImageConfig, type ImagePreprocessConfig } from "./image";

export type { MultiPostResult, PostImageInput, PostLinkCardInput, QuoteTarget };

export function extractHashtags(text: string): string[] {
  const tags = new Set<string>();
  const regex = /#([^\s#]+)/gu;
  let match;
  while ((match = regex.exec(text)) !== null) {
    const tag = match[1].replace(/[.,!?;:）)」』】]+$/u, "").trim().toLowerCase();
    if (tag) tags.add(tag);
  }
  return [...tags];
}

export type PostContent = {
  /** Bluesky thread items (one item for a single post) */
  items: string[];
  /** The whole text as one post, for Nostr and Mastodon (which split by their own limits) */
  fullText: string;
  /** Images prepared for Bluesky */
  images?: PostImageInput[];
  /**
   * Prepares the same images for another platform's limits (size, format, pixel count).
   * Without it, the Bluesky images are sent everywhere.
   */
  imagesFor?: (config: ImagePreprocessConfig) => Promise<PostImageInput[]>;
  linkCard?: PostLinkCardInput | null;
  quote?: QuoteTarget | null;
};

export async function publishToAccounts(
  content: PostContent,
  accountIds: string[]
): Promise<MultiPostResult[]> {
  const allAccounts = readAccounts();
  const targets = allAccounts.filter((a) => accountIds.includes(a.id));

  return Promise.all(targets.map((account) => publishToSingleAccount(account, content)));
}

async function imagesForConfig(content: PostContent, config: () => Promise<ImagePreprocessConfig>) {
  const images = content.images ?? [];
  if (!images.length || !content.imagesFor) return images;
  return content.imagesFor(await config());
}

async function publishToSingleAccount(
  account: StoredAccount,
  content: PostContent
): Promise<MultiPostResult> {
  try {
    if (isBlueskyAccount(account)) {
      const [first = "", ...rest] = content.items;
      return await postToBluesky(account, first, content.images ?? [], {
        continuation: rest,
        linkCard: content.linkCard ?? null,
        quote: content.quote ?? null,
      });
    }
    if (isNostrAccount(account)) {
      const images = await imagesForConfig(content, async () =>
        nostrImageConfig(await getNip96MaxBytes(getNostrMediaServer()))
      );
      return await postToNostr(account, content.fullText, images);
    }
    if (isMastodonAccount(account)) {
      const images = await imagesForConfig(content, async () =>
        mastodonImageConfig(await getMastodonLimits(account.instance))
      );
      return await postToMastodon(account, content.fullText, images);
    }
  } catch (error) {
    return {
      accountId: account.id,
      handle: account.handle,
      platform: account.platform,
      success: false,
      error: error instanceof Error ? error.message : "Unknown error",
    };
  }
  return {
    accountId: (account as StoredAccount).id,
    handle: (account as StoredAccount).handle,
    platform: (account as StoredAccount).platform,
    success: false,
    error: "Unknown platform",
  };
}
