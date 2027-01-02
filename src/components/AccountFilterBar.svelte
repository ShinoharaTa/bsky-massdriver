<script lang="ts">
  import type { StoredAccount } from "../lib/script/bsky";
  import Icon from "./Icon.svelte";
  import { platformLabel } from "../lib/script/accounts";
  import { t } from "../lib/i18n";

  let {
    accounts,
    selectedAccountIds,
    toggleAccount,
    label,
  }: {
    accounts: StoredAccount[];
    selectedAccountIds: string[];
    toggleAccount: (accountId: string) => void;
    label?: string;
  } = $props();

  function platformText(account: StoredAccount): string {
    return platformLabel(account.platform);
  }
</script>

<div class="section-title">
  <span>{label ?? $t("accountFilter.label")}</span>
  <span class="badge">{selectedAccountIds.length}/{accounts.length}</span>
</div>

<div class="account-filter-bar">
  {#each accounts as account (account.id)}
    <button
      class="account-chip"
      class:selected={selectedAccountIds.includes(account.id)}
      onclick={() => toggleAccount(account.id)}
    >
      <span class="check">{#if selectedAccountIds.includes(account.id)}<Icon name="check" size={10} />{/if}</span>
      <span class="platform-tag" class:nostr={account.platform === "nostr"} class:masto={account.platform === "mastodon"}>{platformText(account)}</span>
      <span class="chip-handle">@{account.handle}</span>
    </button>
  {/each}
</div>

<style>
  .account-filter-bar {
    display: flex;
    flex-wrap: wrap;
    gap: 6px;
    padding: 4px 0 6px;
  }

  .account-chip {
    display: inline-flex;
    align-items: center;
    gap: 5px;
    padding: 3px 10px 3px 5px;
    border: 1px solid var(--border);
    border-radius: var(--radius-full);
    background: var(--panel-soft);
    cursor: pointer;
    font-size: var(--font-sm);
    color: var(--muted);
    user-select: none;
    font-family: inherit;
  }

  .account-chip.selected {
    border-color: var(--primary);
    color: var(--text);
    background: color-mix(in srgb, var(--primary) 20%, var(--panel) 80%);
  }

  .check {
    width: 16px;
    height: 16px;
    border-radius: var(--radius-full);
    display: inline-flex;
    align-items: center;
    justify-content: center;
    font-size: var(--font-2xs);
    background: rgba(148, 163, 184, 0.16);
    color: transparent;
  }

  .account-chip.selected .check {
    background: var(--primary);
    color: var(--panel);
    font-weight: 700;
  }

  .platform-tag {
    font-size: 9px;
    font-weight: 700;
    text-transform: uppercase;
    letter-spacing: 0.3px;
    padding: 1px 4px;
    border-radius: 3px;
    background: var(--bsky-soft);
    color: var(--bsky-fg);
    line-height: 1.3;
  }

  .platform-tag.nostr {
    background: var(--nostr-soft);
    color: var(--nostr-fg);
  }

  .chip-handle {
    font-size: var(--font-sm);
  }
</style>
