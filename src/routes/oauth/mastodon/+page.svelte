<script lang="ts">
  import { onMount } from "svelte";
  import { goto } from "$app/navigation";
  import { completeMastodonLogin } from "../../../lib/script/mastodon";
  import { setMessage } from "../../../stores/MassDriver";
  import { t } from "../../../lib/i18n";

  let error = $state("");

  onMount(async () => {
    const params = new URLSearchParams(location.search);
    // Keep the one-time code out of the history and the address bar
    history.replaceState(null, "", location.pathname);
    try {
      await completeMastodonLogin(params);
      setMessage($t("account.mastodonAdded"), "success");
      await goto("/account", { replaceState: true });
    } catch (err) {
      error = err instanceof Error ? err.message : String(err);
    }
  });
</script>

<section class="card callback">
  {#if error}
    <p class="error">{error}</p>
    <a href="/account" class="btn btn-outline">{$t("nav.account")}</a>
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
  }
</style>
