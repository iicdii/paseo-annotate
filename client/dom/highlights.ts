import { findAnchor } from "../anchor";
import type { Annotation, AnnotationStore } from "../store";
import { CHAT_SCROLL, findReply, isVisible } from "./host";
import { indexText, rangeAt } from "./text";

/*
 * Highlights and number badges over annotated text.
 *
 * Paseo renders chat rows with React inside a virtualized list, so this layer
 * never edits that DOM. Text is painted with the CSS Custom Highlight API, and
 * badges live in a fixed overlay in a shadow root of their own. When a row is
 * re-rendered or recycled, the annotation's text is found again by content.
 *
 * Observers run only while there is something to draw.
 */

declare const document: any;
declare const window: any;
declare const Highlight: any;
declare const MutationObserver: any;

export interface HighlightLayer {
  /** Shows a temporary highlight while the comment card is open. */
  setDraft(range: any | null): void;
  /** Ignore mutations inside these elements (the plugin's own popups). */
  ignore(element: any): void;
  /** The annotation's text as a live range, if its reply is mounted. */
  rangeFor(annotation: Annotation): any | null;
  /** Briefly emphasizes an annotation, after jumping to it. */
  flash(annotation: Annotation): void;
  dispose(): void;
}

const BADGE = 18;
const REFRESH_EVERY_MS = 1000;

