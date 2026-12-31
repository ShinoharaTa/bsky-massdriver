<script lang="ts">
  import type { StoredAccount } from "../lib/script/bsky";
  import { avatars } from "../stores/avatars";
  import { t } from "../lib/i18n";
  import Icon from "./Icon.svelte";
  import { accountInitial, platformName } from "../lib/script/accounts";

  let {
    accounts,
    selectedAccountIds,
    toggleAccount,
    status = "",
  }: {
    accounts: StoredAccount[];
    selectedAccountIds: string[];
    toggleAccount: (accountId: string) => void;
    status?: string;
  } = $props();

  // Handles are only in a tooltip otherwise, which a phone never shows
  const selectedNames = $derived(
    accounts.filter((account) => selectedAccountIds.includes(account.id)).map((account) => `@${account.handle}`)
  );
</script>

<section aria-label={$t("compose.target")}>
  <div class="picker">
    <span class="picker-label">
      {$t("compose.targetCount", { selected: selectedAccountIds.length, total: accounts.length })}
    </span>
    <div class="picker-list">
      {#each accounts as account (account.id)}
        {@const selected = selectedAccountIds.includes(account.id)}
        <button
          type="button"
          class="picker-avatar"
          class:selected
          aria-pressed={selected}
          aria-label={`${$t("compose.toggleAccount", { handle: account.handle })} (${platformName(account.platform)})`}
          title={`@${account.handle}`}
          onclick={() => toggleAccount(account.id)}
        >
          {#if $avatars[account.id]}
            <img src={$avatars[account.id]} alt="" />
          {:else}
            <span class="fallback" class:nostr={account.platform === "nostr"} class:masto={account.platform === "mastodon"}>{accountInitial(account)}</span>
          {/if}
          <span class="service {account.platform}" class:masto={account.platform === "mastodon"} aria-hidden="true">{platformName(account.platform)[0]}</span>
          {#if selected}
            <span class="check" aria-hidden="true"><Icon name="check" size={9} /></span>
          {/if}
        </button>
      {/each}
      <a href="/account" class="picker-add" aria-label={$t("common.addAccount")} title={$t("common.addAccount")}>
        <Icon name="plus" size={16} />
      </a>
    </div>
  </div>
  {#if selectedNames.length > 0 || status}
    <div class="picker-foot">
      <span class="picker-names">{selectedNames.join(" ")}</span>
      {#if status}
        <span class="picker-status">{status}</span>
      {/if}
    </div>
  {/if}
</section>

<style>
  .picker {
    display: flex;
    align-items: center;
    gap: 10px;
    padding: 2px 4px;
    min-width: 0;
  }
  .picker-label {
    font-size: var(--font-2xs);
    font-weight: 600;
    color: var(--muted);
    white-space: nowrap;
  }
  .picker-list {
    display: flex;
    gap: 8px;
    overflow-x: auto;
    padding: 4px;
    min-width: 0;
    scrollbar-width: none;
  }
  .picker-avatar,
  .picker-add {
    width: 44px;
    height: 44px;
    flex-shrink: 0;
    border-radius: var(--radius-full);
    position: relative;
    display: flex;
    align-items: center;
    justify-content: center;
  }
  .picker-avatar {
    border: 2px solid var(--border);
    background: var(--panel);
    padding: 2px;
    cursor: pointer;
    opacity: 0.55;
    transition: opacity 0.15s, border-color 0.15s;
  }
  .picker-avatar.selected {
    border-color: var(--primary);
    opacity: 1;
  }
  .picker-avatar img,
  .fallback {
    width: 100%;
    height: 100%;
    border-radius: var(--radius-full);
    object-fit: cover;
  }
  .fallback {
    display: flex;
    align-items: center;
    justify-content: center;
    background: var(--bsky-soft);
    color: var(--bsky-fg);
    font-size: var(--font-xs);
    font-weight: 700;
  }
  .fallback.nostr {
    background: var(--nostr-soft);
    color: var(--nostr-fg);
  }
  .check {
    position: absolute;
    right: -3px;
    bottom: -3px;
    width: 18px;
    height: 18px;
    border-radius: var(--radius-full);
    background: var(--primary);
    color: var(--primary-contrast);
    border: 2px solid var(--bg);
    display: flex;
    align-items: center;
    justify-content: center;
  }
  .service {
    position: absolute;
    left: -3px;
    top: -3px;
    width: 18px;
    height: 18px;
    border-radius: var(--radius-full);
    border: 2px solid var(--bg);
    background: var(--bsky-soft);
    color: var(--bsky-fg);
    font-size: 9px;
    font-weight: 700;
    line-height: 1;
    display: flex;
    align-items: center;
    justify-content: center;
  }
  .service.nostr {
    background: var(--nostr-soft);
    color: var(--nostr-fg);
  }
  .picker-foot {
    display: flex;
    gap: 10px;
    padding: 0 4px;
  }
  .picker-names {
    min-width: 0;
    font-size: var(--font-2xs);
    color: var(--muted);
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .picker-add {
    border: 1px dashed var(--border-light);
    color: var(--muted);
    text-decoration: none;
  }
  .picker-add:hover {
    border-color: var(--primary);
    color: var(--primary);
  }
  .picker-status {
    margin-left: auto;
    font-size: var(--font-2xs);
    color: var(--muted);
    white-space: nowrap;
  }
</style>
