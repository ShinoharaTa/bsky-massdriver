<script lang="ts">
  import type { AttachmentItem } from "../lib/compose/attachments";
  import { t } from "../lib/i18n";
  import Icon from "./Icon.svelte";

  let {
    attachments,
    onRemove,
    onAltChange,
  }: {
    attachments: AttachmentItem[];
    onRemove: (id: string) => void;
    onAltChange: (id: string, value: string) => void;
  } = $props();

  let editingId: string | null = $state(null);
  const editingIndex = $derived(attachments.findIndex((item) => item.id === editingId));
  const editing = $derived(editingIndex >= 0 ? attachments[editingIndex] : null);
</script>

<div class="grid" style="--cols: {Math.min(attachments.length, 4)}; --cols-narrow: {Math.min(attachments.length, 3)}">
  {#each attachments as attachment, index (attachment.id)}
    <div class="tile" class:error={attachment.status === "error"} class:single={attachments.length === 1}>
      <img src={attachment.previewUrl} alt={attachment.alt || attachment.originalFile.name} />
      {#if attachment.status === "processing"}
        <span class="state" role="status">{$t("compose.processing")}</span>
      {:else}
        <button
          type="button"
          class="remove"
          onclick={() => onRemove(attachment.id)}
          aria-label={$t("compose.removeImageN", { n: index + 1 })}
          title={$t("compose.removeImageN", { n: index + 1 })}
        >
          <Icon name="x" size={14} />
        </button>
      {/if}
      {#if attachment.status === "ready"}
        <button
          type="button"
          class="alt"
          class:done={attachment.alt.trim().length > 0}
          aria-label={$t("compose.editAltN", { n: index + 1 })}
          aria-expanded={editingId === attachment.id}
          onclick={() => (editingId = editingId === attachment.id ? null : attachment.id)}
        >
          {#if attachment.alt.trim()}<Icon name="check" size={11} />{/if}
          ALT
        </button>
      {/if}
    </div>
  {/each}
</div>

{#each attachments as attachment (attachment.id)}
  {#if attachment.status === "error"}
    <p class="error-text" role="alert">{attachment.errorMessage}</p>
  {/if}
{/each}

{#if editing}
  <div class="alt-editor">
    <label for="alt-{editing.id}">{$t("compose.altLabel", { n: editingIndex + 1 })}</label>
    <div class="alt-row">
      <!-- svelte-ignore a11y_autofocus -->
      <input
        id="alt-{editing.id}"
        class="form-input"
        type="text"
        autofocus
        value={editing.alt}
        oninput={(e) => onAltChange(editing.id, (e.target as HTMLInputElement).value)}
        onkeydown={(e) => {
          if (e.key === "Enter") editingId = null;
        }}
      />
      <button type="button" class="btn btn-outline btn-sm" onclick={() => (editingId = null)}>
        {$t("compose.altDone")}
      </button>
    </div>
  </div>
{/if}

<style>
  .grid {
    display: grid;
    grid-template-columns: repeat(var(--cols), minmax(0, 1fr));
    gap: 8px;
  }
  /* Four in a row leave no room for both buttons on a phone */
  @media (max-width: 479px) {
    .grid {
      grid-template-columns: repeat(var(--cols-narrow), minmax(0, 1fr));
    }
  }
  .tile {
    position: relative;
    aspect-ratio: 1 / 1;
    border-radius: var(--radius-sm);
    overflow: hidden;
    background: var(--panel-soft);
    border: 1px solid var(--border);
  }
  .tile.single {
    aspect-ratio: 16 / 10;
  }
  .tile.error {
    border-color: var(--danger);
  }
  .tile img {
    width: 100%;
    height: 100%;
    object-fit: cover;
    display: block;
  }
  .state {
    position: absolute;
    inset: 0;
    display: flex;
    align-items: center;
    justify-content: center;
    background: var(--overlay);
    color: #fff;
    font-size: var(--font-2xs);
  }
  .remove,
  .alt {
    position: absolute;
    border: none;
    background: rgba(15, 23, 42, 0.72);
    color: #fff;
    cursor: pointer;
    font-family: inherit;
    display: flex;
    align-items: center;
    justify-content: center;
  }
  .remove {
    top: 4px;
    right: 4px;
    width: 32px;
    height: 32px;
    border-radius: var(--radius-full);
  }
  .alt {
    left: 4px;
    bottom: 4px;
    height: 28px;
    padding: 0 9px;
    gap: 3px;
    border-radius: var(--radius-full);
    font-size: 11px;
    font-weight: 700;
  }
  .alt.done {
    background: #ffffff;
    color: #14532d;
  }
  .error-text {
    margin: 0;
    font-size: var(--font-2xs);
    color: var(--danger);
  }
  .alt-editor {
    display: flex;
    flex-direction: column;
    gap: 6px;
  }
  .alt-editor label {
    font-size: var(--font-2xs);
    color: var(--muted);
    font-weight: 600;
  }
  .alt-row {
    display: flex;
    gap: 8px;
  }
</style>
