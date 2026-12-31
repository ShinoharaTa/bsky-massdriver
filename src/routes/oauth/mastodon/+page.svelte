<script lang="ts">
  import { onMount } from "svelte";
  import { goto } from "$app/navigation";
  import { completeMastodonLogin } from "../../../lib/script/mastodon";
  import { ACTIVITYPUB_TAB, getStoredAccounts } from "../../../lib/script/accounts";
  import { describeError } from "../../../lib/script/errors";
  import { setMessage } from "../../../stores/MassDriver";
  import { t } from "../../../lib/i18n";

  let error = $state("");
  let retryHref = $state("/account");

  onMount(async () => {
    const params = new URLSearchParams(location.search);
    // Keep the one-time code out of the history and the address bar
    history.replaceState(null, "", location.pathname);
    try {
      await completeMastodonLogin(params);
      setMessage($t("account.mastodonAdded"), "success");
      // The first account goes straight to the compose screen, like the other services do
      await goto(getStoredAccounts().length > 1 ? "/account" : "/", { replaceState: true });
    } catch (err) {
      // Without any account, /account only leads to /login
      retryHref = `${getStoredAccounts().length > 0 ? "/account" : "/login"}?tab=${ACTIVITYPUB_TAB}`;
      error = describeError(err);
    }
  });
</script>

<section class="card callback">
  {#if error}
    <p class="error">{error}</p>
    <a href={retryHref} class="btn btn-outline">{$t("error.mastodon.retryLogin")}</a>
  {:else}
    <p role="status">{$t("account.mastodonCompleting")}</p>
  {/if}
</section>

<style>
  .callback {
    margin-top: 24px;
    display: flex;
    flex-direction: column;
    gap: 12px;
    align-items: flex-start;
  }
  .error {
    margin: 0;
    color: var(--danger);
    overflow-wrap: anywhere;
  }
</style>
