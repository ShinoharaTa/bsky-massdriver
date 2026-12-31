<script lang="ts">
  import { startMastodonLogin } from "../lib/script/mastodon";
  import { describeError } from "../lib/script/errors";
  import { isLoading } from "../stores/MassDriver";
  import { t } from "../lib/i18n";

  let instance = $state("");
  let error = $state("");

  async function submit(event: SubmitEvent) {
    event.preventDefault();
    if (!instance.trim()) return;
    try {
      $isLoading = true;
      error = "";
      await startMastodonLogin(instance);
    } catch (err) {
      error = describeError(err);
      $isLoading = false;
    }
  }
</script>

<!-- Coming back from the server's page with the browser's back button must not leave the overlay on -->
<svelte:window onpageshow={(event) => event.persisted && ($isLoading = false)} />

<form onsubmit={submit}>
  <label for="instance">{$t("account.mastodonInstance")}</label>
  <input
    class="form-input"
    id="instance"
    type="text"
    inputmode="url"
    autocomplete="off"
    autocapitalize="off"
    bind:value={instance}
    placeholder="mastodon.social"
    required
  />
  <p class="hint">{$t("account.mastodonHint")}</p>
  {#if error}
    <p class="error" role="alert">{error}</p>
  {/if}
  <div class="actions">
    <a href="/information">{$t("common.howToUse")}</a>
    <button type="submit" class="btn btn-primary">{$t("account.mastodonLogin")}</button>
  </div>
</form>

<style>
  label {
    display: block;
    font-size: var(--font-xs);
    color: var(--muted);
    text-transform: uppercase;
    letter-spacing: 0.5px;
    margin-bottom: 6px;
  }
  .hint {
    margin: 6px 0 0;
    font-size: var(--font-xs);
    color: var(--muted);
    line-height: 1.5;
  }
  .error {
    margin: 10px 0 0;
    font-size: var(--font-sm);
    color: var(--danger);
    overflow-wrap: anywhere;
  }
  .actions {
    margin-top: 18px;
    display: flex;
    justify-content: space-between;
    align-items: center;
    gap: 12px;
  }
  .actions a {
    color: var(--muted);
    font-size: var(--font-sm);
    text-decoration: none;
  }
  .actions a:hover {
    color: var(--primary);
  }
</style>
