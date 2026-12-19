<script lang="ts">
  import type { LinkCard } from "../lib/compose/linkCard";
  import { t } from "../lib/i18n";
  import Icon from "./Icon.svelte";

  let {
    card,
    loading,
    onRemove,
  }: {
    card: LinkCard | null;
    loading: boolean;
    onRemove: () => void;
  } = $props();

  function domain(uri: string) {
    try {
      return new URL(uri).hostname.replace(/^www\./, "");
    } catch {
      return uri;
    }
  }
</script>

{#if loading}
  <div class="card-preview loading" role="status">
    <Icon name="link" size={16} />
    <span>{$t("linkCard.loading")}</span>
  </div>
{:else if card}
  <div class="card-preview">
    <div class="thumb">
      {#if card.image}
        <img src={card.image} alt="" loading="lazy" />
      {:else}
        <Icon name="link" size={20} />
      {/if}
    </div>
    <div class="meta">
      <span class="domain">{domain(card.uri)}</span>
      <span class="title">{card.title || card.uri}</span>
      <span class="note">{$t("linkCard.willAttach")}</span>
    </div>
    <button type="button" class="remove" onclick={onRemove} aria-label={$t("linkCard.remove")} title={$t("linkCard.remove")}>
      <Icon name="x" size={14} />
    </button>
  </div>
{/if}

<style>
  .card-preview {
    display: flex;
    gap: 10px;
    border: 1px solid var(--border);
    border-radius: var(--radius-sm);
    overflow: hidden;
    position: relative;
    background: var(--panel);
  }
  .card-preview.loading {
    align-items: center;
    padding: 10px 12px;
    color: var(--muted);
    font-size: var(--font-xs);
  }
  .thumb {
    width: 84px;
    min-height: 84px;
    flex-shrink: 0;
    background: var(--panel-soft);
    color: var(--muted);
    display: flex;
    align-items: center;
    justify-content: center;
  }
  .thumb img {
    width: 100%;
    height: 100%;
    object-fit: cover;
  }
  .meta {
    flex: 1;
    min-width: 0;
    padding: 10px 40px 10px 0;
    display: flex;
    flex-direction: column;
    gap: 2px;
  }
  .domain,
  .note {
    font-size: var(--font-2xs);
    color: var(--muted);
  }
  .title {
    font-size: var(--font-sm);
    font-weight: 600;
    line-height: 1.35;
    display: -webkit-box;
    -webkit-line-clamp: 2;
    line-clamp: 2;
    -webkit-box-orient: vertical;
    overflow: hidden;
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
