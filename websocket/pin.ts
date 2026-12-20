import type { Result } from "option-t/plain_result";
import type { ChangeToPush, DeletePageChange } from "@cosense/types/websocket";
import { push, type PushError, type PushOptions } from "./push.ts";
import { suggestUnDupTitle } from "./suggestUnDupTitle.ts";

export interface PinOptions extends PushOptions {
  /** Option to control behavior when the target page doesn't exist
   *
   * - `true`: Create a new page with just the title and pin it
   * - `false`: Do not pin (skip the operation)
   *
   * This is useful when you want to create and pin placeholder pages
   * that will be filled with content later.
   *
   * @default {false}
   */
  create?: boolean;
}

/** Pin a Scrapbox page to keep it at the top of the project
 *
 * Pinned pages are sorted by their pin number, which is calculated
 * based on the current timestamp to maintain a stable order.
 * Higher pin numbers appear first in the list.
 *
 * > [!NOTE]
 * > If you want to modify the page content while pinning it, {@linkcode patch} is more suitable.
 *
 * @param project - Project containing the target page
 * @param title - Title of the page to pin
 * @param options - Optional settings:
 *                 - socket: Custom WebSocket connection
 *                 - create: Whether to create non-existent pages
 * @returns A {@linkcode Promise} that resolves to a {@linkcode Result} containing:
 *          - Success: The title of the pinned page as a {@linkcode string}
 *          - Error: A {@linkcode PushError} describing what went wrong
 */
export const pin = (
  project: string,
  title: string,
  options?: PinOptions,
): Promise<Result<string, PushError>> =>
  push(
    project,
    title,
    (page, _attempts, prev, reason) => {
      if (reason === "DuplicateTitleError") {
        const previousTitle = prev.reduce<string | undefined>(
          (found, change) =>
            "title" in change && typeof change.title === "string"
              ? change.title
              : found,
          undefined,
        ) ?? title;
        const fallbackTitle = suggestUnDupTitle(previousTitle);
        return prev.map((change) =>
          "title" in change ? { ...change, title: fallbackTitle } : change
        ) as ChangeToPush[] | [DeletePageChange];
      }
      // Skip if already pinned or if page doesn't exist and create=false
      if (
        page.pin > 0 || (!page.persistent && !(options?.create ?? false))
      ) return [];
      // Create page and pin it in a single operation
      const changes: ChangeToPush[] = [{ pin: pinNumber() }];
      if (!page.persistent) changes.unshift({ title });
      return changes;
    },
    options,
  );

export interface UnPinOptions extends PushOptions {}

/** Unpin a Scrapbox page, removing it from the pinned list
 *
 * This sets the page's pin number to `0`, which effectively unpins it.
 *
 * > [!NOTE]
 * > If you want to modify the page content while unpinning it, {@linkcode patch} is more suitable.
 *
 * @param project - Project containing the target page
 * @param title - Title of the page to unpin
 * @returns A {@linkcode Promise} that resolves to a {@linkcode Result} containing:
 *          - Success: The title of the unpinned page as a {@linkcode string}
 *          - Error: A {@linkcode PushError} describing what went wrong
 */
export const unpin = (
  project: string,
  title: string,
  options: UnPinOptions,
): Promise<Result<string, PushError>> =>
  push(
    project,
    title,
    (page) =>
      // Skip if already unpinned or if page doesn't exist
      page.pin == 0 || !page.persistent ? [] : [{ pin: 0 }],
    options,
  );

/** Calculate a pin number for sorting pinned pages
 *
 * The pin number is calculated as:
 * the {@linkcode Number.MAX_SAFE_INTEGER} - (current Unix timestamp in seconds)
 *
 * This ensures that:
 * 1. More recently pinned pages appear lower in the pinned list
 * 2. Pin numbers are unique and stable
 * 3. There's enough room for future pins (the {@linkcode Number.MAX_SAFE_INTEGER} is very large)
 */
export const pinNumber = (): number =>
  Number.MAX_SAFE_INTEGER - Math.floor(Date.now() / 1000);
