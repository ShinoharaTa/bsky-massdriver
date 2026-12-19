<script lang="ts">
  import { t } from "../lib/i18n";
  import Icon from "./Icon.svelte";

  type Template = { key: string; text: string };
  type Draft = { key: string; text: string; savedAt: number };

  let {
    open,
    templates,
    hashtags,
    canSave,
    drafts,
    onStash,
    onRestore,
    onDeleteDraft,
    onUse,
    onSaveCurrent,
    onDeleteTemplate,
    onDeleteTag,
    onClose,
  }: {
    open: boolean;
    templates: Template[];
    hashtags: string[];
    canSave: boolean;
    drafts: Draft[];
    onStash: () => void;
    onRestore: (key: string) => void;
    onDeleteDraft: (key: string) => void;
    onUse: (text: string) => void;
    onSaveCurrent: () => void;
    onDeleteTemplate: (key: string) => void;
    onDeleteTag: (tag: string) => void;
    onClose: () => void;
  } = $props();

  let dialog: HTMLDialogElement | null = $state(null);
  let tab: "templates" | "tags" | "drafts" = $state("templates");

  $effect(() => {
    if (!dialog) return;
    if (open && !dialog.open) dialog.showModal();
    if (!open && dialog.open) dialog.close();
  });

  function onBackdropClick(event: MouseEvent) {
    if (event.target === dialog) onClose();
  }
</script>

<dialog
  bind:this={dialog}
  class="sheet"
  aria-label={$t("compose.templatesAndTags")}
  onclose={onClose}
  onclick={onBackdropClick}
