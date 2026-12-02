/**
 * Finds an annotation's text again inside a message's rendered text. Pure, so it
 * runs under `node --test`; the DOM layer feeds it text built by `dom/text.ts`.
 */

export interface Anchor {
  /** The selected text as rendered, extracted with the same rules as the haystack. */
  anchorText: string;
  /** Up to CONTEXT characters before and after the selection. */
  prefix: string;
  suffix: string;
  /** Where the selection started when it was made. Breaks ties between repeats. */
  startOffset: number;
}

export const CONTEXT = 32;

export function captureAnchor(text: string, start: number, end: number): Anchor {
  return {
    anchorText: text.slice(start, end),
    prefix: text.slice(Math.max(0, start - CONTEXT), start),
    suffix: text.slice(end, end + CONTEXT),
    startOffset: start,
  };
}

/**
 * The start offset of the anchor in `text`, or -1.
 *
 * Tries the strictest context first. While an answer streams, the text after a
 * selection near the end can still change, so prefix-only comes before
 * suffix-only. The last resort is the bare text closest to the old offset.
 */
export function findAnchor(text: string, anchor: Anchor): number {
  const { anchorText, prefix, suffix, startOffset } = anchor;
  if (!anchorText) return -1;

  const both = closest(text, prefix + anchorText + suffix, startOffset - prefix.length);
  if (both >= 0) return both + prefix.length;
  if (prefix) {
    const before = closest(text, prefix + anchorText, startOffset - prefix.length);
    if (before >= 0) return before + prefix.length;
  }
  if (suffix) {
    const after = closest(text, anchorText + suffix, startOffset);
    if (after >= 0) return after;
  }
  return closest(text, anchorText, startOffset);
}

function closest(text: string, needle: string, near: number): number {
  let best = -1;
  let bestDistance = Infinity;
  for (let index = text.indexOf(needle); index >= 0; index = text.indexOf(needle, index + 1)) {
    const distance = Math.abs(index - near);
    if (distance < bestDistance) {
      best = index;
      bestDistance = distance;
    }
  }
  return best;
}
