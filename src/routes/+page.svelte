<script lang="ts">
  import { onDestroy, onMount, tick } from "svelte";
  import { get } from "svelte/store";
  import { page } from "$app/state";
  import { goto, afterNavigate } from "$app/navigation";
  import { v4 as uuidv4 } from "uuid";
  import { BLUESKY_IMAGE_CONFIG, preprocessImage, type ImagePreprocessConfig } from "../lib/script/image";
  import {
    clearPendingShare,
    composeShareText,
    loadPendingShare,
    savePendingShare,
    type PendingShare,
  } from "../lib/share/pendingShare";
  import {
    BSKY_IMAGES_PER_POST,
    getStoredAccounts,
    hasSession,
    fetchQuotePreview,
    isBlueskyAccount,
    type MultiPostResult,
    type QuotePreview as QuotePreviewData,
    type PostImageInput,
    type PostLinkCardInput,
    type StoredAccount,
  } from "../lib/script/bsky";
  import { isMastodonAccount, platformName } from "../lib/script/accounts";
  import { describeError } from "../lib/script/errors";
  import {
    DEFAULT_MASTODON_LIMITS,
    getMastodonLimits,
    planMastodonThread,
    type MastodonLimits,
  } from "../lib/script/mastodon";
  import { publishToAccounts, extractHashtags, isPostedPartUnchanged } from "../lib/script/posting";
  import {
    BSKY_MAX_GRAPHEMES,
    countGraphemes,
    findFirstUrl,
    insertAtSelection,
    insertHashtagAt,
    isSendBlocked,
    parseBskyPostUrl,
    removeUrlFromText,
    textAfterSending,
    trimPostContent,
  } from "../lib/compose/text";
  import { planSend, recordResults } from "../lib/compose/delivery";
  import { joinForSinglePost, mergeServerPlans, padForImages, splitIntoThread, type ThreadPlan } from "../lib/compose/thread";
  import { fetchCardImage, fetchLinkCard, type LinkCard } from "../lib/compose/linkCard";
  import { MAX_ATTACHMENTS, type AttachmentItem } from "../lib/compose/attachments";
  import { isLoading, urlQuery, setMessage } from "../stores/MassDriver";
  import { delivery } from "../stores/delivery";
  import { loadAvatars } from "../stores/avatars";
  import Icon from "../components/Icon.svelte";
  import AccountPicker from "../components/AccountPicker.svelte";
  import AttachmentGrid from "../components/AttachmentGrid.svelte";
  import CharRing from "../components/CharRing.svelte";
  import LinkCardPreview from "../components/LinkCardPreview.svelte";
  import QuotePreview from "../components/QuotePreview.svelte";
  import ThreadPreview from "../components/ThreadPreview.svelte";
  import TemplateSheet from "../components/TemplateSheet.svelte";
  import PostResultPanel from "../components/PostResultPanel.svelte";
  import FeatureGuide from "../components/FeatureGuide.svelte";
  import { t } from "../lib/i18n";

  type Template = { key: string; text: string };
  type Draft = { key: string; text: string; savedAt: number };

  const DRAFT_KEY = "draftText";
  const DRAFTS_KEY = "stashedDrafts";
  const GUIDE_DISMISSED_KEY = "guideDismissed";
  const FREQUENT_TAG_COUNT = 6;

  let isLoaded = $state(false);
  let text = $state("");
  let templateMessages: Template[] = $state([]);
  let drafts: Draft[] = $state([]);
  let isDragging = $state(false);
  let hashtagHistory: string[] = $state([]);
  let attachments: AttachmentItem[] = $state([]);
  let accounts: StoredAccount[] = $state([]);
  let selectedAccountIds: string[] = $state([]);
  // Coming back from another screen, unfinished sends are shown again
  let resultsOpen = $state(get(delivery).session !== null);
  let isSubmitting = $state(false);
  // While sending, `text` and `attachments` stay as sent; what the user adds waits here
  let typedWhileSending: string | null = $state(null);
  let filesWhileSending: File[] = [];
  let isComposing = false;
  let sheetOpen = $state(false);
  let menuOpen = $state(false);
  let draftSaved = $state(false);
  let guideVisible = $state(
    typeof localStorage !== "undefined" && localStorage.getItem(GUIDE_DISMISSED_KEY) !== "1"
  );

  // Link card
  let linkCard: LinkCard | null = $state(null);
  let linkCardLoading = $state(false);
  let dismissedCardUrl: string | null = $state(null);
  let cardRequestUrl: string | null = null;
  let cardTimer: ReturnType<typeof setTimeout> | undefined;
  let cardAbort: AbortController | null = null;

  // Quote (a bsky.app post URL in the text)
  let quotePreview: QuotePreviewData | null = $state(null);
  let quoteLoading = $state(false);
  let quoteRequestUrl: string | null = null;

  let imageInput: HTMLInputElement | null = $state(null);
  let cameraInput: HTMLInputElement | null = $state(null);
  let textareaElement: HTMLTextAreaElement | null = $state(null);
  let cursorStart = 0;
  let cursorEnd = 0;
  let draftTimer: ReturnType<typeof setTimeout> | undefined;

  const postText = $derived(trimPostContent(text));
  const hasProcessingAttachments = $derived(attachments.some((item) => item.status === "processing"));
  const hasErroredAttachments = $derived(attachments.some((item) => item.status === "error"));
  const readyAttachments = $derived(attachments.filter((item) => item.status === "ready"));
  const firstUrl = $derived(findFirstUrl(text));
  const usedTags = $derived(new Set(extractHashtags(text)));
  const frequentTags = $derived(
    hashtagHistory.filter((tag) => !usedTags.has(tag)).slice(0, FREQUENT_TAG_COUNT)
  );
  const hasBlueskyTarget = $derived(
    accounts.some((a) => selectedAccountIds.includes(a.id) && isBlueskyAccount(a))
  );
  const quoteTarget = $derived(
    firstUrl && firstUrl !== dismissedCardUrl && hasBlueskyTarget ? parseBskyPostUrl(firstUrl) : null
  );
  // What Bluesky gets: the quoted URL leaves the text, and anything over 300 becomes a thread
  const blueskyText = $derived(quoteTarget && firstUrl ? removeUrlFromText(postText, firstUrl) : postText);
  const threadItems = $derived(hasBlueskyTarget ? splitIntoThread(blueskyText) : [postText]);
  const fullText = $derived(joinForSinglePost(postText));

  // Each Mastodon server has its own limits; until they arrive, Mastodon's defaults stand in
  let mastodonLimits: Record<string, MastodonLimits> = $state({});
  const mastodonInstances = $derived([
    ...new Set(
      accounts
        .filter(isMastodonAccount)
        .filter((a) => selectedAccountIds.includes(a.id))
        .map((a) => a.instance)
    ),
  ]);
  $effect(() => {
    for (const instance of mastodonInstances) {
      void getMastodonLimits(instance).then((limits) => (mastodonLimits[instance] = limits));
    }
  });
  const mastodonTargets = $derived(
    mastodonInstances.map((instance) => ({ instance, limits: mastodonLimits[instance] ?? DEFAULT_MASTODON_LIMITS }))
  );

  // How each selected service would post this, by its own limits. Nostr always takes one note.
  const threadPlans = $derived.by((): ThreadPlan[] => {
    const plans: ThreadPlan[] = [];
    if (hasBlueskyTarget) {
      plans.push({
        name: platformName("bluesky"),
        items: padForImages(threadItems, readyAttachments.length, BSKY_IMAGES_PER_POST),
        imagesPerPost: BSKY_IMAGES_PER_POST,
      });
    }
    const servers = mastodonTargets.map(({ instance, limits }) => ({
      name: new URL(instance).host,
      items: planMastodonThread(fullText, readyAttachments.length, limits),
      imagesPerPost: limits.maxMediaAttachments,
    }));
    return [...plans, ...mergeServerPlans(servers, platformName("mastodon"))];
  });
  const splitPlans = $derived(threadPlans.filter((plan) => plan.items.length > 1));
  const isThread = $derived(splitPlans.length > 0);
  const hasSeveralPlatforms = $derived(
    new Set(accounts.filter((a) => selectedAccountIds.includes(a.id)).map((a) => a.platform)).size > 1 ||
      threadPlans.length > 1
  );
  const threadBadge = $derived([...new Set(splitPlans.map((plan) => plan.items.length))].join(" / "));
  const imageLimitNote = $derived(
    splitPlans
      .filter((plan) => readyAttachments.length > plan.imagesPerPost)
      .map((plan) => $t("compose.imagesPerPost", { name: plan.name, count: plan.imagesPerPost }))
      .join($t("compose.listSeparator"))
  );

  // The counter follows Bluesky; without it, the strictest of the selected Mastodon servers
  const counter = $derived.by(() => {
    const strictest = mastodonTargets.map((s) => s.limits).sort((a, b) => a.maxCharacters - b.maxCharacters)[0];
    if (!hasBlueskyTarget && !strictest) return null;
    const max = hasBlueskyTarget ? BSKY_MAX_GRAPHEMES : strictest.maxCharacters;
    const items = hasBlueskyTarget ? threadItems : splitIntoThread(fullText, max);
    return { count: countGraphemes(items[items.length - 1] ?? ""), max };
  });
  const canPost = $derived(
    !isSendBlocked(isSubmitting, typedWhileSending) &&
      selectedAccountIds.length > 0 &&
      (postText.length > 0 || readyAttachments.length > 0) &&
      !hasProcessingAttachments &&
      !hasErroredAttachments
  );

  // ---------------------------------------------------------------------------
  // Storage
  // ---------------------------------------------------------------------------

  function saveDraft() {
    clearTimeout(draftTimer);
    draftSaved = false;
    draftTimer = setTimeout(() => {
      const current = typedWhileSending ?? text;
      localStorage.setItem(DRAFT_KEY, current);
      draftSaved = current.trim().length > 0;
    }, 500);
  }

  function clearDraft() {
    clearTimeout(draftTimer);
    localStorage.removeItem(DRAFT_KEY);
    draftSaved = false;
  }

  function loadTemplateMessages() {
    const storedTexts = localStorage.getItem("texts");
    if (storedTexts) templateMessages = JSON.parse(storedTexts);
    drafts = JSON.parse(localStorage.getItem(DRAFTS_KEY) ?? "[]") as Draft[];
  }

  function saveDrafts(next: Draft[]) {
    drafts = next;
    localStorage.setItem(DRAFTS_KEY, JSON.stringify(next));
  }

  function newKey() {
    return uuidv4().replace(/-/g, "").substring(0, 16);
  }

  // Sets the current text aside so the composer is free for something else
  function stashCurrent() {
    if (!postText) return;
    saveDrafts([{ key: newKey(), text: postText, savedAt: Date.now() }, ...drafts]);
    text = "";
    dismissedCardUrl = null;
    clearDraft();
    setMessage($t("sheet.stashed"), "success");
  }

  // Brings a draft back; the current text, if any, takes its place in the list
  function restoreDraft(key: string) {
    const target = drafts.find((item) => item.key === key);
    if (!target) return;
    const rest = drafts.filter((item) => item.key !== key);
    saveDrafts(postText ? [{ key: newKey(), text: postText, savedAt: Date.now() }, ...rest] : rest);
    sheetOpen = false;
    dismissedCardUrl = null;
    void applyTextWithCursor(target.text, target.text.length);
  }

  function deleteDraft(key: string) {
    saveDrafts(drafts.filter((item) => item.key !== key));
  }

  function saveTemplates(next: Template[]) {
    templateMessages = next;
    localStorage.setItem("texts", JSON.stringify(next));
  }

  function loadHashtagHistory() {
    hashtagHistory = JSON.parse(localStorage.getItem("hashtagHistory") ?? "[]") as string[];
  }

  function saveHashtagHistory(tags: string[]) {
    if (!tags.length) return;
    const current = JSON.parse(localStorage.getItem("hashtagHistory") ?? "[]") as string[];
    const latestFirst = [...new Set([...tags.slice().reverse(), ...current])];
    localStorage.setItem("hashtagHistory", JSON.stringify(latestFirst));
    hashtagHistory = latestFirst;
  }

  function deleteHashtag(tag: string) {
    hashtagHistory = hashtagHistory.filter((item) => item !== tag);
    localStorage.setItem("hashtagHistory", JSON.stringify(hashtagHistory));
  }

  function loadAccounts() {
    accounts = getStoredAccounts();
    loadAvatars(accounts);
    const persisted = JSON.parse(localStorage.getItem("selectedAccounts") ?? "[]") as string[];
    const valid = persisted.filter((id) => accounts.some((item) => item.id === id));
    selectedAccountIds = valid.length > 0 ? valid : accounts[0] ? [accounts[0].id] : [];
    localStorage.setItem("selectedAccounts", JSON.stringify(selectedAccountIds));
  }

  function toggleAccount(accountId: string) {
    selectedAccountIds = selectedAccountIds.includes(accountId)
      ? selectedAccountIds.filter((id) => id !== accountId)
      : [...selectedAccountIds, accountId];
    localStorage.setItem("selectedAccounts", JSON.stringify(selectedAccountIds));
  }

  // ---------------------------------------------------------------------------
  // Share target / intent
  // ---------------------------------------------------------------------------

  function extractShareContent(url: URL): string {
    const title = url.searchParams.get("title") ?? "";
    const sharedText = url.searchParams.get("text") ?? "";
    const sharedUrl = url.searchParams.get("url") ?? "";
    const intent = url.searchParams.get("intent");
    const composed = composeShareText(title, sharedText, sharedUrl);
    return composed || intent || "";
  }

  afterNavigate(({ to, type }) => {
    if (!to?.url || !isLoaded) return;
    if (type === "enter") return;

    const shareContent = extractShareContent(to.url);
    if (shareContent) {
      text = shareContent;
      goto("/", { replaceState: true });
    }
  });

  onMount(async () => {
    loadTemplateMessages();
    loadHashtagHistory();

    const shareContent = extractShareContent(page.url);
    const isSharedRedirect = page.url.searchParams.has("shared");

    let pendingShare: PendingShare | null = null;
    try {
      pendingShare = await loadPendingShare();
      if (shareContent) {
        pendingShare = { text: shareContent, files: pendingShare?.files ?? [] };
        await savePendingShare(pendingShare);
      }
    } catch (err) {
      console.error(err);
      if (shareContent) pendingShare = { text: shareContent, files: [] };
    }

    if (pendingShare?.text) {
      text = pendingShare.text;
      $urlQuery = pendingShare.text;
    }

    const login = await hasSession();
    if (!login) return;

    if (pendingShare) {
      clearPendingShare().catch((err) => console.error(err));
    }

    if ($urlQuery !== "") {
      text = $urlQuery;
      $urlQuery = "";
    }
    if (shareContent || isSharedRedirect) goto("/", { replaceState: true });

    if (!text) {
      const draft = localStorage.getItem(DRAFT_KEY);
      if (draft) {
        text = draft;
        draftSaved = draft.trim().length > 0;
      }
    }

    loadAccounts();
    isLoaded = true;

    if (pendingShare?.files.length) void addFiles(pendingShare.files);
  });

  onDestroy(() => {
    clearAttachments();
    clearTimeout(draftTimer);
    clearTimeout(cardTimer);
    cardAbort?.abort();
  });

  // ---------------------------------------------------------------------------
  // Link card: follow the first URL in the text, with a short debounce
  // ---------------------------------------------------------------------------

  $effect(() => {
    const url = firstUrl;
    if (!isLoaded) return;
    if (!url || url === dismissedCardUrl || parseBskyPostUrl(url)) {
      resetLinkCard();
      return;
    }
    if (url === cardRequestUrl) return;
    clearTimeout(cardTimer);
    cardTimer = setTimeout(() => void loadLinkCard(url), 600);
  });

  function resetLinkCard() {
    clearTimeout(cardTimer);
    cardAbort?.abort();
    cardRequestUrl = null;
    linkCard = null;
    linkCardLoading = false;
  }

  async function loadLinkCard(url: string) {
    cardAbort?.abort();
    const controller = new AbortController();
    cardAbort = controller;
    cardRequestUrl = url;
    linkCard = null;
    linkCardLoading = true;
    try {
      const card = await fetchLinkCard(url, { signal: controller.signal });
      if (cardRequestUrl === url) linkCard = card;
    } catch {
      if (cardRequestUrl === url) linkCard = null;
    } finally {
      if (cardRequestUrl === url) linkCardLoading = false;
    }
  }

  $effect(() => {
    const target = quoteTarget;
    const url = firstUrl;
    if (!isLoaded) return;
    if (!target || !url) {
      quoteRequestUrl = null;
      quotePreview = null;
      quoteLoading = false;
      return;
    }
    if (url === quoteRequestUrl) return;
    const viaAccount = accounts.find((a) => selectedAccountIds.includes(a.id) && isBlueskyAccount(a));
    if (!viaAccount) return;
    quoteRequestUrl = url;
    quotePreview = null;
    quoteLoading = true;
    fetchQuotePreview(viaAccount.id, target)
      .then((preview) => {
        if (quoteRequestUrl === url) quotePreview = preview;
      })
      .finally(() => {
        if (quoteRequestUrl === url) quoteLoading = false;
      });
  });

  function removeLinkCard() {
    dismissedCardUrl = firstUrl;
    resetLinkCard();
  }

  async function buildLinkCardInput(): Promise<PostLinkCardInput | null> {
    if (!linkCard || quoteTarget || readyAttachments.length > 0 || !hasBlueskyTarget) return null;
    let thumb: File | null = null;
    if (linkCard.image) {
      const raw = await fetchCardImage(linkCard.image);
      if (raw) {
        const processed = await preprocessImage(raw);
        if (processed.ok) thumb = processed.file;
      }
    }
    return { uri: linkCard.uri, title: linkCard.title, description: linkCard.description, thumb };
  }

  // ---------------------------------------------------------------------------
  // Posting
  // ---------------------------------------------------------------------------

  function submissionKey() {
    return JSON.stringify([postText, readyAttachments.map((item) => item.id)]);
  }

  // Every way to send comes through here (button, Ctrl + Enter, retry), so all of them continue a
  // partly posted thread instead of posting its start again.
  async function submitForm(retryIds?: string[]) {
    if (isSubmitting) return;
    const requestedIds = retryIds ?? selectedAccountIds;
    if (!postText.length && readyAttachments.length === 0) return;
    if (!requestedIds.length) {
      setMessage($t("compose.selectAccount"), "warning");
      return;
    }
    if (hasProcessingAttachments) {
      setMessage($t("compose.imageProcessing"), "warning");
      return;
    }
    if (hasErroredAttachments) {
      setMessage($t("compose.imageHasError"), "warning");
      return;
    }

    // Retry and Ctrl + Enter do not look at canPost
    if (isSendBlocked(isSubmitting, typedWhileSending)) return;
    const sentText = text;
    isSubmitting = true;
    $isLoading = true;
    try {
      const contentKey = submissionKey();
      const imageIds = readyAttachments.map((item) => item.id);
      const plan = await planSend(
        $delivery.session,
        requestedIds,
        contentKey,
        (id, progress) => isPostedPartUnchanged(id, { items: threadItems, fullText, imageIds }, progress),
        retryIds !== undefined
      );
      if (plan.kind !== "send") {
        resultsOpen = true;
        setMessage($t(plan.kind === "changed" ? "error.thread.changed" : "compose.alreadyPosted"), "warning");
        return;
      }

      const hashtags = extractHashtags(postText);
      const card = await buildLinkCardInput();
      const results = await publishToAccounts(
        {
          items: threadItems,
          fullText,
          imagesFor: readyAttachments.length > 0 ? imagesForPlatform : undefined,
          linkCard: card,
          quote: quoteTarget,
        },
        plan.accountIds,
        plan.resume
      );
      const session = recordResults($delivery.session, contentKey, results, plan.continues);
      // On a retry, keep the earlier successes on screen and replace only the retried rows.
      // For a new post, keep only the threads that are still waiting to go on.
      const kept = $delivery.results.filter((r) => plan.continues || session?.failed[r.accountId]);
      $delivery = { session, results: mergeResults(kept, results) };
      resultsOpen = true;
      saveHashtagHistory(hashtags);

      const successCount = results.filter((item) => item.success).length;
      if (successCount === results.length) {
        setMessage($t("compose.postSuccess", { success: successCount, total: results.length }), "success");
        // Another account still needs the text and images for its retry
        if ($delivery.session) return;
        text = "";
        dismissedCardUrl = null;
        clearDraft();
        clearAttachments();
        // Ready for the next one right away
        await tick();
        textareaElement?.focus();
      } else if (successCount > 0) {
        const failedHandles = results
          .filter((item) => !item.success)
          .map((item) => `@${item.handle}`)
          .join(", ");
        setMessage(
          $t("compose.postPartial", { handles: failedHandles, success: successCount, total: results.length }),
          "warning"
        );
      } else {
        const reason = results[0]?.error ?? $t("common.unknownError");
        setMessage($t("compose.postFailed", { reason }), "error");
      }
    } catch (err) {
      const reason = describeError(err);
      setMessage($t("compose.postFailed", { reason }), "error");
    } finally {
      restoreTypedWhileSending(sentText);
      isSubmitting = false;
      $isLoading = false;
    }
  }

  function mergeResults(previous: MultiPostResult[], next: MultiPostResult[]) {
    const added = next.filter((n) => !previous.some((r) => r.accountId === n.accountId));
    return [...previous.map((r) => next.find((n) => n.accountId === r.accountId) ?? r), ...added];
  }

  function forgetDelivery() {
    $delivery = { session: null, results: [] };
  }

  function restoreTypedWhileSending(sentText: string) {
    if (typedWhileSending !== null && isComposing) {
      // Changing the value now would break the IME conversion and leave its characters twice
      textareaElement?.addEventListener(
        "compositionend",
        // A microtask, so that a tap that ends the conversion already sees the whole text
        () => queueMicrotask(() => restoreTypedWhileSending(sentText)),
        { once: true }
      );
    } else if (typedWhileSending !== null) {
      text = textAfterSending(sentText, text, typedWhileSending);
      typedWhileSending = null;
      saveDraft();
    }
    const files = filesWhileSending;
    filesWhileSending = [];
    // After the caller has finished sending
    if (files.length) void tick().then(() => addFiles(files));
  }

  function retryFailed(accountIds: string[]) {
    void submitForm(accountIds);
  }

  function onComposerKeydown(event: KeyboardEvent) {
    if (event.key === "Enter" && (event.ctrlKey || event.metaKey)) {
      event.preventDefault();
      void submitForm();
      return;
    }
    // Alt + 1..9 toggles the n-th account without leaving the keyboard
    if (event.altKey && !event.ctrlKey && !event.metaKey && /^Digit[1-9]$/.test(event.code)) {
      const account = accounts[Number(event.code.slice(5)) - 1];
      if (account) {
        event.preventDefault();
        toggleAccount(account.id);
      }
    }
  }

  function imageFilesFrom(list: DataTransferItemList | FileList | null | undefined): File[] {
    if (!list) return [];
    const files: File[] = [];
    for (const entry of Array.from(list as ArrayLike<DataTransferItem | File>)) {
      const file = entry instanceof File ? entry : entry.kind === "file" ? entry.getAsFile() : null;
      if (file && file.type.startsWith("image/")) files.push(file);
    }
    return files;
  }

  // A screenshot or copied image pasted into the text goes straight to the attachments
  function onComposerPaste(event: ClipboardEvent) {
    const files = imageFilesFrom(event.clipboardData?.items);
    if (!files.length) return;
    const hasText = (event.clipboardData?.getData("text/plain") ?? "").length > 0;
    if (!hasText) event.preventDefault();
    void addFiles(files);
  }

  function onComposerDragOver(event: DragEvent) {
    if (!event.dataTransfer?.types.includes("Files")) return;
    event.preventDefault();
    isDragging = true;
  }

  function onComposerDrop(event: DragEvent) {
    isDragging = false;
    const files = imageFilesFrom(event.dataTransfer?.files);
    if (!files.length) return;
    event.preventDefault();
    void addFiles(files);
  }

  // ---------------------------------------------------------------------------
  // Text editing helpers
  // ---------------------------------------------------------------------------

  function syncCursorFromTextarea() {
    if (!textareaElement) return;
    cursorStart = textareaElement.selectionStart ?? text.length;
    cursorEnd = textareaElement.selectionEnd ?? text.length;
  }

  function autosize() {
    if (!textareaElement) return;
    textareaElement.style.height = "auto";
    textareaElement.style.height = `${textareaElement.scrollHeight}px`;
  }

  $effect(() => {
    void (typedWhileSending ?? text);
    tick().then(autosize);
  });

  // Pressing an action bar button must not blur the textarea: the bottom nav would come back
  // (see app.css), move the button away from the pointer, and the click would be lost
  function keepComposerFocus(event: MouseEvent) {
    if (document.activeElement !== textareaElement) return;
    if ((event.target as Element).closest("button")) event.preventDefault();
  }

  async function applyTextWithCursor(nextText: string, nextCursor: number) {
    text = nextText;
    saveDraft();
    await tick();
    textareaElement?.focus();
    textareaElement?.setSelectionRange(nextCursor, nextCursor);
    syncCursorFromTextarea();
  }

  // Inserts at the last known cursor position (replacing the selection) and returns focus to the textarea
  async function insertAtCursor(value: string) {
    if (!text) return applyTextWithCursor(value, value.length);
    const next = insertAtSelection(text, value, cursorStart, cursorEnd);
    await applyTextWithCursor(next.text, next.cursor);
  }

  function insertHashtag(tag: string) {
    const next = insertHashtagAt(text, tag, cursorStart, cursorEnd);
    void applyTextWithCursor(next.text, next.cursor);
  }

  function useFromSheet(value: string) {
    sheetOpen = false;
    void insertAtCursor(value);
  }

  function saveCurrentAsTemplate() {
    if (!postText) return;
    saveTemplates([...templateMessages, { key: newKey(), text: postText }]);
    setMessage($t("sheet.saved"), "success");
  }

  function deleteTemplateItem(key: string) {
    saveTemplates(templateMessages.filter((item) => item.key !== key));
  }

  function copyPostUrl() {
    menuOpen = false;
    const uri = encodeURIComponent(postText);
    navigator.clipboard.writeText(`${location.origin}/?intent=${uri}`);
    setMessage($t("compose.copied"), "success");
  }

  function clearComposer() {
    menuOpen = false;
    text = "";
    typedWhileSending = null;
    dismissedCardUrl = null;
    clearDraft();
    clearAttachments();
    forgetDelivery();
    textareaElement?.focus();
  }

  function dismissGuide() {
    localStorage.setItem(GUIDE_DISMISSED_KEY, "1");
    guideVisible = false;
  }

  function showGuide() {
    menuOpen = false;
    localStorage.removeItem(GUIDE_DISMISSED_KEY);
    guideVisible = true;
  }

  // ---------------------------------------------------------------------------
  // Attachments
  // ---------------------------------------------------------------------------

  function openPicker(input: HTMLInputElement | null) {
    if (hasProcessingAttachments) {
      setMessage($t("compose.waitImageProcessing"), "warning");
      return;
    }
    input?.click();
  }

  async function onSelectImages(event: Event) {
    const target = event.target as HTMLInputElement;
    const files = Array.from(target.files ?? []);
    target.value = "";
    await addFiles(files);
  }

  async function addFiles(files: File[]) {
    if (!files.length) return;
    if (isSubmitting) {
      filesWhileSending.push(...files);
      return;
    }

    const incoming = files.slice(0, Math.max(0, MAX_ATTACHMENTS - attachments.length));
    if (incoming.length < files.length) {
      setMessage($t("compose.imageLimit", { max: MAX_ATTACHMENTS }), "warning");
    }
    const placeholders: AttachmentItem[] = incoming.map((file) => ({
      id: crypto.randomUUID(),
      originalFile: file,
      processedFile: null,
      previewUrl: URL.createObjectURL(file),
      status: "processing",
      errorMessage: "",
      originalSize: file.size,
      processedSize: null,
      width: null,
      height: null,
      outputType: null,
      convertedFrom: null,
      alt: "",
    }));

    attachments = [...attachments, ...placeholders];

    await Promise.all(
      placeholders.map(async (placeholder) => {
        const result = await preprocessImage(placeholder.originalFile);
        attachments = attachments.map((item) => {
          if (item.id !== placeholder.id) return item;
          if (!result.ok) {
            return {
              ...item,
              // Not fitting Bluesky's limits is no reason to keep the image from the other services
              status: result.unusable ? ("error" as const) : ("ready" as const),
              errorMessage: result.error,
              processedSize: result.bytes,
              width: result.width,
              height: result.height,
            };
          }
          URL.revokeObjectURL(item.previewUrl);
          return {
            ...item,
            processedFile: result.file,
            previewUrl: URL.createObjectURL(result.file),
            status: "ready" as const,
            errorMessage: "",
            processedSize: result.bytes,
            width: result.width,
            height: result.height,
            outputType: result.outputType,
            convertedFrom: result.convertedFrom,
          };
        });
        if (!result.ok && result.unusable) setMessage(result.error, "error");
      })
    );
  }

  // The same photos, prepared again from the original for another platform's limits
  // (e.g. sharper WebP for Nostr, larger files for Mastodon). Cached per attachment and settings.
  // Throws when an image can't be made to fit: another platform's version is never sent in its place.
  // eslint-disable-next-line svelte/prefer-svelte-reactivity -- a cache, not UI state
  const variantCache = new Map<string, Promise<PostImageInput>>();

  async function imagesForPlatform(config: ImagePreprocessConfig): Promise<PostImageInput[]> {
    const key = JSON.stringify(config);
    return Promise.all(
      readyAttachments.map(async (item): Promise<PostImageInput> => {
        const alt = item.alt || "";
        const { id, processedFile, width, height } = item;
        // The preview was made with Bluesky's settings already
        if (config === BLUESKY_IMAGE_CONFIG && processedFile && width && height) {
          return { id, file: processedFile, width, height, alt };
        }
        const cacheKey = `${id}:${key}`;
        let pending = variantCache.get(cacheKey);
        if (!pending) {
          pending = preprocessImage(item.originalFile, config).then((result) => {
            if (!result.ok) throw new Error(result.error);
            return { id, file: result.file, width: result.width, height: result.height };
          });
          pending.catch(() => variantCache.delete(cacheKey));
          variantCache.set(cacheKey, pending);
        }
        // ALT may have changed since the variant was made
        return { ...(await pending), alt };
      })
    );
  }

  function updateAttachmentAlt(id: string, value: string) {
    attachments = attachments.map((item) => (item.id === id ? { ...item, alt: value } : item));
  }

  function removeAttachment(id: string) {
    const target = attachments.find((item) => item.id === id);
    if (target) URL.revokeObjectURL(target.previewUrl);
    attachments = attachments.filter((item) => item.id !== id);
  }

  function clearAttachments() {
    for (const attachment of attachments) URL.revokeObjectURL(attachment.previewUrl);
    attachments = [];
    variantCache.clear();
  }

  function onWindowClick(event: MouseEvent) {
    if (!menuOpen) return;
    const target = event.target as HTMLElement | null;
    if (!target?.closest(".more")) menuOpen = false;
  }