>
  <div class="sheet-body">
    <div class="handle" aria-hidden="true"></div>
    <div class="sheet-head">
      <div class="tabs" role="tablist">
        <button
          type="button"
          role="tab"
          aria-selected={tab === "templates"}
          class:active={tab === "templates"}
          onclick={() => (tab = "templates")}
        >
          {$t("sheet.templates")} <span class="count">{templates.length}</span>
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={tab === "tags"}
          class:active={tab === "tags"}
          onclick={() => (tab = "tags")}
        >
          {$t("sheet.tags")} <span class="count">{hashtags.length}</span>
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={tab === "drafts"}
          class:active={tab === "drafts"}
          onclick={() => (tab = "drafts")}
        >
          {$t("sheet.drafts")} <span class="count">{drafts.length}</span>
        </button>
      </div>
      <button type="button" class="close" onclick={onClose} aria-label={$t("common.close")}>
        <Icon name="x" size={20} />
      </button>
    </div>

    {#if tab === "templates"}
      <button type="button" class="save" onclick={onSaveCurrent} disabled={!canSave}>
        <Icon name="plus" size={16} />
        {$t("sheet.saveCurrent")}
      </button>
      {#if templates.length === 0}
        <p class="empty">{$t("sheet.emptyTemplates")}</p>
      {:else}
        <ul class="items">
          {#each templates as item (item.key)}
            <li>
              <span class="item-text">{item.text}</span>
              <button type="button" class="use" onclick={() => onUse(item.text)}>{$t("sheet.use")}</button>
              <button
                type="button"
                class="delete"
                onclick={() => onDeleteTemplate(item.key)}
                aria-label={$t("sheet.deleteTemplate")}
                title={$t("sheet.deleteTemplate")}
              >
                <Icon name="trash" size={16} />
              </button>
            </li>
          {/each}
        </ul>
        <p class="hint">{$t("sheet.useHint")}</p>
      {/if}
    {:else if tab === "drafts"}
      <button type="button" class="save" onclick={onStash} disabled={!canSave}>
        <Icon name="plus" size={16} />
        {$t("sheet.stashCurrent")}
      </button>
      {#if drafts.length === 0}
        <p class="empty">{$t("sheet.emptyDrafts")}</p>
      {:else}
        <ul class="items">
          {#each drafts as item (item.key)}
            <li>
              <span class="item-text">{item.text}</span>
              <button type="button" class="use" onclick={() => onRestore(item.key)}>{$t("sheet.restore")}</button>
              <button
                type="button"
                class="delete"
                onclick={() => onDeleteDraft(item.key)}
                aria-label={$t("sheet.deleteDraft")}
                title={$t("sheet.deleteDraft")}
              >
                <Icon name="trash" size={16} />
              </button>
            </li>
          {/each}
        </ul>
        <p class="hint">{$t("sheet.restoreHint")}</p>
      {/if}
    {:else if hashtags.length === 0}
      <p class="empty">{$t("sheet.emptyTags")}</p>
    {:else}
      <ul class="tags">
        {#each hashtags as tag (tag)}
          <li>
            <button type="button" class="tag" onclick={() => onUse(`#${tag} `)}>#{tag}</button>
            <button
              type="button"
              class="tag-delete"
              onclick={() => onDeleteTag(tag)}
              aria-label={$t("sheet.deleteTag", { tag })}
              title={$t("sheet.deleteTag", { tag })}
            >
              <Icon name="x" size={12} />
            </button>
          </li>
        {/each}
      </ul>
    {/if}
  </div>
</dialog>

<style>
  .sheet {
    margin: auto auto 0;
    width: min(560px, 100vw);
    max-width: 100vw;
    max-height: 80dvh;
    padding: 0;
    border: none;
    border-radius: 20px 20px 0 0;
    background: var(--panel);
    color: var(--text);
    box-shadow: var(--shadow-lg);
  }
  .sheet::backdrop {
    background: var(--overlay);
  }
  .sheet-body {
    padding: 8px 16px max(20px, env(safe-area-inset-bottom));
    display: flex;
    flex-direction: column;
    gap: 12px;
  }
  .handle {
    width: 40px;
    height: 4px;
    border-radius: var(--radius-full);
    background: var(--border-light);
    align-self: center;
  }
  .sheet-head {
    display: flex;
    align-items: center;
    justify-content: space-between;
  }
  .tabs {
    display: flex;
    gap: 4px;
    background: var(--panel-soft);
    border-radius: var(--radius-full);
    padding: 3px;
  }
  .tabs button {
    height: 38px;
    padding: 0 12px;
    border-radius: var(--radius-full);
    border: none;
    background: transparent;
    color: var(--muted);
    font-size: var(--font-sm);
    font-family: inherit;
    cursor: pointer;
  }
  .tabs button.active {
    background: var(--panel);
    color: var(--text);
    font-weight: 700;
    box-shadow: var(--shadow-sm);
  }
  .count {
    font-variant-numeric: tabular-nums;
    color: var(--muted);
    font-weight: 400;
  }
  .close,
  .delete {
    width: 44px;
    height: 44px;
    border-radius: var(--radius-full);
    border: none;
    background: transparent;
    color: var(--text-soft);
    display: flex;
    align-items: center;
    justify-content: center;
    cursor: pointer;
    flex-shrink: 0;
  }
  .delete {
    color: var(--muted);
  }
  .save {
    height: 48px;
    border-radius: var(--radius-sm);
    border: 1px dashed var(--border-light);
    background: transparent;
    color: var(--primary);
    font-size: var(--font-sm);
    font-weight: 700;
    font-family: inherit;
    display: flex;
    align-items: center;
    justify-content: center;
    gap: 6px;
    cursor: pointer;
  }
  .save:disabled {
    opacity: 0.5;
    cursor: default;
  }
  .items {
    list-style: none;
    margin: 0;
    padding: 0;
    overflow-y: auto;
  }
  .items li {
    display: flex;
    align-items: center;
    gap: 8px;
    padding: 8px 0;
    border-bottom: 1px solid var(--border);
  }
  .items li:last-child {
    border-bottom: none;
  }
  .item-text {
    flex: 1;
    min-width: 0;
    font-size: var(--font-sm);
    line-height: 1.45;
    white-space: pre-wrap;
    word-break: break-word;
    display: -webkit-box;
    -webkit-line-clamp: 3;
    line-clamp: 3;
    -webkit-box-orient: vertical;
    overflow: hidden;
  }
  .use {
    height: 36px;
    padding: 0 14px;
    border-radius: var(--radius-full);
    border: 1px solid var(--border-light);
    background: var(--panel);
    color: var(--text);
    font-size: var(--font-xs);
    font-weight: 600;
    font-family: inherit;
    cursor: pointer;
    flex-shrink: 0;
  }
  .hint,
  .empty {
    margin: 0;
    font-size: var(--font-2xs);
    color: var(--muted);
    line-height: 1.6;
  }
  .empty {
    padding: 16px 0;
    font-size: var(--font-sm);
  }
  .tags {
    list-style: none;
    margin: 0;
    padding: 0;
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
    overflow-y: auto;
  }
  .tags li {
    display: flex;
    align-items: center;
    border: 1px solid var(--primary-border);
    background: var(--primary-soft);
    border-radius: var(--radius-full);
  }
  .tag,
  .tag-delete {
    border: none;
    background: transparent;
    color: var(--primary);
    font-family: inherit;
    cursor: pointer;
  }
  .tag {
    padding: 8px 4px 8px 12px;
    font-size: var(--font-sm);
  }
  .tag-delete {
    width: 32px;
    height: 36px;
    display: flex;
    align-items: center;
    justify-content: center;
    color: var(--muted);
  }
</style>
