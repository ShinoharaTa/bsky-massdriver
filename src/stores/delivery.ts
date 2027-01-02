import { writable } from "svelte/store";
import type { DeliverySession } from "../lib/compose/delivery";
import type { MultiPostResult } from "../lib/script/bsky";

// Lives outside the compose screen, so it survives a visit to another screen (the draft text does too)
export const delivery = writable<{ session: DeliverySession | null; results: MultiPostResult[] }>({
  session: null,
  results: [],
});
