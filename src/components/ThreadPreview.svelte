<script lang="ts">
  import { countGraphemes } from "../lib/compose/text";
  import { t } from "../lib/i18n";
  import Icon from "./Icon.svelte";

  let { items, extraImagePosts = 0 }: { items: string[]; extraImagePosts?: number } = $props();
  const total = $derived(items.length + Math.max(0, extraImagePosts));
  let open = $state(false);
</script>

<div class="thread">
  <button type="button" class="summary" aria-expanded={open} onclick={() => (open = !open)}>
    <Icon name="list" size={16} />
    <span class="label">{$t("thread.summary", { count: total })}</span>
    <span class="toggle">{open ? $t("thread.hide") : $t("thread.show")}</span>
  </button>
  {#if open}
    <ol class="items">
      {#each items as item, index (index)}
        <li>
          <span class="no">{index + 1}/{total}</span>
          <span class="body">{item}</span>
          <span class="count">{countGraphemes(item)}</span>
        </li>
      {/each}
      {#each [...Array(Math.max(0, extraImagePosts)).keys()] as extra (extra)}
        <li>
          <span class="no">{items.length + extra + 1}/{total}</span>
          <span class="body muted">{$t("thread.imagesOnly")}</span>
        </li>
      {/each}
    </ol>
  {/if}
  <p class="hint">{$t("thread.hint")}</p>
</div>

<style>
  .thread {
    border: 1px dashed var(--primary-border);
    background: var(--primary-soft);
    border-radius: var(--radius-sm);
    padding: 4px 10px 8px;
  }
  .summary {
    width: 100%;
    min-height: 40px;
    display: flex;
    align-items: center;
    gap: 8px;
    border: none;
    background: transparent;
    color: var(--primary);
    font-family: inherit;
    font-size: var(--font-sm);
    font-weight: 700;
    padding: 0;
    cursor: pointer;
    text-align: left;
  }
  .label {
    flex: 1;
  }
  .toggle {
    font-weight: 400;
    font-size: var(--font-2xs);
  }
  .items {
    list-style: none;
    margin: 4px 0;
    padding: 0;
    display: flex;
    flex-direction: column;
    gap: 6px;
  }
  .items li {
    display: flex;
    gap: 8px;
    background: var(--panel);
    border-radius: 8px;
    padding: 8px;
    font-size: var(--font-xs);
  }
  .no,
  .count {
    color: var(--muted);
    font-variant-numeric: tabular-nums;
    flex-shrink: 0;
  }
  .body {
    flex: 1;
    min-width: 0;
    white-space: pre-wrap;
    word-break: break-word;
    display: -webkit-box;
    -webkit-line-clamp: 3;
    line-clamp: 3;
    -webkit-box-orient: vertical;
    overflow: hidden;
  }
  .muted {
    color: var(--muted);
  }
  .hint {
    margin: 0;
    font-size: var(--font-2xs);
    color: var(--muted);
  }
</style>
