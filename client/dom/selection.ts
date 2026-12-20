import type { QuoteContext } from "../../shared/format";
import { captureAnchor, type Anchor } from "../anchor";
import { buildQuoteContext } from "../context";
import { decideEdit, isCommentDirty, normalizeComment, submitButtonTone } from "../edit-plan";
import type { Annotation } from "../store";
import {
  CHAT_SCROLL,
  agentIdFor,
  codeOf,
  elementOf,
  hostMarkdown,
  isVisible,
  paletteAnchorOf,
  paletteFor,
  replyOf,
  rowIndexOf,
  visibleAgentIds,
} from "./host";
import { extractBlocks, indexText, offsetIn } from "./text";

/*
 * The selection bar ("Add to chat", "Copy") and the comment card (add & edit).
 *
 * Both live in a shadow root on `document.body`, so the host's CSS does not
 * restyle them. The comment field is the exception: a light-DOM textarea
 * slotted into the shadow tree, because the host's keyboard shortcuts read
 * anything inside a shadow root as not editable (Escape would interrupt the
 * agent, Space would toggle voice). Approach from paseo-quote (MIT).
 */

declare const document: any;
declare const window: any;

/** What a selection becomes once the user adds it. */
export interface Capture {
  agentId: string;
  messageId: string;
  rowIndex: number | null;
  quote: string;
  code: { language: string | null } | null;
  context: QuoteContext | null;
  anchor: Anchor;
  rangeText: string;
  preview: string;
}

export interface SelectionCallbacks {
  /** Text in the app language. */
  t(key: TextKey): string;
  /** The instance that owns the agent's chat, or null when no host claims it. */
  canAnnotate(agentId: string): boolean;
  /** Adds the chip. Resolves to an error message, or null when it worked. */
  add(capture: Capture, comment: string): string | null;
  /** Updates an existing annotation's comment. Resolves to an error message, or null when it worked. */
  edit(id: string, comment: string): string | null;
  /**
   * Deletes an annotation and its chip from the edit card. `draft` is the
   * comment being typed when it differs from the saved one, kept for Undo.
   * Resolves to an error message, or null when it worked.
   */
  remove(id: string, draft: string | null, from: DeleteOrigin): string | null;
  copy(text: string): Promise<void>;
  setDraft(range: any | null): void;
  setActive(id: string | null): void;
  rangeFor(annotation: Annotation): any | null;
  annotation(id: string): Annotation | undefined;
  isBadgeEvent(event: any): boolean;
  subscribeStore(listener: () => void): () => void;
}

/** Where the edit card was, so the Undo notice can take its place and colors. */
export interface DeleteOrigin {
  around: { left: number; top: number; width: number; height: number };
  paletteFrom: any;
}

export type TextKey =
  | "bar.label"
  | "bar.add"
  | "bar.copy"
  | "bar.copied"
  | "badge.edit"
  | "card.placeholder"
  | "card.submit"
  | "card.save"
  | "card.delete"
  | "errors.noComposer"
  | "errors.annotationGone"
  | "source.title";

export interface SelectionLayer {
  element: any;
  openSelectionComment(agentId: string): void;
  quickAddSelection(agentId: string): void;
  openEdit(annotation: Annotation): void;
  /** True while the comment card (add or edit) is open. */
  isOpen(): boolean;
  dispose(): void;
}

interface Pending {
  capture: Capture;
  range: any;
  first: any;
  last: any;
  anchorElement: any;
}

interface Editing {
  id: string;
  agentId: string;
  original: string;
  anchorElement: any;
}

const GAP = 8;

const ICON = {
  quote:
    '<path d="M16 3a2 2 0 0 0-2 2v6a2 2 0 0 0 2 2 1 1 0 0 1 1 1v1a2 2 0 0 1-2 2 1 1 0 0 0-1 1v2a1 1 0 0 0 1 1 6 6 0 0 0 6-6V5a2 2 0 0 0-2-2z"/><path d="M5 3a2 2 0 0 0-2 2v6a2 2 0 0 0 2 2 1 1 0 0 1 1 1v1a2 2 0 0 1-2 2 1 1 0 0 0-1 1v2a1 1 0 0 0 1 1 6 6 0 0 0 6-6V5a2 2 0 0 0-2-2z"/>',
  copy: '<rect width="14" height="14" x="8" y="8" rx="2" ry="2"/><path d="M4 16c-1.1 0-2-.9-2-2V4c0-1.1.9-2 2-2h10c1.1 0 2 .9 2 2"/>',
  check: '<path d="M20 6 9 17l-5-5"/>',
  send: '<path d="m5 12 7-7 7 7"/><path d="M12 19V5"/>',
  trash:
    '<path d="M3 6h18"/><path d="M19 6v14c0 1-1 2-2 2H7c-1 0-2-1-2-2V6"/><path d="M8 6V4c0-1 1-2 2-2h4c1 0 2 1 2 2v2"/><path d="M10 11v6"/><path d="M14 11v6"/>',
} as const;