</script>

<svelte:window onclick={onWindowClick} />

{#if isLoaded}
  <div class="compose">
    <AccountPicker
      {accounts}
      {selectedAccountIds}
      {toggleAccount}
      status={draftSaved ? $t("compose.draftSaved") : ""}
    />

    {#if resultsOpen && $delivery.results.length > 0}
      <PostResultPanel
        results={$delivery.results}
        onDismiss={() => (resultsOpen = false)}
        onRetry={retryFailed}
        onStartOver={forgetDelivery}
        retrying={isSubmitting}
      />
    {/if}

    <section
      class="card composer"
      class:dragging={isDragging}
      ondragover={onComposerDragOver}
      ondragleave={() => (isDragging = false)}
      ondrop={onComposerDrop}
      aria-label={$t("compose.placeholder")}
    >
      <input
        bind:this={imageInput}
        type="file"
        accept="image/jpeg,image/png,image/webp"
        multiple
        hidden
        onchange={onSelectImages}
      />
      <input
        bind:this={cameraInput}
        type="file"
        accept="image/jpeg,image/png,image/webp"
        capture="environment"
        hidden
        onchange={onSelectImages}
      />
      <textarea
        bind:this={textareaElement}
        bind:value={
          () => typedWhileSending ?? text,
          (value) => {
            if (isSubmitting || typedWhileSending !== null) typedWhileSending = value;
            else text = value;
          }
        }
        class="composer-input"
        aria-label={$t("compose.placeholder")}
        placeholder={$t("compose.placeholder")}
        rows="4"
        oninput={() => {
          syncCursorFromTextarea();
          saveDraft();
        }}
        oncompositionstart={() => (isComposing = true)}
        oncompositionend={() => (isComposing = false)}
        onclick={syncCursorFromTextarea}
        onkeyup={syncCursorFromTextarea}
        onselect={syncCursorFromTextarea}
        onkeydown={onComposerKeydown}
        onpaste={onComposerPaste}
      ></textarea>

      {#if isThread}
        <ThreadPreview plans={splitPlans} named={hasSeveralPlatforms} manualBreaks={hasBlueskyTarget} />
      {/if}

      {#if attachments.length > 0}
        <AttachmentGrid {attachments} onRemove={removeAttachment} onAltChange={updateAttachmentAlt} />
        {#if imageLimitNote}
          <p class="composer-note">{$t("compose.imagesSplit", { limits: imageLimitNote })}</p>
        {/if}
        {#if hasBlueskyTarget}
          {#each attachments as item, index (item.id)}
            {#if item.status === "ready" && item.errorMessage}
              <p class="composer-note warn" role="alert">
                {$t("compose.blueskyImageFailed", { n: index + 1, reason: item.errorMessage })}
              </p>
            {/if}
          {/each}
        {/if}
      {/if}
      {#if quoteTarget}
        <QuotePreview quote={quotePreview} loading={quoteLoading} onRemove={removeLinkCard} />
      {:else if attachments.length > 0}
        {#if firstUrl && hasBlueskyTarget}
          <p class="composer-note">{$t("linkCard.imagesFirst")}</p>
        {/if}
      {:else if hasBlueskyTarget}
        <LinkCardPreview card={linkCard} loading={linkCardLoading} onRemove={removeLinkCard} />
      {/if}

      {#if frequentTags.length > 0}
        <div class="tags" aria-label={$t("compose.frequentTags")}>
          {#each frequentTags as tag (tag)}
            <button type="button" class="tag" onclick={() => insertHashtag(tag)}>#{tag}</button>
          {/each}
        </div>
      {/if}
    </section>

    {#if guideVisible}
      <FeatureGuide onInsert={insertAtCursor} onCopyShareUrl={copyPostUrl} onDismiss={dismissGuide} />
    {/if}

    <!-- svelte-ignore a11y_no_static_element_interactions -->
    <div class="action-bar" onmousedown={keepComposerFocus}>
      <div class="tools">
        <button
          type="button"
          class="tool"
          onclick={() => openPicker(imageInput)}
          disabled={attachments.length >= MAX_ATTACHMENTS}
          aria-label={$t("compose.attachImage")}
          title={$t("compose.attachImage")}
        >
          <Icon name="image" size={22} />
        </button>
        <button
          type="button"
          class="tool"
          onclick={() => openPicker(cameraInput)}
          disabled={attachments.length >= MAX_ATTACHMENTS}
          aria-label={$t("compose.takePhoto")}
          title={$t("compose.takePhoto")}
        >
          <Icon name="camera" size={22} />
        </button>
        <button
          type="button"
          class="tool"
          onclick={() => (sheetOpen = true)}
          aria-label={$t("compose.templatesAndTags")}
          title={$t("compose.templatesAndTags")}
        >
          <Icon name="bookmark" size={22} />
        </button>
        <div class="more">
          <button
            type="button"
            class="tool"
            onclick={() => (menuOpen = !menuOpen)}
            aria-label={$t("compose.more")}
            title={$t("compose.more")}
            aria-expanded={menuOpen}
            aria-haspopup="menu"
          >
            <Icon name="more" size={22} />
          </button>
          {#if menuOpen}
            <div class="menu" role="menu">
              <button type="button" role="menuitem" onclick={copyPostUrl}>
                <Icon name="share" size={16} />{$t("compose.copyShareUrl")}
              </button>
              <button type="button" role="menuitem" onclick={showGuide}>
                <Icon name="help" size={16} />{$t("guide.show")}
              </button>
              <button type="button" role="menuitem" class="danger" onclick={clearComposer}>
                <Icon name="eraser" size={16} />{$t("compose.clear")}
              </button>
            </div>
          {/if}
        </div>
      </div>
      {#if isThread}
        <span class="thread-badge">{$t("thread.badge", { count: threadBadge })}</span>
      {/if}
      {#if counter}
        <CharRing count={counter.count} max={counter.max} />
      {/if}
      <button
        type="button"
        class="post"
        onclick={() => submitForm()}
        disabled={!canPost}
        title={$t("compose.postShortcut")}
      >
        <Icon name="send" size={16} />
        {isSubmitting ? $t("compose.sending") : $t("compose.post")}
      </button>
    </div>
  </div>

  <TemplateSheet
    open={sheetOpen}
    templates={templateMessages}
    hashtags={hashtagHistory}
    canSave={postText.length > 0}
    {drafts}
    onStash={stashCurrent}
    onRestore={restoreDraft}
    onDeleteDraft={deleteDraft}
    onUse={useFromSheet}
    onSaveCurrent={saveCurrentAsTemplate}
    onDeleteTemplate={deleteTemplateItem}
    onDeleteTag={deleteHashtag}
    onClose={() => (sheetOpen = false)}
  />
{/if}

<style>
  .compose {
    display: flex;
    flex-direction: column;
    gap: 10px;
    min-height: calc(100dvh - 190px);
  }
  .composer {
    flex: 1;
    display: flex;
    flex-direction: column;
    gap: 12px;
    padding: 14px;
  }
  .composer-input {
    width: 100%;
    min-height: 120px;
    max-height: 55dvh;
    resize: none;
    border: none;
    background: transparent;
    color: var(--text);
    padding: 0;
    font-size: 17px;
    line-height: 1.6;
    font-family: inherit;
  }
  .composer-input:focus {
    outline: none;
  }
  .composer-input::placeholder {
    color: var(--placeholder);
  }
  .composer:focus-within {
    border-color: var(--primary-border);
  }
  .composer.dragging {
    border-style: dashed;
    border-color: var(--primary);
    background: var(--primary-soft);
  }
  .thread-badge {
    font-size: var(--font-2xs);
    font-weight: 700;
    color: var(--primary);
    background: var(--primary-soft);
    border-radius: var(--radius-full);
    padding: 4px 8px;
    white-space: nowrap;
  }
  .composer-note {
    margin: 0;
    font-size: var(--font-2xs);
    color: var(--muted);
  }
  .composer-note.warn {
    color: var(--danger);
  }
  .tags {
    margin-top: auto;
    display: flex;
    gap: 6px;
    overflow-x: auto;
    scrollbar-width: none;
    padding-bottom: 2px;
  }
  .tag {
    flex-shrink: 0;
    border: 1px solid var(--primary-border);
    border-radius: var(--radius-full);
    background: var(--primary-soft);
    color: var(--primary);
    padding: 7px 12px;
    font-size: var(--font-xs);
    font-family: inherit;
    cursor: pointer;
  }

  /* The action bar stays at the bottom of the screen, above the bottom nav,
     and right above the keyboard while typing (see interactive-widget in app.html). */
  .action-bar {
    position: sticky;
    bottom: var(--action-bar-offset, 0px);
    z-index: 20;
    display: flex;
    align-items: center;
    gap: 8px;
    padding: 8px 0;
    background: var(--bg);
  }
  .tools {
    display: flex;
    align-items: center;
    gap: 2px;
    flex: 1;
    min-width: 0;
  }
  .tool {
    flex-shrink: 0;
    width: 44px;
    height: 44px;
    border-radius: 12px;
    border: none;
    background: transparent;
    color: var(--text-soft);
    display: flex;
    align-items: center;
    justify-content: center;
    cursor: pointer;
  }
  .tool:hover {
    background: var(--panel-hover);
  }
  .tool:disabled {
    opacity: 0.35;
    cursor: default;
  }
  .post {
    height: 44px;
    padding: 0 20px;
    border-radius: var(--radius-full);
    border: none;
    background: var(--primary);
    color: var(--primary-contrast);
    font-size: 15px;
    font-weight: 700;
    font-family: inherit;
    display: flex;
    align-items: center;
    gap: 6px;
    cursor: pointer;
    flex-shrink: 0;
  }
  .post:hover {
    background: var(--primary-hover);
  }
  .post:disabled {
    opacity: 0.45;
    cursor: default;
  }
  .more {
    position: relative;
  }
  .menu {
    position: absolute;
    bottom: 52px;
    left: 0;
    min-width: 240px;
    background: var(--panel);
    border: 1px solid var(--border);
    border-radius: var(--radius-sm);
    box-shadow: var(--shadow-lg);
    padding: 6px;
    display: flex;
    flex-direction: column;
    z-index: 30;
  }
  /* Too wide to open from the button on a phone: line it up with the bar instead */
  @media (max-width: 479px) {
    .more {
      position: static;
    }
    .menu {
      bottom: 60px;
    }
  }
  .menu button {
    display: flex;
    align-items: center;
    gap: 10px;
    min-height: 44px;
    padding: 0 12px;
    border: none;
    border-radius: 8px;
    background: transparent;
    color: var(--text);
    font-size: var(--font-sm);
    font-family: inherit;
    text-align: left;
    cursor: pointer;
  }
  .menu button:hover {
    background: var(--panel-hover);
  }
  .menu .danger {
    color: var(--danger);
  }

  /* Keep the buttons at full size on a phone: the composer already says how many posts there will be */
  @media (max-width: 479px) {
    .thread-badge {
      display: none;
    }
  }
  @media (max-width: 359px) {
    .action-bar {
      gap: 4px;
    }
    .tools {
      gap: 0;
    }
    .post {
      padding: 0 14px;
    }
    .post :global(svg) {
      display: none;
    }
  }

  @media (max-width: 767px) {
    .compose {
      min-height: calc(100dvh - 160px);
    }
  }
</style>
