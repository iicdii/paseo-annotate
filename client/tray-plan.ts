/**
 * When and how high to cap the composer's attachment tray, so many quote chips
 * do not push the chat out of view. Pure, so it runs under `node --test`.
 */

/** Quote chips in one tray from which the cap applies; fewer always fit in two rows. */
export const TRAY_CAP_THRESHOLD = 5;
export const TRAY_CAP_ROWS = 2;
/** Room for each chip's X, which sits 8px above and left of the chip. */
export const TRAY_CAP_INSET = 8;

/** Whether any tray on screen holds enough quote chips to cap. */
export function shouldCapTray(quoteChipsPerTray: readonly number[], threshold = TRAY_CAP_THRESHOLD): boolean {
  return quoteChipsPerTray.some((count) => count >= threshold);
}

/** The tray height that shows `rows` rows of chips plus the X inset. */
export function trayMaxHeight(rowHeight: number, gap: number, rows = TRAY_CAP_ROWS, inset = TRAY_CAP_INSET): number {
  const row = Number.isFinite(rowHeight) && rowHeight > 0 ? rowHeight : 50;
  const space = Number.isFinite(gap) && gap >= 0 ? gap : 8;
  return Math.ceil(inset + rows * row + (rows - 1) * space);
}

/**
 * The style rule. It only matches trays with at least `threshold` attachments,
 * so a tray in another pane with a few chips keeps its natural height. The
 * inset is padding with a matching negative margin: the chips stay where they
 * were, and the scroll box no longer clips the first row's X buttons.
 */
export function trayCapCss(traySelector: string, maxHeight: number, threshold = TRAY_CAP_THRESHOLD, inset = TRAY_CAP_INSET): string {
  return `${traySelector}:has(> :nth-child(${threshold})) {
  max-height: ${maxHeight}px !important;
  overflow-y: auto !important;
  overscroll-behavior: contain;
  padding-top: ${inset}px !important;
  padding-left: ${inset}px !important;
  margin-top: -${inset}px !important;
  margin-left: -${inset}px !important;
}`;
}