function svg(paths: string): string {
  return `<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${paths}</svg>`;
}

const STYLE = `
:host { all: initial; }
* { box-sizing: border-box; }
.panel {
  direction: var(--pa-dir);
  font-family: var(--pa-font);
  font-size: 13px;
  line-height: 18px;
  color: var(--pa-fg);
  background: var(--pa-bg);
  border: 1px solid var(--pa-border);
  border-radius: 12px;
  box-shadow: var(--pa-shadow);
  user-select: none;
  -webkit-user-select: none;
}
.bar { display: flex; align-items: center; gap: 2px; padding: 3px; }
.card { display: none; flex-direction: column; gap: 8px; padding: 10px; width: min(420px, calc(100vw - 16px)); }
.panel[data-mode="card"] .bar,
.panel[data-mode="edit"] .bar { display: none; }
.panel[data-mode="card"] .card,
.panel[data-mode="edit"] .card { display: flex; }
.panel[data-mode="edit"] { border-radius: 22px; background: var(--pa-field); }
.panel[data-mode="edit"] .card { gap: 4px; padding: 6px 6px 6px 8px; width: min(380px, calc(100vw - 16px)); }
.panel[data-mode="edit"] .quote { display: none; }
.panel[data-mode="edit"] .error { padding: 0 8px 4px; }
button {
  appearance: none;
  display: inline-flex;
  align-items: center;
  gap: 6px;
  margin: 0;
  padding: 5px 10px;
  border: 0;
  border-radius: 8px;
  background: transparent;
  color: inherit;
  font: inherit;
  font-weight: 500;
  white-space: nowrap;
  cursor: pointer;
}
button:hover:not(:disabled) { background: var(--pa-hover); }
button:disabled { opacity: 0.4; cursor: default; }
.icon-only { padding: 5px 7px; }
.divider { width: 1px; align-self: stretch; margin: 4px 2px; background: var(--pa-border); }
.quote {
  padding-inline-start: 9px;
  border-inline-start: 2px solid #3b82f6;
  color: var(--pa-muted);
  white-space: pre-wrap;
  overflow-wrap: anywhere;
  display: -webkit-box;
  -webkit-line-clamp: 2;
  -webkit-box-orient: vertical;
  overflow: hidden;
}
.row { display: flex; align-items: flex-end; gap: 6px; }
slot[name="input"] { display: block; flex: 1 1 auto; min-width: 0; }
.error { color: var(--pa-danger); font-size: 12px; overflow-wrap: anywhere; }
.error:empty { display: none; }
.primary { flex: 0 0 auto; width: 30px; height: 30px; padding: 0; justify-content: center; border-radius: 15px; background: var(--pa-fg); color: var(--pa-primary-fg); transition: background-color 120ms ease, opacity 120ms ease; }
.primary:hover:not(:disabled) { background: var(--pa-fg); opacity: 0.88; }
.primary[data-tone="muted"] { background: var(--pa-faint); color: var(--pa-primary-fg); }
.primary[data-tone="muted"]:hover:not(:disabled) { background: var(--pa-muted); opacity: 1; }
.delete { display: none; flex: 0 0 auto; width: 30px; height: 30px; padding: 0; justify-content: center; border-radius: 15px; color: var(--pa-muted); transition: color 120ms ease, background-color 120ms ease; }
.panel[data-mode="edit"] .delete { display: inline-flex; }
.delete:hover:not(:disabled) { color: var(--pa-danger); background: var(--pa-hover); }
`;

