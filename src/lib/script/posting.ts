import {
  readAccounts,
  isBlueskyAccount,
  isNostrAccount,
  type StoredAccount,
} from "./accounts";
import {
  postToBluesky,
  type MultiPostResult,
  type PostImageInput,
  type PostLinkCardInput,
  type QuoteTarget,
} from "./bsky";
import { postToNostr } from "./nostr";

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
  /** The whole text as one post, for platforms without a length limit */
  fullText: string;
  images?: PostImageInput[];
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

async function publishToSingleAccount(
  account: StoredAccount,
  content: PostContent
): Promise<MultiPostResult> {
  const images = content.images ?? [];
  if (isBlueskyAccount(account)) {
    const [first = "", ...rest] = content.items;
    return postToBluesky(account, first, images, {
      continuation: rest,
      linkCard: content.linkCard ?? null,
      quote: content.quote ?? null,
    });
  }
  if (isNostrAccount(account)) {
    return postToNostr(account, content.fullText, images);
  }
  return {
    accountId: (account as StoredAccount).id,
    handle: (account as StoredAccount).handle,
    platform: (account as StoredAccount).platform,
    success: false,
    error: "Unknown platform",
  };
}
