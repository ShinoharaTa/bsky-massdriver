<script lang="ts">
  import { afterNavigate } from "$app/navigation";
  import { getStoredAccounts, type StoredAccount } from "../lib/script/bsky";
  import { avatars as accountAvatars, loadAvatars } from "../stores/avatars";
  import { accountInitial } from "../lib/script/accounts";
  import { t } from "../lib/i18n";

  let accounts: StoredAccount[] = $state([]);

  function loadAccounts() {
    accounts = getStoredAccounts();
    loadAvatars(accounts);
  }

  afterNavigate(() => {
    loadAccounts();
  });
</script>

<header class="topbar">
  <div class="topbar-brand">
    <img src="/massdriver-icon.svg" width="20" height="20" alt="Mass Driver" />
    <h1>Mass Driver</h1>
  </div>
  <a href="/account" class="avatar-group" aria-label={$t("nav.accountSettings")}>
    {#each accounts as account (account.id)}
      {#if $accountAvatars[account.id]}
        <img
          src={$accountAvatars[account.id] ?? ""}
          alt={account.handle}
          class="topbar-avatar"
        />
      {:else}
        <div class="topbar-avatar-fallback" class:nostr-fb={account.platform === "nostr"} class:masto={account.platform === "mastodon"}>
          {accountInitial(account)}
        </div>
      {/if}
    {/each}
  </a>
</header>

<style>
  .topbar {
    display: none;
    padding: 8px 16px;
    justify-content: space-between;
    align-items: center;
    border-bottom: 1px solid var(--border);
    background: var(--panel);
  }
  .topbar-brand {
    display: flex;
    align-items: center;
    gap: 6px;
  }
  .topbar-brand img {
    border-radius: var(--radius-sm);
  }
  .topbar-brand h1 {
    font-size: var(--font-sm);
    font-weight: 800;
    letter-spacing: -0.5px;
    margin: 0;
  }

  .avatar-group {
    display: flex;
    text-decoration: none;
  }
  .topbar-avatar {
    width: 24px;
    height: 24px;
    border-radius: var(--radius-full);
    object-fit: cover;
    border: 2px solid var(--border-light);
    margin-left: -6px;
    cursor: pointer;
  }
  .topbar-avatar:first-child {
    margin-left: 0;
  }

  .topbar-avatar-fallback {
    width: 24px;
    height: 24px;
    border-radius: var(--radius-full);
    border: 2px solid var(--border-light);
    background: var(--border);
    display: flex;
    align-items: center;
    justify-content: center;
    font-size: 10px;
    font-weight: 700;
    color: var(--muted);
    margin-left: -6px;
    cursor: pointer;
  }
  .topbar-avatar-fallback:first-child {
    margin-left: 0;
  }

  .nostr-fb {
    border-color: var(--nostr-border);
    background: var(--nostr-soft);
    color: var(--nostr-fg);
  }

  @media (max-width: 767px) {
    .topbar { display: flex; }
  }
</style>
