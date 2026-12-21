import { writable } from "svelte/store";
import { getProfileForAccount, type StoredAccount } from "../lib/script/bsky";

// Avatar URLs by account id, shared by the top bar, the sidebar and the compose screen,
// so each profile is fetched once per page load instead of once per component.
export const avatars = writable<Record<string, string | null>>({});

const requested = new Set<string>();

export function loadAvatars(accounts: StoredAccount[]) {
  for (const account of accounts) {
    if (requested.has(account.id)) continue;
    requested.add(account.id);
    getProfileForAccount(account.id)
      .then((profile) => avatars.update((map) => ({ ...map, [account.id]: profile?.avatar ?? null })))
      .catch(() => avatars.update((map) => ({ ...map, [account.id]: null })));
  }
}