export function installSelection(callbacks: SelectionCallbacks): SelectionLayer {
  const host = document.createElement("div");
  host.setAttribute("data-paseo-annotate-bar", "");
  for (const [property, value] of [
    ["position", "fixed"],
    ["top", "0"],
    ["left", "0"],
    ["z-index", "5000"],
    ["display", "none"],
    ["margin", "0"],
    ["padding", "0"],
  ] as const) {
    host.style.setProperty(property, value, "important");
  }
  const shadow = host.attachShadow({ mode: "open" });
  shadow.innerHTML = `<style>${STYLE}</style>
<div class="panel" data-mode="bar">
  <div class="bar" role="toolbar">
    <button data-action="add">${svg(ICON.quote)}<span class="label-add"></span></button>
    <span class="divider"></span>
    <button data-action="copy" class="icon-only">${svg(ICON.copy)}</button>
  </div>
  <div class="card">
    <div class="quote"></div>
    <div class="row">
      <slot name="input"></slot>
      <button data-action="delete" class="delete">${svg(ICON.trash)}</button>
      <button data-action="submit" class="primary">${svg(ICON.send)}</button>
    </div>
    <span class="error" role="alert"></span>
  </div>
</div>`;
  const panel = shadow.querySelector(".panel");
  const bar = shadow.querySelector(".bar");
  const preview = shadow.querySelector(".quote");
  const error = shadow.querySelector(".error");
  const button = (action: string) => shadow.querySelector(`[data-action="${action}"]`);

  const field = document.createElement("textarea");
  field.setAttribute("slot", "input");
  field.setAttribute("spellcheck", "true");
  field.rows = 1;
  for (const [property, value] of [
    ["all", "unset"],
    ["display", "block"],
    ["box-sizing", "border-box"],
    ["flex", "1 1 auto"],
    ["width", "100%"],
    ["min-width", "0"],
    ["min-height", "30px"],
    ["max-height", "160px"],
    ["color", "var(--pa-fg)"],
    ["font-family", "var(--pa-font)"],
    ["font-size", "13px"],
    ["line-height", "19px"],
    ["white-space", "pre-wrap"],
    ["overflow-wrap", "anywhere"],
    ["overflow-y", "auto"],
    ["field-sizing", "content"],
    ["user-select", "text"],
    ["-webkit-user-select", "text"],
    ["cursor", "text"],
  ] as const) {
    field.style.setProperty(property, value, "important");
  }
  const applyFieldStyle = (compact: boolean) => {
    field.style.setProperty("padding", compact ? "5px 6px 5px 8px" : "5px 10px", "important");
    field.style.setProperty("border", compact ? "0" : "1px solid var(--pa-border)", "important");
    field.style.setProperty("border-radius", compact ? "0" : "15px", "important");
    field.style.setProperty("background", compact ? "transparent" : "var(--pa-field)", "important");
  };
  applyFieldStyle(false);
  host.appendChild(field);
  document.body.appendChild(host);

  type Mode = "hidden" | "bar" | "card" | "edit";
  let mode: Mode = "hidden";
  let disposed = false;
  let pending: Pending | null = null;
  let editing: Editing | null = null;
  let scheduled = 0;
  let flash = 0;
  let removing = false;

  const updateSubmitTone = () => {
    const submitButton = button("submit");
    if (mode !== "card" && mode !== "edit") {
      submitButton.removeAttribute("data-tone");
      return;
    }
    submitButton.setAttribute("data-tone", submitButtonTone(mode, field.value));
  };

  const fillText = () => {
    bar.setAttribute("aria-label", callbacks.t("bar.label"));
    shadow.querySelector(".label-add").textContent = callbacks.t("bar.add");
    button("copy").setAttribute("title", callbacks.t("bar.copy"));
    button("copy").setAttribute("aria-label", callbacks.t("bar.copy"));
    const submitLabel = callbacks.t(mode === "edit" ? "card.save" : "card.submit");
    button("submit").setAttribute("title", submitLabel);
    button("submit").setAttribute("aria-label", submitLabel);
    const deleteLabel = callbacks.t("card.delete");
    button("delete").setAttribute("title", `${deleteLabel} (${deleteShortcut()})`);
    button("delete").setAttribute("aria-label", deleteLabel);
    field.placeholder = callbacks.t("card.placeholder");
  };

  const place = (anchor: any, prefer: "above" | "below") => {
    const width = panel.offsetWidth;
    const height = panel.offsetHeight;
    const left = clamp(anchor.left + anchor.width / 2 - width / 2, GAP, window.innerWidth - width - GAP);
    const above = anchor.top - height - GAP;
    const below = anchor.bottom + GAP;
    const fitsAbove = above >= GAP;
    const fitsBelow = below + height <= window.innerHeight - GAP;
    const top =
      prefer === "above" ? (fitsAbove || !fitsBelow ? above : below) : fitsBelow || !fitsAbove ? below : above;
    host.style.setProperty("left", `${Math.round(left)}px`, "important");
    host.style.setProperty("top", `${Math.round(clamp(top, GAP, window.innerHeight - height - GAP))}px`, "important");
  };

  const hide = () => {
    window.clearTimeout(flash);
    mode = "hidden";
    pending = null;
    editing = null;
    field.value = "";
    error.textContent = "";
    applyFieldStyle(false);
    button("submit").removeAttribute("data-tone");
    panel.setAttribute("data-mode", "bar");
    host.style.setProperty("display", "none", "important");
    callbacks.setDraft(null);
    callbacks.setActive(null);
  };

  const applyPalette = (anchor: any) => {
    for (const [name, value] of paletteFor(paletteAnchorOf(anchor))) host.style.setProperty(name, value);
  };

  const showBar = (next: Pending) => {
    window.clearTimeout(flash);
    pending = next;
    editing = null;
    mode = "bar";
    fillText();
    applyFieldStyle(false);
    panel.setAttribute("data-mode", "bar");
    button("copy").innerHTML = svg(ICON.copy);
    applyPalette(next.anchorElement);
    callbacks.setActive(null);
    host.style.setProperty("display", "block", "important");
    place(next.first, "above");
  };

  const openCard = () => {
    if (!pending) return;
    window.clearTimeout(flash);
    editing = null;
    mode = "card";
    fillText();
    applyFieldStyle(false);
    panel.setAttribute("data-mode", "card");
    preview.textContent = pending.capture.preview;
    error.textContent = "";
    field.value = "";
    updateSubmitTone();
    callbacks.setActive(null);
    callbacks.setDraft(pending.range);
    place(pending.last, "below");
    field.focus({ preventScroll: true });
  };

  const openEdit = (target: Annotation) => {
    if (mode === "edit" && editing) {
      if (isCommentDirty(editing.original, field.value)) {
        field.focus({ preventScroll: true });
        return;
      }
      if (editing.id === target.id) {
        hide();
        return;
      }
    }
    const range = callbacks.rangeFor(target);
    const anchorElement = range ? elementOf(range.startContainer) : null;
    if (!range || !anchorElement) return;
    window.clearTimeout(flash);
    pending = null;
    editing = { id: target.id, agentId: target.agentId, original: target.comment, anchorElement };
    mode = "edit";
    fillText();
    applyFieldStyle(true);
    panel.setAttribute("data-mode", "edit");
    applyPalette(anchorElement);
    field.value = target.comment;
    error.textContent = "";
    updateSubmitTone();
    callbacks.setDraft(null);
    callbacks.setActive(target.id);
    host.style.setProperty("display", "block", "important");
    place(range.getBoundingClientRect(), "above");
    field.focus({ preventScroll: true });
    field.setSelectionRange(field.value.length, field.value.length);
  };

  const submit = () => {
    if (mode === "edit") {
      if (!editing) return;
      const decision = decideEdit(editing.original, field.value);
      if (decision.kind === "unchanged") {
        hide();
        return;
      }
      const message = callbacks.edit(editing.id, decision.comment);
      if (message) {
        error.textContent = message;
        return;
      }
      hide();
      return;
    }
    if (!pending) return;
    const message = callbacks.add(pending.capture, field.value);
    if (message) {
      error.textContent = message;
      return;
    }
    window.getSelection()?.removeAllRanges();
    hide();
  };

  const remove = () => {
    if (mode !== "edit" || !editing) return;
    const { id, original, anchorElement } = editing;
    const draft = isCommentDirty(original, field.value) ? normalizeComment(field.value) : null;
    const rect = panel.getBoundingClientRect();
    const around = { left: rect.left, top: rect.top, width: rect.width, height: rect.height };
    let message: string | null;
    removing = true;
    try {
      message = callbacks.remove(id, draft, { around, paletteFrom: paletteAnchorOf(anchorElement) });
    } finally {
      removing = false;
    }
    if (message) {
      error.textContent = message;
      return;
    }
    hide();
  };

  const copy = () => {
    if (!pending) return;
    const target = button("copy");
    const copying = pending;
    void callbacks
      .copy(copying.capture.quote.trim())
      .then(() => {
        if (disposed || pending !== copying || mode !== "bar") return;
        target.innerHTML = svg(ICON.check);
        target.setAttribute("title", callbacks.t("bar.copied"));
        window.clearTimeout(flash);
        flash = window.setTimeout(hide, 700);
      })
      .catch(() => {
        // The clipboard refused; leave the bar as it is.
      });
  };

  const actions: Record<string, () => void> = { add: openCard, copy, submit, delete: remove };

  // A press inside the panel must not move the caret, or the page selection is
  // gone by the time the click lands. The slotted field needs focus, so it is exempt.
  const onPanelPointerDown = (event: any) => {
    if (event.target !== field) event.preventDefault();
  };
  const onPanelClick = (event: any) => {
    const target = elementOf(event.target)?.closest("button[data-action]");
    const action = target?.getAttribute("data-action");
    if (action && !target.disabled) actions[action]?.();
  };
  panel.addEventListener("mousedown", onPanelPointerDown);
  panel.addEventListener("click", onPanelClick);

  const onFieldKeyDown = (event: any) => {
    // Korean, Japanese and Chinese input methods confirm a word with Enter.
    if (event.isComposing || event.keyCode === 229) return;
    if (event.key === "Escape") {
      event.preventDefault();
      event.stopPropagation();
      hide();
      return;
    }
    if (mode === "edit" && event.key === "Backspace" && (event.metaKey || event.ctrlKey) && !event.altKey && !event.shiftKey) {
      event.preventDefault();
      event.stopPropagation();
      remove();
      return;
    }
    if (event.key !== "Enter" || event.shiftKey || event.altKey) return;
    event.preventDefault();
    event.stopPropagation();
    submit();
  };
  field.addEventListener("keydown", onFieldKeyDown);
  field.addEventListener("input", updateSubmitTone);

  const fromShortcut = (agentId: string, quick: boolean) => {
    if (mode === "card" || mode === "edit") return;
    const next = readSelection(host, callbacks);
    if (!next || next.capture.agentId !== agentId) return;
    showBar(next);
    if (!quick) return openCard();
    const message = callbacks.add(next.capture, "");
    if (message) {
      openCard();
      error.textContent = message;
      return;
    }
    window.getSelection()?.removeAllRanges();
    hide();
  };

  const evaluate = () => {
    scheduled = 0;
    if (mode === "card" || mode === "edit") return;
    const next = readSelection(host, callbacks);
    if (next) showBar(next);
    else if (mode === "bar") hide();
  };
  const schedule = () => {
    if (scheduled === 0) scheduled = window.setTimeout(evaluate, 0);
  };

  const inside = (event: any) => event.target !== null && host.contains(event.target);

  const onPointerDown = (event: any) => {
    if (inside(event) || callbacks.isBadgeEvent(event) || mode === "hidden") return;
    // A comment in progress survives a stray click; Escape discards it.
    if (mode === "card" && field.value.trim()) return;
    if (mode === "edit" && editing && isCommentDirty(editing.original, field.value)) return;
    hide();
  };
  const onPointerUp = (event: any) => {
    if (!inside(event) && !callbacks.isBadgeEvent(event)) schedule();
  };
  const onKeyUp = (event: any) => {
    if (event.shiftKey && !inside(event)) schedule();
  };
  const onSelectionChange = () => {
    if (mode !== "bar") return;
    const selection = window.getSelection();
    if (!selection || selection.isCollapsed) hide();
  };
  const onViewportChange = () => {
    if (mode === "bar") {
      schedule();
    } else if (mode === "card" && pending) {
      const rects = Array.from(pending.range.getClientRects()) as any[];
      const last = rects[rects.length - 1];
      if (last && (last.width > 0 || last.height > 0)) place(last, "below");
    } else if (mode === "edit" && editing) {
      if (!visibleAgentIds().includes(editing.agentId)) {
        hide();
        return;
      }
      const latest = callbacks.annotation(editing.id);
      const range = latest ? callbacks.rangeFor(latest) : null;
      if (range) {
        const rect = range.getBoundingClientRect();
        const scroller = elementOf(range.startContainer)?.closest(CHAT_SCROLL);
        if (scroller && isVisible(scroller) && (rect.width > 0 || rect.height > 0)) {
          const bounds = scroller.getBoundingClientRect();
          if (rect.bottom >= bounds.top && rect.top <= bounds.bottom) {
            place(rect, "above");
            return;
          }
        }
      }
      if (!isCommentDirty(editing.original, field.value)) hide();
    }
  };

  const onStoreChange = () => {
    if (removing || mode !== "edit" || !editing) return;
    if (callbacks.annotation(editing.id)) return;
    if (isCommentDirty(editing.original, field.value)) {
      error.textContent = callbacks.t("errors.annotationGone");
      return;
    }
    hide();
  };
  const unsubscribeStore = callbacks.subscribeStore(onStoreChange);

  document.addEventListener("pointerdown", onPointerDown, true);
  document.addEventListener("pointerup", onPointerUp, true);
  document.addEventListener("keyup", onKeyUp, true);
  document.addEventListener("selectionchange", onSelectionChange);
  window.addEventListener("scroll", onViewportChange, true);
  window.addEventListener("resize", onViewportChange);

  return {
    element: host,
    openEdit,
    openSelectionComment: (agentId) => fromShortcut(agentId, false),
    quickAddSelection: (agentId) => fromShortcut(agentId, true),
    isOpen: () => mode === "card" || mode === "edit",
    dispose() {
      disposed = true;
      unsubscribeStore();
      window.clearTimeout(scheduled);
      window.clearTimeout(flash);
      document.removeEventListener("pointerdown", onPointerDown, true);
      document.removeEventListener("pointerup", onPointerUp, true);
      document.removeEventListener("keyup", onKeyUp, true);
      document.removeEventListener("selectionchange", onSelectionChange);
      window.removeEventListener("scroll", onViewportChange, true);
      window.removeEventListener("resize", onViewportChange);
      panel.removeEventListener("mousedown", onPanelPointerDown);
      panel.removeEventListener("click", onPanelClick);
      field.removeEventListener("keydown", onFieldKeyDown);
      field.removeEventListener("input", updateSubmitTone);
      callbacks.setDraft(null);
      callbacks.setActive(null);
      host.remove();
    },
  };
}

