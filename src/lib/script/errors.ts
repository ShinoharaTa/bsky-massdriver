import { translate } from "../i18n";

// What browsers say when a request never got an answer: Chrome, Firefox, Safari, Node.
// The Bluesky client keeps the same text in its own error type, so match the text, not the type.
const NETWORK_ERROR = /failed to fetch|networkerror when attempting|load failed|fetch failed/i;

export function isNetworkError(error: unknown): boolean {
  return error instanceof Error && NETWORK_ERROR.test(error.message);
}

/** An error as text for the screen, in the current language where we know what happened */
export function describeError(error: unknown): string {
  if (isNetworkError(error)) return translate("error.network");
  if (error instanceof Error && error.message) return error.message;
  return translate("common.unknownError");
}
