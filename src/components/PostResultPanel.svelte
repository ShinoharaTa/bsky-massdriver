<script lang="ts">
  import type { MultiPostResult } from "../lib/script/bsky";
  import Icon from "./Icon.svelte";
  import { t } from "../lib/i18n";
  import { platformLabel } from "../lib/script/accounts";

  let {
    results,
    onDismiss,
    onRetry,
    onStartOver,
    retrying = false,
  }: {
    results: MultiPostResult[];
    onDismiss: () => void;
    onRetry?: (accountIds: string[]) => void;
    /** Forget the partly posted threads and send the text as a new post */
    onStartOver?: () => void;
    retrying?: boolean;
  } = $props();

  const successCount = $derived(results.filter((r) => r.success).length);
  const failed = $derived(results.filter((r) => !r.success));
  const hasPartial = $derived(failed.some((r) => (r.resume?.posted.length ?? 0) > 0));
  const summary = $derived(
    failed.length === 0
      ? $t("postResult.summaryAll", { count: successCount })
      : successCount === 0
        ? $t("postResult.summaryFailed")
        : $t("postResult.summaryPartial", { success: successCount, failed: failed.length })
  );
</script>

<section class="result card" aria-live="polite">
  <div class="result-head">
    <h2>{summary}</h2>
    <button type="button" class="close" onclick={onDismiss} aria-label={$t("common.close")}>
      <Icon name="x" size={16} />
    </button>
  </div>
  <ul class="rows">
    {#each results as result (result.accountId)}
      <li>
        <span class="status" class:ok={result.success} aria-hidden="true">
          <Icon name={result.success ? "check" : "alert"} size={14} />
        </span>
        <span class="who">
          <span class="handle">
            <span class="platform" class:nostr={result.platform === "nostr"} class:masto={result.platform === "mastodon"}>{platformLabel(result.platform)}</span>
            @{result.handle}
          </span>
          {#if !result.success && result.error}
            <span class="error">{result.error}</span>
          {/if}
        </span>
        {#if result.postUrl}
          <a
            class="open"
            href={result.postUrl}
            target="_blank"
            rel="noreferrer"
            aria-label={$t("postResult.openLabel", { handle: result.handle })}
          >
            {$t("postResult.open")}<Icon name="arrow-up-right" size={12} />
          </a>
        {/if}
      </li>
    {/each}
  </ul>
  {#if failed.length > 0}
    <div class="failure-foot">
      <p>{$t("postResult.keptText")}{#if hasPartial}<br />{$t("postResult.resumeNote")}{/if}</p>
      <div class="foot-actions">
        {#if onRetry}
          <button
            type="button"
            class="retry"
            disabled={retrying}
            onclick={() => onRetry(failed.map((r) => r.accountId))}
          >
            {$t("postResult.retry")}
          </button>
        {/if}
        {#if hasPartial && onStartOver}
          <button type="button" class="start-over" disabled={retrying} onclick={onStartOver}>
            {$t("postResult.startOver")}
          </button>
        {/if}
      </div>
    </div>
  {/if}
</section>

<style>
  .result {
    padding: 10px 14px 8px;
  }
  .result-head {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
  }
  h2 {
    margin: 0;
    font-size: var(--font-base);
    font-weight: 700;
  }
  .close {
    width: 40px;
    height: 40px;
    border-radius: var(--radius-full);
    border: none;
    background: transparent;
    color: var(--text-soft);
    display: flex;
    align-items: center;
    justify-content: center;
    cursor: pointer;
  }
  .rows {
    list-style: none;
    margin: 0;
    padding: 0;
  }
  li {
    display: flex;
    align-items: center;
    gap: 10px;
    padding: 8px 0;
    border-top: 1px solid var(--border);
  }
  .status {
    width: 24px;
    height: 24px;
    border-radius: var(--radius-full);
    display: flex;
    align-items: center;
    justify-content: center;
    background: var(--danger-soft);
    color: var(--danger);
    flex-shrink: 0;
  }
  .status.ok {
    background: var(--success-soft);
    color: var(--success);
  }
  .who {
    flex: 1;
    min-width: 0;
    display: flex;
    flex-direction: column;
    gap: 2px;
  }
  .handle {
    font-size: var(--font-sm);
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .platform {
    display: inline-block;
    font-size: 10px;
    font-weight: 700;
    padding: 1px 6px;
    border-radius: var(--radius-full);
    background: var(--bsky-soft);
    color: var(--bsky-fg);
    margin-right: 4px;
    vertical-align: 1px;
  }
  .platform.nostr {
    background: var(--nostr-soft);
    color: var(--nostr-fg);
  }
  .error {
    font-size: var(--font-2xs);
    color: var(--danger);
    word-break: break-word;
  }
  .open {
    height: 36px;
    padding: 0 14px;
    border-radius: var(--radius-full);
    border: 1px solid var(--border-light);
    color: var(--text);
    font-size: var(--font-xs);
    font-weight: 600;
    text-decoration: none;
    display: flex;
    align-items: center;
    gap: 4px;
    flex-shrink: 0;
  }
  .open:hover {
    border-color: var(--primary);
    color: var(--primary);
  }
  .failure-foot {
    display: flex;
    align-items: center;
    gap: 10px;
    padding: 8px 0 4px;
    border-top: 1px solid var(--border);
  }
  .failure-foot p {
    flex: 1;
    margin: 0;
    font-size: var(--font-2xs);
    color: var(--muted);
  }
  .retry {
    height: 40px;
    padding: 0 14px;
    border-radius: var(--radius-full);
    border: none;
    background: var(--danger-soft);
    color: var(--danger);
    font-size: var(--font-xs);
    font-weight: 700;
    font-family: inherit;
    cursor: pointer;
    flex-shrink: 0;
  }
  .foot-actions {
    display: flex;
    flex-direction: column;
    align-items: stretch;
    gap: 4px;
    flex-shrink: 0;
  }
  .start-over {
    height: 40px;
    padding: 0 8px;
    border: none;
    background: transparent;
    color: var(--text-soft);
    font-size: var(--font-xs);
    font-family: inherit;
    cursor: pointer;
  }
  .start-over:disabled,
  .retry:disabled {
    opacity: 0.5;
  }
</style>
