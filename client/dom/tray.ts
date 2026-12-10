import { shouldCapTray, trayCapCss, trayMaxHeight } from "../tray-plan";
import { ATTACHMENT_TRAY, attachmentTrays } from "./host";

/*
 * Caps the composer's attachment tray at two rows once it holds many quote
 * chips, so the chips no longer cover the chat. Only a `<style>` element is
 * added; the tray scrolls on its own. Below the threshold the style is removed
 * and the tray is exactly as Paseo draws it.
 */

declare const document: any;
declare const window: any;

export interface TrayOptions {
  /** True for a plugin chip that belongs to this plugin's source. */
  isQuoteChip(chip: any): boolean;
}

export interface TrayLayer {
  /** Re-checks the trays on screen; cheap, called on every sync. */
  update(): void;
  dispose(): void;
}

export function installTray(options: TrayOptions): TrayLayer {
  let style: any | null = null;
  const counts = new WeakMap<any, number>();

  const update = () => {
    const trays = attachmentTrays().map(({ tray, chips }) => ({ tray, quotes: chips.filter(options.isQuoteChip).length }));
    const grew = trays.filter(({ tray, quotes }) => {
      const before = counts.get(tray) ?? quotes;
      counts.set(tray, quotes);
      return quotes > before;
    });
    if (!shouldCapTray(trays.map((item) => item.quotes))) {
      style?.remove();
      style = null;
      return;
    }
    const sample = trays.find((item) => item.tray.firstElementChild)?.tray;
    const rowHeight = sample?.firstElementChild?.getBoundingClientRect().height ?? NaN;
    const gap = Number.parseFloat(sample ? window.getComputedStyle(sample).rowGap : "");
    const css = trayCapCss(ATTACHMENT_TRAY, trayMaxHeight(rowHeight, gap));
    if (!style) {
      style = document.createElement("style");
      style.setAttribute("data-paseo-annotate-tray", "");
      document.head.appendChild(style);
    }
    if (style.textContent !== css) style.textContent = css;
    // A chip just added lands below the fold of a capped tray: bring it into view.
    for (const { tray } of grew) {
      if (tray.scrollHeight > tray.clientHeight) tray.scrollTop = tray.scrollHeight;
    }
  };

  return {
    update() {
      try {
        update();
      } catch {
        // A tray torn down mid-measure: next sync tries again.
      }
    },
    dispose() {
      style?.remove();
      style = null;
    },
  };
}
