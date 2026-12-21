<script lang="ts">
  import type { QuotePreview } from "../lib/script/bsky";
  import { t } from "../lib/i18n";
  import Icon from "./Icon.svelte";

  let {
    quote,
    loading,
    onRemove,
  }: {
    quote: QuotePreview | null;
    loading: boolean;
    onRemove: () => void;
  } = $props();
</script>

{#if loading}
  <div class="quote loading" role="status">
    <Icon name="repeat" size={16} />
    <span>{$t("quote.loading")}</span>
  </div>
{:else if quote}
  <div class="quote">
    <div class="quote-head">
      {#if quote.avatar}
        <img src={quote.avatar} alt="" class="avatar" />
      {/if}
      <span class="name">{quote.authorName || quote.authorHandle}</span>
      <span class="handle">@{quote.authorHandle}</span>
    </div>
    <p class="text">{quote.text}</p>
    <span class="note">{$t("quote.willQuote")}</span>
    <button type="button" class="remove" onclick={onRemove} aria-label={$t("quote.remove")} title={$t("quote.remove")}>
      <Icon name="x" size={14} />
    </button>
  </div>
{/if}

<style>
  .quote {
    position: relative;
    border: 1px solid var(--border);
    border-radius: var(--radius-sm);
    padding: 10px 44px 10px 12px;
    display: flex;
    flex-direction: column;
    gap: 4px;
  }
  .quote.loading {
    flex-direction: row;
    align-items: center;
    gap: 8px;
    color: var(--muted);
    font-size: var(--font-xs);
  }
  .quote-head {
    display: flex;
    align-items: center;
    gap: 6px;
    min-width: 0;
    font-size: var(--font-xs);
  }
  .avatar {
    width: 20px;
    height: 20px;
    border-radius: var(--radius-full);
    object-fit: cover;
  }
  .name {
    font-weight: 700;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }
  .handle {
    color: var(--muted);
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }
  .text {
    margin: 0;
    font-size: var(--font-sm);
    line-height: 1.5;
    white-space: pre-wrap;
    word-break: break-word;
    display: -webkit-box;
    -webkit-line-clamp: 4;
    line-clamp: 4;
    -webkit-box-orient: vertical;
    overflow: hidden;
  }
  .note {
    font-size: var(--font-2xs);
    color: var(--muted);
  }
  .remove {
    position: absolute;
    top: 4px;
    right: 4px;
    width: 36px;
    height: 36px;
    border-radius: var(--radius-full);
    border: none;
    background: var(--panel-soft);
    color: var(--text-soft);
    display: flex;
    align-items: center;
    justify-content: center;
    cursor: pointer;
  }
</style>
