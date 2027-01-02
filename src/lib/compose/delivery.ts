// What happened to the post being written, across several attempts at sending it. Kept apart from the
// result panel, so closing the panel or changing screens doesn't forget what is already public.

import type { ThreadProgress } from "./progress";

export type DeliverySession = {
  /** Text and images of the last attempt */
  contentKey: string;
  /** Accounts that have the whole post */
  delivered: string[];
  /** Accounts that don't, and how far each one got (nothing posted: `posted` is empty) */
  failed: Record<string, ThreadProgress>;
};

export type SendPlan =
  | {
      kind: "send";
      accountIds: string[];
      resume: Record<string, ThreadProgress>;
      /** Another attempt at the same post, as opposed to a new one */
      continues: boolean;
    }
  /** The part that is already public was edited: sending would post it twice or leave a broken thread */
  | { kind: "changed"; accountIds: string[] }
  | { kind: "delivered" };

/**
 * Decides who gets what when the user sends, whichever button or shortcut was used.
 * `isUnchanged` tells whether the current content still starts with what an account already posted.
 */
export async function planSend(
  session: DeliverySession | null,
  accountIds: string[],
  contentKey: string,
  isUnchanged: (accountId: string, progress: ThreadProgress) => Promise<boolean>,
  /** The user asked to retry, so the content belongs to the same post even if it was edited */
  retry = false
): Promise<SendPlan> {
  const fresh: SendPlan = { kind: "send", accountIds, resume: {}, continues: false };
  if (!session) return fresh;

  const started = accountIds.filter((id) => session.failed[id]?.posted.length > 0);
  if (!retry && started.length === 0 && contentKey !== session.contentKey) return fresh;

  const unchanged = await Promise.all(started.map((id) => isUnchanged(id, session.failed[id])));
  const changed = started.filter((_, index) => !unchanged[index]);
  if (changed.length > 0) return { kind: "changed", accountIds: changed };

  const targets = accountIds.filter((id) => !session.delivered.includes(id));
  if (targets.length === 0 && accountIds.length > 0) return { kind: "delivered" };
  return { kind: "send", accountIds: targets, resume: session.failed, continues: true };
}

/** The session after an attempt; null once there is nothing left to send */
export function recordResults(
  session: DeliverySession | null,
  contentKey: string,
  results: { accountId: string; success: boolean; resume?: ThreadProgress }[],
  continues: boolean
): DeliverySession | null {
  // A new post that reached everyone replaces the text an older thread would have needed to go on
  if (!continues && results.every((result) => result.success)) return null;

  const earlier = Object.entries(session?.failed ?? {});
  const delivered = new Set(continues ? session?.delivered : []);
  // For a new post, only threads that are partly public still matter
  const failed = Object.fromEntries(continues ? earlier : earlier.filter(([, progress]) => progress.posted.length > 0));
  for (const { accountId, success, resume } of results) {
    if (success) {
      delivered.add(accountId);
      delete failed[accountId];
    } else {
      failed[accountId] = resume ?? { posted: [] };
    }
  }
  return Object.keys(failed).length > 0 ? { contentKey, delivered: [...delivered], failed } : null;
}