export function installHighlights(store: AnnotationStore, key: string): HighlightLayer {
  const name = `paseo-annotate-${key}`;
  const draftName = `${name}-draft`;
  const flashName = `${name}-flash`;
  const supported = typeof Highlight === "function" && Boolean(window.CSS?.highlights);

  const style = document.createElement("style");
  style.setAttribute("data-paseo-annotate", key);
  style.textContent = [
    `::highlight(${name}) { background-color: rgba(56, 139, 253, 0.26); }`,
    `::highlight(${draftName}) { background-color: rgba(56, 139, 253, 0.18); }`,
    `::highlight(${flashName}) { background-color: rgba(56, 139, 253, 0.55); }`,
  ].join("\n");
  document.head.appendChild(style);

  const overlay = document.createElement("div");
  overlay.setAttribute("data-paseo-annotate-overlay", key);
  for (const [property, value] of [
    ["position", "fixed"],
    ["inset", "0"],
    ["pointer-events", "none"],
    ["z-index", "2147482000"],
    ["margin", "0"],
    ["padding", "0"],
  ] as const) {
    overlay.style.setProperty(property, value, "important");
  }
  const shadow = overlay.attachShadow({ mode: "open" });
  shadow.innerHTML = `<style>
:host { all: initial; }
.badge {
  position: fixed;
  box-sizing: border-box;
  min-width: ${BADGE}px;
  height: ${BADGE}px;
  padding: 0 4px;
  border-radius: ${BADGE / 2}px;
  border: 2px solid #fff;
  background: #3b82f6;
  color: #fff;
  font: 600 10px/14px system-ui, -apple-system, sans-serif;
  text-align: center;
  box-shadow: 0 1px 3px rgba(0, 0, 0, 0.25);
}
.badge[hidden] { display: none; }
</style>`;
  document.body.appendChild(overlay);

  const ignored = new Set<any>([overlay]);
  const ranges = new Map<string, any>();
  const badges = new Map<string, any>();
  let draft: any | null = null;
  let flashTimer = 0;
  let flashedId: string | null = null;
  let frame = 0;
  let observer: any | null = null;
  let timer = 0;

  const ownMutation = (record: any) => {
    for (const element of ignored) if (element.contains(record.target)) return true;
    return false;
  };

  /** A cached range is good while its nodes are mounted and it reads the same text. */
  const stillValid = (annotation: Annotation, range: any) =>
    range.startContainer.isConnected &&
    range.endContainer.isConnected &&
    String(range.toString()) === annotation.rangeText;

  const locate = (annotation: Annotation): any | null => {
    const cached = ranges.get(annotation.id);
    if (cached && stillValid(annotation, cached)) return cached;
    ranges.delete(annotation.id);
    const reply = findReply(annotation.messageId, annotation.agentId);
    if (!reply) return null;
    const index = indexText(reply.root);
    const start = findAnchor(index.text, annotation.anchor);
    if (start < 0) return null;
    const range = rangeAt(index, start, start + annotation.anchor.anchorText.length);
    if (range) ranges.set(annotation.id, range);
    return range;
  };

  /** Writes a badge only when what it shows changed. */
  const showBadge = (id: string, text: string, position: { x: number; y: number } | null) => {
    let badge = badges.get(id);
    if (!badge) {
      badge = document.createElement("div");
      badge.className = "badge";
      shadow.appendChild(badge);
      badges.set(id, badge);
    }
    const key = position ? `${text}|${position.x}|${position.y}` : `${text}|hidden`;
    if (badge.dataset.key === key) return;
    badge.dataset.key = key;
    badge.textContent = text;
    badge.hidden = position === null;
    if (position) {
      badge.style.left = `${position.x}px`;
      badge.style.top = `${position.y}px`;
    }
  };

  /** Where a badge goes: just past the end of the text, inside its chat's viewport. */
  const badgePosition = (range: any, taken: Set<string>): { x: number; y: number } | null => {
    const rect = lastRect(range);
    const end = elementFrom(range.endContainer);
    const scroller = elementFrom(range.startContainer)?.closest(CHAT_SCROLL);
    if (!rect || !end || !scroller || !isVisible(scroller)) return null;
    const bounds = scroller.getBoundingClientRect();
    const rtl = window.getComputedStyle(end).direction === "rtl";
    let x = Math.round(rtl ? rect.left - BADGE + 4 : rect.right - 4);
    const y = Math.round(rect.top + (rect.height - BADGE) / 2 + 3);
    // Two annotations ending at the same spot: set the later badge beside the first.
    while (taken.has(`${x}|${y}`)) x += rtl ? -(BADGE + 2) : BADGE + 2;
    if (y < bounds.top || y + BADGE > bounds.bottom || x < bounds.left - BADGE || x > bounds.right) return null;
    taken.add(`${x}|${y}`);
    return { x, y };
  };

  const refresh = () => {
    frame = 0;
    const annotations = store.list();
    const live = new Set(annotations.map((item) => item.id));
    if (flashedId && !live.has(flashedId) && supported) {
      // The chip was removed mid-flash.
      window.CSS.highlights.delete(flashName);
      window.clearTimeout(flashTimer);
      flashedId = null;
    }
    for (const [id, badge] of badges) {
      if (live.has(id)) continue;
      badge.remove();
      badges.delete(id);
      ranges.delete(id);
    }
    const painted: any[] = [];
    const taken = new Set<string>();
    for (const annotation of annotations) {
      let position: { x: number; y: number } | null = null;
      try {
        const range = locate(annotation);
        if (range) {
          painted.push(range);
          position = badgePosition(range, taken);
        }
      } catch {
        // A row torn down mid-measure: skip it this frame.
      }
      showBadge(annotation.id, String(annotation.number), position);
    }
    if (supported) {
      if (painted.length) window.CSS.highlights.set(name, new Highlight(...painted));
      else window.CSS.highlights.delete(name);
      const draftLive = draft && draft.startContainer.isConnected && draft.endContainer.isConnected;
      if (draftLive) window.CSS.highlights.set(draftName, new Highlight(draft));
      else window.CSS.highlights.delete(draftName);
    }
    updateWatching();
  };

  const schedule = () => {
    if (frame === 0) frame = window.requestAnimationFrame(refresh);
  };

  /** Text and rows anywhere count; style changes only inside a chat (the list moves rows by style). */
  const relevant = (record: any) => {
    if (ownMutation(record)) return false;
    if (record.type !== "attributes") return true;
    return Boolean(elementFrom(record.target)?.closest(CHAT_SCROLL));
  };
  const onMutations = (records: any[]) => {
    if (records.some(relevant)) schedule();
  };

  const watching = () => observer !== null;
  const updateWatching = () => {
    const needed = store.size > 0 || draft !== null;
    if (needed && !watching()) {
      observer = new MutationObserver(onMutations);
      observer.observe(document.body, {
        childList: true,
        subtree: true,
        characterData: true,
        attributes: true,
        attributeFilter: ["style"],
      });
      window.addEventListener("scroll", schedule, true);
      window.addEventListener("resize", schedule);
      timer = window.setInterval(schedule, REFRESH_EVERY_MS);
    } else if (!needed && watching()) {
      observer.disconnect();
      observer = null;
      window.removeEventListener("scroll", schedule, true);
      window.removeEventListener("resize", schedule);
      window.clearInterval(timer);
    }
  };

  const unsubscribe = store.subscribe(schedule);
  schedule();

  return {
    setDraft(range) {
      draft = range ? range.cloneRange() : null;
      schedule();
    },
    ignore(element) {
      ignored.add(element);
    },
    rangeFor(annotation) {
      try {
        return locate(annotation);
      } catch {
        return null;
      }
    },
    flash(annotation) {
      if (!supported) return;
      let range: any | null = null;
      try {
        range = locate(annotation);
      } catch {
        range = null;
      }
      if (!range) return;
      window.CSS.highlights.set(flashName, new Highlight(range));
      flashedId = annotation.id;
      window.clearTimeout(flashTimer);
      flashTimer = window.setTimeout(() => {
        window.CSS.highlights.delete(flashName);
        flashedId = null;
      }, 1200);
    },
    dispose() {
      unsubscribe();
      if (frame) window.cancelAnimationFrame(frame);
      if (observer) observer.disconnect();
      window.removeEventListener("scroll", schedule, true);
      window.removeEventListener("resize", schedule);
      window.clearInterval(timer);
      window.clearTimeout(flashTimer);
      if (supported) {
        window.CSS.highlights.delete(name);
        window.CSS.highlights.delete(draftName);
        window.CSS.highlights.delete(flashName);
      }
      overlay.remove();
      style.remove();
    },
  };
}

function elementFrom(node: any): any {
  return node?.nodeType === 1 ? node : node?.parentElement;
}

/** The last non-empty line box of a range. */
function lastRect(range: any): any | null {
  const rects = Array.from(range.getClientRects()) as any[];
  for (let index = rects.length - 1; index >= 0; index -= 1) {
    const rect = rects[index];
    if (rect.width > 0 && rect.height > 0) return rect;
  }
  return null;
}
