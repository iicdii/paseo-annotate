/**
 * Pure planning for scrolling a virtualized chat back to a quoted row, so it
 * runs under `node --test`.
 */

import { parseSubtitle } from "./preview-plan.ts";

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
  if (target === null || !mounted || (target >= mounted.min && target <= mounted.max)) return null;
  const rows = Math.max(mounted.max + 1, target + 1);
  const top = (target / rows) * scrollHeight - clientHeight / 2;
  return Math.max(0, Math.min(top, scrollHeight - clientHeight));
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

/** The chip's number, read from its accessibility label ("Open Annotation 3", "인용 3 열기"). */
export function chipNumber(label: string, sourceTitle: string): number | null {
  const title = sourceTitle.trim();
  if (!title) return null;
  const escaped = title.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const match = new RegExp(`(?:^|\\s)${escaped}\\s+(\\d+)(?!\\d)`).exec(label);
  if (!match) return null;
  const value = Number(match[1]);
  return Number.isInteger(value) && value > 0 ? value : null;
}

/** What a chip shows: its title and its subtitle ("Annotation 3", "Annotation ¶"). */
export interface ChipLabel {
  title: string;
  subtitle: string;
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
  const parsed = parseSubtitle(label.subtitle, titles);
  if (!parsed) return false;
  const title = label.title.trim();
  return attachments.some((item) => item.identifier === parsed.identifier && item.title.trim() === title);
}
