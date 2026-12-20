import type { ChangeToPush, DeletePageChange } from "@cosense/types/websocket";
import { makeChanges } from "./makeChanges.ts";
import type { BaseLine, Page } from "@cosense/types/rest";
import { push, type PushError, type PushOptions } from "./push.ts";
import { suggestUnDupTitle } from "./suggestUnDupTitle.ts";
import type { Result } from "option-t/plain_result";
import type { Socket } from "socket.io-client";
import { pinNumber } from "./pin.ts";

export type PatchMetadata = Page & {
  /** Number of retry attempts for page modification
   *
   * Starts at `0` for the first attempt and increments with each retry.
   * This helps track and handle concurrent modification conflicts.
   */
  attempts: number;
};

/**
 * Function used in {@linkcode patch} to generate a patch from the current page state
 *
 * This function is used to generate a patch from the current page state.
 * It receives the current page lines and metadata and returns the new page content.
 * The function can be synchronous or asynchronous.
 *
 * @param lines - Current page lines
 * @param metadata - Current page metadata
 * @returns one of the following or a {@linkcode Promise} resolving to one:
 * - `NewPageContent["lines"]`: New page lines
 * - `NewPageContent`: New page content with optional pinning operation
 * - `[]`: Delete the page
 * - `undefined`: Abort modification
 */
export type MakePatchFn = (
  lines: BaseLine[],
  metadata: PatchMetadata,
) =>
  | NewPageContent["lines"]
  | NewPageContent
  | undefined
  | Promise<NewPageContent["lines"] | NewPageContent | undefined>;

export interface NewPageContent {
  /** New page lines */
  lines: (string | { text: string })[];

  /** Whether to pin the page */
  pin?: boolean;
}

export type PatchOptions = PushOptions;

/** Modify an entire Scrapbox page by computing and sending only the differences
 *
 * This function handles the entire page modification process:
 * 1. Fetches current page content
 * 2. Applies user-provided update function
 * 3. Computes minimal changes needed
 * 4. Handles errors (e.g., duplicate titles)
 * 5. Retries on conflicts
 *
 * This function also can pin/unpin pages by setting the `pin` property in the return of `update`.
 *
 * @param project Project ID containing the target page
 * @param title Title of the page to modify
 * @param update Function to generate new content
 * @param options Optional WebSocket configuration
 *
 * Special cases:
 * - If `update` returns `undefined`: Operation is cancelled
 * - If `update` returns `[]`: Page is deleted
 * - On duplicate title: Automatically suggests non-conflicting title
 */
type LineInput = (string | { text: string })[];

const makePatchChanges = (
  page: Page & { userId: string },
  newLines: LineInput,
  pin: boolean | undefined,
): ChangeToPush[] => {
  // makeChanges always emits a title change for a non-persistent page, so do
  // not skip it when only metadata such as `pin` changes.
  const changes = page.lines === newLines && page.persistent
    ? []
    : [...makeChanges(page, newLines, page.userId)];
  if (
    pin !== undefined && ((pin && page.pin === 0) || (!pin && page.pin > 0))
  ) {
    changes.push({ pin: pin ? pinNumber() : 0 });
  }
  return changes;
};

const previousTitleOf = (
  changes: (ChangeToPush | DeletePageChange)[],
  fallback: string,
): string =>
  changes.reduce<string | undefined>(
    (found, change) =>
      "title" in change && typeof change.title === "string"
        ? change.title
        : found,
    undefined,
  ) ?? fallback;

export const patch = (
  project: string,
  title: string,
  update: MakePatchFn,
  options?: PatchOptions,
): Promise<Result<string, PushError | Socket.DisconnectReason>> => {
  // Content proposed on the previous attempt, kept so a DuplicateTitleError
  // can regenerate changes with a renamed first line.
  let lastAttempt:
    | { newLines: LineInput; pin: boolean | undefined }
    | undefined;

  return push(
    project,
    title,
    async (page, attempts, prev, reason) => {
      if (reason === "DuplicateTitleError") {
        // Derive the next candidate from the title that conflicted last time.
        // Using the original title here would resend the same candidate forever.
        const previousTitle = previousTitleOf(prev, title);
        const fallbackTitle = suggestUnDupTitle(previousTitle);

        if (lastAttempt && lastAttempt.newLines.length > 0) {
          const [first, ...rest] = lastAttempt.newLines;
          const firstText = typeof first === "string" ? first : first.text;
          if (firstText === previousTitle) {
            const renamedLines: LineInput = [
              typeof first === "string"
                ? fallbackTitle
                : { ...first, text: fallbackTitle },
              ...rest,
            ];
            lastAttempt = { ...lastAttempt, newLines: renamedLines };
            return makePatchChanges(page, renamedLines, lastAttempt.pin);
          }
        }

        lastAttempt = undefined;
        return prev.map((change) =>
          "title" in change ? { ...change, title: fallbackTitle } : change
        ) as ChangeToPush[] | [DeletePageChange];
      }
      const pending = update(page.lines, { ...page, attempts });
      const newContent = pending instanceof Promise ? await pending : pending;
      if (newContent === undefined) {
        lastAttempt = undefined;
        return [];
      }
      const [newLines, pin] = Array.isArray(newContent)
        ? ([newContent, undefined] as const)
        : ([newContent.lines, newContent.pin] as const);

      lastAttempt = { newLines, pin };

      // A non-persistent page has nothing to delete. Sending a delete commit
      // would target a page that does not exist yet.
      if (newLines.length === 0) {
        return page.persistent ? [{ deleted: true }] : [];
      }

      return makePatchChanges(page, newLines, pin);
    },
    options,
  );
};