/**
 * The live selection as a capture, or null unless it is non-empty, sits inside
 * one reply body, and the reply's chat belongs to a host this plugin runs on.
 */
function readSelection(ignore: any, callbacks: SelectionCallbacks): Pending | null {
  const selection = window.getSelection();
  if (!selection || selection.isCollapsed || selection.rangeCount !== 1) return null;
  const selectionText = String(selection.toString());
  const preview = selectionText.trim();
  if (!preview) return null;

  const range = selection.getRangeAt(0);
  const start = elementOf(range.startContainer);
  if (!start || ignore.contains(start)) return null;
  const reply = replyOf(range.startContainer);
  const endReply = replyOf(range.endContainer);
  if (!reply || !endReply || endReply.root !== reply.root) return null;

  const agentId = agentIdFor(reply.row);
  if (!agentId || !callbacks.canAnnotate(agentId)) return null;

  const rects = Array.from(range.getClientRects()) as any[];
  const bounds = range.getBoundingClientRect();
  const first = rects[0] ?? bounds;
  const last = rects[rects.length - 1] ?? bounds;
  if (first.width === 0 && first.height === 0) return null;

  const index = indexText(reply.root);
  const from = offsetIn(reply.root, range.startContainer, range.startOffset);
  const to = offsetIn(reply.root, range.endContainer, range.endOffset);
  const rangeText = String(range.toString());
  const context = buildQuoteContext(extractBlocks(index), index.text, from, to);

  return {
    capture: {
      agentId,
      messageId: reply.messageId,
      rowIndex: rowIndexOf(reply.row),
      // Without the host's copy handler (a plugin row with no `assistant-message`),
      // the selection's own text keeps line breaks that the joined text nodes lose.
      quote: hostMarkdown(start) ?? selectionText,
      code: codeOf(range),
      context,
      anchor: captureAnchor(index.text, from, to),
      rangeText,
      preview,
    },
    range: range.cloneRange(),
    first,
    last,
    anchorElement: start,
  };
}

/** The delete shortcut as the platform writes it. */
function deleteShortcut(): string {
  const platform = String(window.navigator?.userAgentData?.platform ?? window.navigator?.platform ?? "");
  return /mac|iphone|ipad/i.test(platform) ? "⌘⌫" : "Ctrl+Backspace";
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(Math.max(value, min), Math.max(min, max));
}
