/**
 * Pure planning for scrolling a virtualized chat back to a quoted row, so it
 * runs under `node --test`.
 */

import { matchesDisplayedTitle, parseOpenLabel, parseSubtitle } from "./preview-plan.ts";

/** The visible rows' list positions. */
export interface MountedRange {
  min: number;
  max: number;
}

/**
 * Where to scroll first: the row's share of the list applied to the scroll
 * height. Rows differ in height, so this lands near the row, not on it. Null
 * when there is no usable hint or the row is already mounted.
 */
export function estimateTop(
  target: number | null,
  mounted: MountedRange | null,
  scrollHeight: number,
  clientHeight: number,
): number | null {
  if (target === null || !mounted || isMounted(target, mounted)) return null;
  const rows = Math.max(mounted.max + 1, target + 1);
  const top = (target / rows) * scrollHeight - clientHeight / 2;
  return Math.max(0, Math.min(top, scrollHeight - clientHeight));
}

/** Whether the hinted row is among the mounted ones. */
function isMounted(target: number, mounted: MountedRange): boolean {
  return target >= mounted.min && target <= mounted.max;
}

/** What is left of the hint taken when the text was quoted. Loading earlier history renumbers rows. */
export interface JumpHint {
  target: number | null;
  estimate: number | null;
  /** How often the hinted row was mounted without the quoted reply in it. */
  misses: number;
}

/** A hint that proved wrong. Nothing brings the old position back. */
export const NO_HINT: JumpHint = { target: null, estimate: null, misses: 0 };

/**
 * The hint after a look at the mounted rows that did not find the reply. A row
 * can be mounted a moment before its text, so the first miss is forgiven; after
 * the second the hint is dropped, or the search would circle the wrong row.
 */
export function hintAfterMiss(hint: JumpHint, mounted: MountedRange | null): JumpHint {
  if (hint.target === null || !mounted || !isMounted(hint.target, mounted)) return hint;
  return hint.misses > 0 ? NO_HINT : { ...hint, misses: hint.misses + 1 };
}

/**
 * The next direction: toward the row while its position is outside the mounted
 * rows, otherwise the current sweep direction. -1 up, 1 down.
 */
export function nextDirection(target: number | null, mounted: MountedRange | null, sweep: -1 | 1): -1 | 1 {
  if (target === null || !mounted) return sweep;
  if (target < mounted.min) return -1;
  if (target > mounted.max) return 1;
  return sweep;
}

/** Whether the scroller sits at the end it is moving toward. */
export function atEdge(top: number, scrollHeight: number, clientHeight: number, direction: -1 | 1): boolean {
  return direction === -1 ? top <= 1 : top >= scrollHeight - clientHeight - 1;
}

/** What a chip shows: its title and its subtitle ("Annotation 3", "Annotation ¶"). */
export interface ChipLabel {
  title: string;
  subtitle: string;
  openLabel?: string;
}

export function chipSource(label: ChipLabel, titles: readonly string[]) {
  const full = parseSubtitle(label.subtitle, titles);
  const open = parseOpenLabel(label.openLabel ?? "", titles);
  if (full) return open && full.identifier !== open.identifier ? null : full;
  return open && label.subtitle.trim() === open.identifier ? open : null;
}

/** One of this plugin's attachments in a composer, as far as a chip shows it. */
export interface OwnAttachment {
  identifier: string;
  title: string;
}

/**
 * Whether a clicked chip is one of this plugin's, so its press must not reach
 * the app (which would try to open the chip's URL). True only when the subtitle
 * has this plugin's form and the composer holds an attachment of this plugin
 * with the same identifier and title. Anything unknown (no label, no composer,
 * no such attachment) is false: another plugin's chip must keep opening.
 */
export function isOwnChip(
  label: ChipLabel | null,
  titles: readonly string[],
  attachments: readonly OwnAttachment[] | null,
): boolean {
  if (!label || !attachments) return false;
  const parsed = chipSource(label, titles);
  if (!parsed) return false;
  const title = label.title.trim();
  return attachments.some((item) => item.identifier === parsed.identifier && matchesDisplayedTitle(item.title, title, [parsed.title + " " + parsed.identifier]));
}
