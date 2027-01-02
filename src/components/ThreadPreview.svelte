<script lang="ts">
  import { countGraphemes } from "../lib/compose/text";
  import { t } from "../lib/i18n";
  import type { ThreadPlan } from "../lib/compose/thread";
  import Icon from "./Icon.svelte";

  let {
    plans,
    named = false,
    manualBreaks = true,
  }: {
    /** The targets whose post becomes a thread */
    plans: ThreadPlan[];
    /** Say which target each count is for (when other targets differ) */
    named?: boolean;
    /** Whether "---" lines split the text for any of the targets */
    manualBreaks?: boolean;
  } = $props();
  let open = $state(false);

  const summary = $derived(
    named
      ? $t("thread.summaryPer", {
          targets: plans
            .map((plan) => $t("thread.targetCount", { name: plan.name, count: plan.items.length }))
            .join($t("compose.listSeparator")),
        })
      : $t("thread.summary", { count: plans[0]?.items.length ?? 0 })
  );
</script>

<div class="thread">
  <button type="button" class="summary" aria-expanded={open} onclick={() => (open = !open)}>
    <Icon name="list" size={16} />
    <span class="label">{summary}</span>
    <span class="toggle">{open ? $t("thread.hide") : $t("thread.show")}</span>
  </button>
  {#if open}
    {#each plans as plan (plan.name)}
      {#if named}<p class="target">{plan.name}</p>{/if}
      <ol class="items">
        {#each plan.items as item, index (index)}
          <li>
            <span class="no">{index + 1}/{plan.items.length}</span>
            {#if item}
              <span class="body">{item}</span>
              <span class="count">{countGraphemes(item)}</span>
            {:else}
              <span class="body muted">{$t("thread.imagesOnly")}</span>
            {/if}
          </li>
        {/each}
      </ol>
    {/each}
  {/if}
  {#if manualBreaks}<p class="hint">{$t("thread.hint")}</p>{/if}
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
    min-width: 0;
    overflow-wrap: anywhere;
  }
  .target {
    margin: 6px 0 0;
    font-size: var(--font-2xs);
    font-weight: 700;
    color: var(--muted);
  }
  .toggle {
    flex-shrink: 0;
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
