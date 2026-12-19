<script lang="ts">
  import { onDestroy, onMount, tick } from "svelte";
  import { page } from "$app/state";
  import { goto, afterNavigate } from "$app/navigation";
  import { v4 as uuidv4 } from "uuid";
  import { preprocessImage } from "../lib/script/image";
  import {
    clearPendingShare,
    composeShareText,
    loadPendingShare,
    savePendingShare,
    type PendingShare,
  } from "../lib/share/pendingShare";
  import {
    getStoredAccounts,
    hasSession,
    isBlueskyAccount,
    type MultiPostResult,
    type PostImageInput,
    type PostLinkCardInput,
    type StoredAccount,
  } from "../lib/script/bsky";
  import { publishToAccounts, extractHashtags } from "../lib/script/posting";
  import {
    BSKY_MAX_GRAPHEMES,
    countGraphemes,
    findFirstUrl,
    insertAtSelection,
    insertHashtagAt,
    trimPostContent,
  } from "../lib/compose/text";
  import { fetchCardImage, fetchLinkCard, type LinkCard } from "../lib/compose/linkCard";
  import { MAX_ATTACHMENTS, type AttachmentItem } from "../lib/compose/attachments";
  import { isLoading, urlQuery, setMessage } from "../stores/MassDriver";
  import { loadAvatars } from "../stores/avatars";
  import Icon from "../components/Icon.svelte";
  import AccountPicker from "../components/AccountPicker.svelte";
  import AttachmentGrid from "../components/AttachmentGrid.svelte";
  import CharRing from "../components/CharRing.svelte";
  import LinkCardPreview from "../components/LinkCardPreview.svelte";
  import TemplateSheet from "../components/TemplateSheet.svelte";
  import PostResultPanel from "../components/PostResultPanel.svelte";
  import FeatureGuide from "../components/FeatureGuide.svelte";
  import { t } from "../lib/i18n";

  type Template = { key: string; text: string };

  const DRAFT_KEY = "draftText";
  const GUIDE_DISMISSED_KEY = "guideDismissed";
  const FREQUENT_TAG_COUNT = 6;

  let isLoaded = $state(false);
  let text = $state("");
  let templateMessages: Template[] = $state([]);
  let hashtagHistory: string[] = $state([]);
  let attachments: AttachmentItem[] = $state([]);
  let accounts: StoredAccount[] = $state([]);
  let selectedAccountIds: string[] = $state([]);
  let lastPostResults: MultiPostResult[] = $state([]);
  let isSubmitting = $state(false);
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

  let imageInput: HTMLInputElement | null = $state(null);
  let cameraInput: HTMLInputElement | null = $state(null);
  let textareaElement: HTMLTextAreaElement | null = $state(null);
  let cursorStart = 0;
  let cursorEnd = 0;
  let draftTimer: ReturnType<typeof setTimeout> | undefined;

  const postText = $derived(trimPostContent(text));
  const charCount = $derived(countGraphemes(postText));
  const overBy = $derived(charCount - BSKY_MAX_GRAPHEMES);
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
  // The 300-character limit is Bluesky's; a Nostr-only post is not held to it
  const isOverLimit = $derived(hasBlueskyTarget && overBy > 0);
  const canPost = $derived(
    !isSubmitting &&
      selectedAccountIds.length > 0 &&
      (postText.length > 0 || readyAttachments.length > 0) &&
      !isOverLimit &&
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
      localStorage.setItem(DRAFT_KEY, text);
      draftSaved = text.trim().length > 0;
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
    if (!url || url === dismissedCardUrl) {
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

  function removeLinkCard() {
    dismissedCardUrl = firstUrl;
    resetLinkCard();
  }

  async function buildLinkCardInput(): Promise<PostLinkCardInput | null> {
    if (!linkCard || readyAttachments.length > 0 || !hasBlueskyTarget) return null;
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

  async function submitForm(targetIds: string[] = selectedAccountIds) {
    if (isSubmitting) return;
    if (!postText.length && readyAttachments.length === 0) return;
    if (!targetIds.length) {
      setMessage($t("compose.selectAccount"), "warning");
      return;
    }
    if (isOverLimit) {
      setMessage($t("compose.overLimitWarn", { count: overBy }), "warning");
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

    isSubmitting = true;
    $isLoading = true;
    try {
      const hashtags = extractHashtags(postText);
      const images = readyAttachments.flatMap((item): PostImageInput[] =>
        item.processedFile && item.width !== null && item.height !== null
          ? [{ file: item.processedFile, width: item.width, height: item.height, alt: item.alt || "" }]
          : []
      );
      const card = await buildLinkCardInput();
      const results = await publishToAccounts(postText, targetIds, images, card);
      // On a retry, keep the earlier successes on screen and replace only the retried rows
      lastPostResults = mergeResults(lastPostResults, results, targetIds);
      saveHashtagHistory(hashtags);

      const successCount = results.filter((item) => item.success).length;
      if (successCount === results.length) {
        setMessage($t("compose.postSuccess", { success: successCount, total: results.length }), "success");
        text = "";
        dismissedCardUrl = null;
        clearDraft();
        clearAttachments();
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
      const reason = err instanceof Error ? err.message : $t("common.unknownError");
      setMessage($t("compose.postFailed", { reason }), "error");
    } finally {
      isSubmitting = false;
      $isLoading = false;
    }
  }

  function mergeResults(previous: MultiPostResult[], next: MultiPostResult[], targetIds: string[]) {
    const isRetry = previous.some((r) => !r.success && targetIds.includes(r.accountId));
    if (!isRetry) return next;
    return previous.map((r) => next.find((n) => n.accountId === r.accountId) ?? r);
  }

  function retryFailed(accountIds: string[]) {
    void submitForm(accountIds);
  }

  function onComposerKeydown(event: KeyboardEvent) {
    if (event.key === "Enter" && (event.ctrlKey || event.metaKey)) {
      event.preventDefault();
      void submitForm();
    }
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
    void text;
    tick().then(autosize);
  });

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
    saveTemplates([...templateMessages, { key: uuidv4().replace(/-/g, "").substring(0, 16), text: postText }]);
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
    dismissedCardUrl = null;
    clearDraft();
    clearAttachments();
    lastPostResults = [];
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

    const incoming = files.slice(0, Math.max(0, MAX_ATTACHMENTS - attachments.length));
    if (incoming.length < files.length) {
      setMessage($t("compose.imageLimit"), "warning");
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
              status: "error" as const,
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
        if (!result.ok) setMessage(result.error, "error");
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

    {#if lastPostResults.length > 0}
      <PostResultPanel
        results={lastPostResults}
        onDismiss={() => (lastPostResults = [])}
        onRetry={retryFailed}
        retrying={isSubmitting}
      />
    {/if}

    <section class="card composer">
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
        bind:value={text}
        class="composer-input"
        aria-label={$t("compose.placeholder")}
        placeholder={$t("compose.placeholder")}
        rows="4"
        oninput={() => {
          syncCursorFromTextarea();
          saveDraft();
        }}
        onclick={syncCursorFromTextarea}
        onkeyup={syncCursorFromTextarea}
        onselect={syncCursorFromTextarea}
        onkeydown={onComposerKeydown}
      ></textarea>

      {#if attachments.length > 0}
        <AttachmentGrid {attachments} onRemove={removeAttachment} onAltChange={updateAttachmentAlt} />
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

    <div class="action-bar">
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
      <CharRing count={charCount} max={BSKY_MAX_GRAPHEMES} />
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
  .composer-note {
    margin: 0;
    font-size: var(--font-2xs);
    color: var(--muted);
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

  @media (max-width: 767px) {
    .compose {
      min-height: calc(100dvh - 160px);
    }
  }
</style>
