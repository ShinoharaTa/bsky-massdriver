import {
  readAccounts,
  isBlueskyAccount,
  isNostrAccount,
  isMastodonAccount,
  type StoredAccount,
} from "./accounts";
import { resumeIndex, threadPrints, type ThreadProgress } from "../compose/progress";
import { padForImages } from "../compose/thread";
import { translate } from "../i18n";
import { describeError } from "./errors";
import {
  BSKY_IMAGES_PER_POST,
  postToBluesky,
  type MultiPostResult,
  type PostImageInput,
  type PostLinkCardInput,
  type QuoteTarget,
} from "./bsky";
import { getNostrMediaServer, postToNostr } from "./nostr";
import { getMastodonLimits, planMastodonThread, postToMastodon } from "./mastodon";
import { getNip96MaxBytes } from "./nip96";
import { BLUESKY_IMAGE_CONFIG, mastodonImageConfig, nostrImageConfig, type ImagePreprocessConfig } from "./image";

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
  /**
   * Prepares the attached images for one platform's limits (size, format, pixel count), and throws when
   * one of them can't be made to fit. Each target asks for its own, so a failure stays with that target.
   */
  imagesFor?: (config: ImagePreprocessConfig) => Promise<PostImageInput[]>;
  linkCard?: PostLinkCardInput | null;
  quote?: QuoteTarget | null;
};

export async function publishToAccounts(
  content: PostContent,
  accountIds: string[],
  /** Per account, how far an earlier attempt at this content got (MultiPostResult.resume) */
  resume: Record<string, ThreadProgress | undefined> = {}
): Promise<MultiPostResult[]> {
  const allAccounts = readAccounts();
  const targets = allAccounts.filter((a) => accountIds.includes(a.id));

  return Promise.all(targets.map((account) => publishToSingleAccount(account, content, resume[account.id])));
}

/** Whether the content still starts with the items this account already posted, by the same split as posting uses */
export async function isPostedPartUnchanged(
  accountId: string,
  content: Pick<PostContent, "items" | "fullText"> & { imageIds: string[] },
  progress: ThreadProgress
): Promise<boolean> {
  const account = readAccounts().find((a) => a.id === accountId);
  if (!account) return true;
  const images = content.imageIds.map((id) => ({ id }));
  let prints: string[];
  if (isMastodonAccount(account)) {
    const limits = await getMastodonLimits(account.instance);
    prints = threadPrints(planMastodonThread(content.fullText, images.length, limits), images, limits.maxMediaAttachments);
  } else {
    const items = content.items.length > 0 ? content.items : [""];
    prints = threadPrints(padForImages(items, images.length, BSKY_IMAGES_PER_POST), images, BSKY_IMAGES_PER_POST);
  }
  try {
    resumeIndex(progress, prints);
    return true;
  } catch {
    return false;
  }
}

async function imagesForConfig(
  content: PostContent,
  loadConfig: () => ImagePreprocessConfig | Promise<ImagePreprocessConfig>
): Promise<PostImageInput[]> {
  if (!content.imagesFor) return [];
  const config = await loadConfig();
  const images = await content.imagesFor(config);
  const tooLarge = images.find((image) => image.file.size > config.maxBytes);
  if (tooLarge) {
    throw new Error(
      translate("error.image.tooLargeAfterPreprocess", {
        name: tooLarge.file.name,
        size: Math.round(tooLarge.file.size / 1024),
      })
    );
  }
  return images;
}

async function publishToSingleAccount(
  account: StoredAccount,
  content: PostContent,
  resume?: ThreadProgress
): Promise<MultiPostResult> {
  try {
    if (isBlueskyAccount(account)) {
      const [first = "", ...rest] = content.items;
      const images = await imagesForConfig(content, () => BLUESKY_IMAGE_CONFIG);
      return await postToBluesky(account, first, images, {
        continuation: rest,
        linkCard: content.linkCard ?? null,
        quote: content.quote ?? null,
        resume,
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
      return await postToMastodon(account, content.fullText, images, resume);
    }
  } catch (error) {
    return {
      accountId: account.id,
      handle: account.handle,
      platform: account.platform,
      success: false,
      error: describeError(error),
      // Nothing was sent this time, so an earlier attempt's progress still holds
      postUrl: resume?.url,
      resume,
    };
  }
  return {
    accountId: (account as StoredAccount).id,
    handle: (account as StoredAccount).handle,
    platform: (account as StoredAccount).platform,
    success: false,
    error: translate("common.unknownError"),
  };
}
