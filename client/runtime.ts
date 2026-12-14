import type { PluginAttachmentItem } from "@getpaseo/plugin";
import type { PluginClientContext } from "@getpaseo/plugin/client";
import { copyText } from "@getpaseo/plugin/client/ui";
import { CHIP_URL, reportFocusRpc } from "../shared/contracts";
import { chipTitle, formatForAgent } from "../shared/format";
import { installHighlights, type HighlightLayer } from "./dom/highlights";
import {
  agentIdFor,
  attachmentLabelOf,
  CHAT_SCROLL,
  focusedAgentId,
  isPluginChipRemove,
  isWeb,
  pluginChipOf,
  sentAttachmentCards,
  sentCardOf,
  sentMessageRows,
  visibleAgentIds,
} from "./dom/host";
import { installJump } from "./dom/jump";
import { installPreview, type PreviewLayer, type PreviewTarget } from "./dom/preview";
import { installSelection, type Capture, type SelectionLayer, type TextKey } from "./dom/selection";
import { installToast, type ToastLayer } from "./dom/toast";
import { installTray, type TrayLayer } from "./dom/tray";
import { planRestore, planRewrite, withChipUrl } from "./edit-plan";
import { messages } from "./i18n";
import { resources } from "./i18n-resources";
import { identifierNumber, parseSubtitle, previewFromAgentText, previewFromAnnotation } from "./preview-plan";
import type { OwnAttachment } from "./jump-plan";
import { SOURCE_ID } from "./source";
import {
  AnnotationCache,
  AnnotationStore,
  BIND_WINDOW_MS,
  SentHistory,
  type Annotation,
  type KeyValueStorage,
  type SentCard,
} from "./store";

/*
 * Ties the DOM layers to the composer.
 *
 * Paseo runs one client instance of this plugin per connected host that has
 * it installed, all in the same window. The selection bar, the highlights and
 * the store are shared through `globalThis`, so there is one bar and one set
 * of badges; each instance answers for the chats of its own host.
 */

declare const window: any;
declare const document: any;
declare const localStorage: KeyValueStorage | undefined;

const SYNC_EVERY_MS = 1000;
const GLOBAL_KEY = "__paseoAnnotateShared_v1";
/** Rows seen this long ago are forgotten; they are long past binding. */
const SEEN_TTL_MS = 10 * 60_000;
/** The source title in every app language: a card sent before a language switch still matches. */
const SOURCE_TITLES = [...new Set(Object.values(resources).map((resource) => resource.source.title))];

type AttachmentItem = PluginAttachmentItem;

/** A chip deleted from the edit card, kept for Undo. */
interface DeletedChip {
  annotation: Annotation;
  item: AttachmentItem;
  /** This plugin's chip order right before the delete. */
  before: string[];
}

interface Instance {
  token: string;
  owns(agentId: string): boolean;
  add(capture: Capture, comment: string): string | null;
  edit(id: string, comment: string): string | null;
  /** Removes the chip and the annotation. Resolves to what Undo needs, or an error message. */
  remove(id: string): DeletedChip | string;
  /** Puts a deleted chip back, with `comment` when given. Resolves to an error message, or null. */
  restore(deleted: DeletedChip, comment: string | null): string | null;
  /** The text of the one picker chip with this title, or null when none or several have it. */
  pickerText(agentId: string, title: string): string | null;
  /**
   * This plugin's chips in the agent's composer, or null when this host has no
   * composer for it. Missing on an instance registered by an older bundle.
   */
  ownAttachments?(agentId: string): OwnAttachment[] | null;
  t(key: TextKey | "toast.undo"): string;
  deletedText(number: number): string;
}

interface Shared {
  store: AnnotationStore;
  cache: AnnotationCache;
  /** Missing on an object made by an older bundle; `startUi` fills it in. */
  sent?: SentHistory;
  /** When each sent message row was first seen, by agent and row id. */
  seen?: Map<string, number>;
  instances: Map<string, Instance>;
  nextToken: number;
  highlights: HighlightLayer | null;
  selection: SelectionLayer | null;
  jump: (() => void) | null;
  preview?: PreviewLayer | null;
  toast?: ToastLayer | null;
  tray?: TrayLayer | null;
}

function storage(): KeyValueStorage | null {
  try {
    return typeof localStorage === "undefined" ? null : localStorage;
  } catch {
    return null;
  }
}

function shared(): Shared {
  const scope = globalThis as unknown as Record<string, Shared | undefined>;
  let value = scope[GLOBAL_KEY];
  if (!value) {
    value = {
      store: new AnnotationStore(),
      cache: new AnnotationCache(storage()),
      instances: new Map(),
      nextToken: 0,
      highlights: null,
      selection: null,
      jump: null,
    };
    scope[GLOBAL_KEY] = value;
  }
  return value;
}

function ownerOf(state: Shared, agentId: string): Instance | null {
  for (const instance of state.instances.values()) if (instance.owns(agentId)) return instance;
  return null;
}

function anyInstance(state: Shared): Instance | null {
  return state.instances.values().next().value ?? null;
}

const acceptsSubtitle = (subtitle: string) => parseSubtitle(subtitle, SOURCE_TITLES) !== null;

const titleOf = (annotation: Annotation) => annotation.title ?? chipTitle(annotation.rangeText);

/** The annotation number on a chip or card subtitle, or null for a picker chip or another source. */
function subtitleNumber(subtitle: string): number | null {
  const parsed = parseSubtitle(subtitle, SOURCE_TITLES);
  return parsed ? identifierNumber(parsed.identifier) : null;
}

/** The sent card under `node` and the annotation pinned to it, if any. */
function sentAnnotationAt(state: Shared, node: any): { annotation: Annotation; card: any; label: string } | null {
  const found = sentCardOf(node, acceptsSubtitle);
  if (!found || !state.sent) return null;
  const agentId = agentIdFor(found.row);
  const number = subtitleNumber(found.card.subtitle);
  if (!agentId || number === null) return null;
  const annotation = state.sent.lookup(agentId, found.messageId).find((item) => item.number === number);
  return annotation ? { annotation, card: found.card.card, label: found.card.subtitle } : null;
}

/** What the hover preview shows for the chip or sent card under `node`. */
function previewAt(state: Shared, node: any): PreviewTarget | null {
  const chip = pluginChipOf(node);
  if (!chip) {
    const sent = sentAnnotationAt(state, node);
    return sent ? { anchor: sent.card, data: previewFromAnnotation(sent.annotation, sent.label) } : null;
  }
  const label = attachmentLabelOf(chip);
  const parsed = label ? parseSubtitle(label.subtitle, SOURCE_TITLES) : null;
  const agentId = agentIdFor(chip);
  if (!label || !parsed || !agentId) return null;
  const number = identifierNumber(parsed.identifier);
  if (number !== null) {
    const annotation = state.store.forAgent(agentId).find((item) => item.number === number);
    return annotation ? { anchor: chip, data: previewFromAnnotation(annotation, label.subtitle) } : null;
  }
  const text = ownerOf(state, agentId)?.pickerText(agentId, label.title) ?? null;
  const data = text ? previewFromAgentText(text, label.subtitle) : null;
  return data ? { anchor: chip, data } : null;
}

/**
 * Pins the quote cards of a just-sent message to the chips that left the
 * composer. Only the newest user message of a chat is a candidate, and only
 * shortly after it first appeared; see `SentHistory.bind`.
 */
function bindSentMessages(state: Shared): void {
  const sent = state.sent;
  const seen = state.seen;
  if (!sent || !seen) return;
  const now = Date.now();
  const rows = sentMessageRows();
  // The newest user message of each chat: the highest list position, or the
  // last in document order when the list does not number its rows.
  const newest = new Map<any, { row: any; index: number | null }>();
  for (const { row, index } of rows) {
    const scroller = row.closest(CHAT_SCROLL);
    if (!scroller) continue;
    const best = newest.get(scroller);
    if (!best || index === null || best.index === null || index >= best.index) newest.set(scroller, { row, index });
  }
  for (const { row, messageId } of rows) {
    const agentId = agentIdFor(row);
    if (!agentId) continue;
    const seenKey = `${agentId}\n${messageId}`;
    let seenAt = seen.get(seenKey);
    if (seenAt === undefined) {
      seenAt = now;
      seen.set(seenKey, now);
    }
    if (now - seenAt > BIND_WINDOW_MS * 2 || sent.isBound(agentId, messageId)) continue;
    const scroller = row.closest(CHAT_SCROLL);
    if (scroller && newest.get(scroller)?.row !== row) continue;
    const cards: SentCard[] = [];
    for (const card of sentAttachmentCards(row, acceptsSubtitle)) {
      const number = subtitleNumber(card.subtitle);
      if (number !== null) cards.push({ number, title: card.title });
    }
    if (cards.length > 0) sent.bind(agentId, messageId, cards, seenAt);
  }
  for (const [seenKey, at] of seen) if (now - at > SEEN_TTL_MS) seen.delete(seenKey);
}

/**
 * Builds the shared UI with this bundle's code. Called by every instance that
 * starts: on a reload or upgrade the new bundle starts before the old one stops,
 * so the newest code takes over the UI and the store, keeping the annotations.
 */
function startUi(state: Shared): void {
  stopUi(state);
  const store = new AnnotationStore();
  for (const item of state.store.list()) store.add(item);
  state.store = store;
  state.cache = new AnnotationCache(storage());
  state.sent = new SentHistory(storage(), titleOf);
  state.seen ??= new Map();
  let selection: SelectionLayer | null = null;
  const toast = installToast();
  const highlights = installHighlights(store, "0", {
    onBadgeClick(id) {
      const item = store.get(id);
      if (item) selection?.openEdit(item);
    },
    badgeLabel: () => anyInstance(state)?.t("badge.edit") ?? "",
  });
  selection = installSelection({
    t: (key) => anyInstance(state)?.t(key) ?? key,
    canAnnotate: (agentId) => ownerOf(state, agentId) !== null,
    add(capture, comment) {
      const owner = ownerOf(state, capture.agentId);
      return owner ? owner.add(capture, comment) : (anyInstance(state)?.t("errors.noComposer") ?? "");
    },
    edit(id, comment) {
      const item = store.get(id);
      if (!item) return anyInstance(state)?.t("errors.annotationGone") ?? "";
      const owner = state.instances.get(item.owner) ?? ownerOf(state, item.agentId);
      return owner ? owner.edit(id, comment) : (anyInstance(state)?.t("errors.noComposer") ?? "");
    },
    remove(id, draft, from) {
      const item = store.get(id);
      if (!item) return anyInstance(state)?.t("errors.annotationGone") ?? "";
      const owner = state.instances.get(item.owner) ?? ownerOf(state, item.agentId);
      if (!owner) return anyInstance(state)?.t("errors.noComposer") ?? "";
      const deleted = owner.remove(id);
      if (typeof deleted === "string") return deleted;
      state.tray?.update();
      toast.show({
        text: owner.deletedText(deleted.annotation.number),
        actionLabel: owner.t("toast.undo"),
        onAction() {
          const restorer = state.instances.get(owner.token) ?? ownerOf(state, deleted.annotation.agentId);
          restorer?.restore(deleted, draft);
          state.tray?.update();
        },
        around: from.around,
        paletteFrom: from.paletteFrom,
      });
      return null;
    },
    copy: copyText,
    setDraft: (range) => highlights.setDraft(range),
    setActive: (id) => highlights.setActive(id),
    rangeFor: (annotation) => highlights.rangeFor(annotation),
    annotation: (id) => store.get(id),
    isBadgeEvent: (event) => event.target === highlights.element,
    subscribeStore: (listener) => store.subscribe(listener),
  });
  highlights.ignore(selection.element);
  const preview = installPreview({
    resolve: (node) => previewAt(state, node),
    isRemoveButton: isPluginChipRemove,
    blocked: () => selection?.isOpen() ?? false,
  });
  highlights.ignore(preview.element);
  highlights.ignore(toast.element);
  state.highlights = highlights;
  state.selection = selection;
  state.preview = preview;
  state.toast = toast;
  state.tray = installTray({
    isQuoteChip: (chip) => {
      const label = attachmentLabelOf(chip);
      return Boolean(label && acceptsSubtitle(label.subtitle));
    },
  });
  state.jump = installJump({
    sourceTitle: () => anyInstance(state)?.t("source.title") ?? "",
    sourceTitles: SOURCE_TITLES,
    ownAttachments: (agentId) => {
      // During a reload an older bundle's instance of the same host may come first; skip it.
      for (const instance of state.instances.values()) {
        const items = instance.ownAttachments?.(agentId);
        if (items) return items;
      }
      return null;
    },
    find: (agentId, number) => state.store.forAgent(agentId).find((item) => item.number === number),
    findSent: (node) => sentAnnotationAt(state, node),
    highlights,
  });
}

function stopUi(state: Shared): void {
  state.jump?.();
  state.jump = null;
  state.preview?.dispose();
  state.toast?.dispose();
  state.tray?.dispose();
  state.selection?.dispose();
  state.highlights?.dispose();
  state.preview = null;
  state.toast = null;
  state.tray = null;
  state.selection = null;
  state.highlights = null;
}

/** Runs the DOM side for one plugin instance. Returns its cleanup. */
export function installAnnotations(client: PluginClientContext): () => void {
  if (!isWeb()) return () => {};
  const state = shared();
  const token = `h${state.nextToken++}`;

  const composerOf = (agentId: string) => client.composers({ agentId })[0] ?? null;

  const instance: Instance = {
    token,
    owns: (agentId) => composerOf(agentId) !== null,
    t: (key) => client.i18n.t(messages, key),
    deletedText: (number) => client.i18n.t(messages, "toast.deleted", { number }),
    add(capture, comment) {
      const composer = composerOf(capture.agentId);
      if (!composer) return client.i18n.t(messages, "errors.noComposer");
      const annotation: Annotation = {
        id: newId(),
        owner: token,
        agentId: capture.agentId,
        number: state.store.nextNumber(capture.agentId),
        messageId: capture.messageId,
        rowIndex: capture.rowIndex,
        quote: capture.quote,
        code: capture.code,
        context: capture.context,
        comment: comment.trim(),
        anchor: capture.anchor,
        rangeText: capture.rangeText,
        preview: capture.preview,
        title: chipTitle(capture.preview),
        createdAt: Date.now(),
      };
      try {
        composer.addAttachment({
          sourceId: SOURCE_ID,
          item: {
            id: annotation.id,
            identifier: String(annotation.number),
            title: annotation.title!,
            url: CHIP_URL,
            text: formatForAgent(annotation),
            resourceType: "annotation",
          },
        });
      } catch (cause) {
        return cause instanceof Error ? cause.message : String(cause);
      }
      state.store.add(annotation);
      state.cache.put(annotation);
      state.tray?.update();
      return null;
    },
    edit(id, comment) {
      const existing = state.store.get(id);
      if (!existing) return client.i18n.t(messages, "errors.annotationGone");
      const composer = composerOf(existing.agentId);
      if (!composer) return client.i18n.t(messages, "errors.noComposer");
      const ownItems = composer.attachments
        .filter((chip) => chip.sourceId === SOURCE_ID)
        .map((chip) => chip.item);
      const updated: Annotation = { ...existing, comment };
      const rewrite = planRewrite(ownItems, id, formatForAgent(updated));
      if (!rewrite) return client.i18n.t(messages, "errors.annotationGone");
      const plan = withChipUrl(rewrite, CHIP_URL);
      let firstError: string | null = null;
      for (const itemId of plan.removeIds) {
        try {
          composer.removeAttachment({ sourceId: SOURCE_ID, itemId });
        } catch (cause) {
          firstError ??= cause instanceof Error ? cause.message : String(cause);
        }
      }
      for (const item of plan.addItems) {
        try {
          composer.addAttachment({ sourceId: SOURCE_ID, item });
        } catch (cause) {
          firstError ??= cause instanceof Error ? cause.message : String(cause);
        }
      }
      if (firstError) return firstError;
      const stored = state.store.update(id, { comment });
      if (stored) state.cache.put(stored);
      return null;
    },
    remove(id) {
      const existing = state.store.get(id);
      if (!existing) return client.i18n.t(messages, "errors.annotationGone");
      const composer = composerOf(existing.agentId);
      if (!composer) return client.i18n.t(messages, "errors.noComposer");
      const ownItems = composer.attachments
        .filter((chip) => chip.sourceId === SOURCE_ID)
        .map((chip) => chip.item);
      const item = ownItems.find((candidate) => candidate.id === id);
      if (!item) return client.i18n.t(messages, "errors.annotationGone");
      try {
        composer.removeAttachment({ sourceId: SOURCE_ID, itemId: id });
      } catch (cause) {
        return cause instanceof Error ? cause.message : String(cause);
      }
      // The numbers of the chips left stay as they are (ADR-002).
      state.store.remove(id);
      state.cache.delete([id]);
      return { annotation: existing, item: { ...item }, before: ownItems.map((candidate) => candidate.id) };
    },
    restore(deleted, comment) {
      if (state.store.get(deleted.annotation.id)) return null;
      const agentId = deleted.annotation.agentId;
      const composer = composerOf(agentId);
      if (!composer) return client.i18n.t(messages, "errors.noComposer");
      let annotation: Annotation = { ...deleted.annotation, owner: token, comment: comment ?? deleted.annotation.comment };
      // Every chip was cleared and new ones took the number in the meantime: take the next one.
      if (state.store.forAgent(agentId).some((item) => item.number === annotation.number)) {
        annotation = { ...annotation, number: state.store.nextNumber(agentId) };
      }
      const restored: AttachmentItem = {
        ...deleted.item,
        identifier: String(annotation.number),
        text: formatForAgent(annotation),
      };
      const ownItems = composer.attachments
        .filter((chip) => chip.sourceId === SOURCE_ID)
        .map((chip) => chip.item);
      const restorePlan = planRestore(ownItems, deleted.before, restored);
      if (!restorePlan) return null;
      const plan = withChipUrl(restorePlan, CHIP_URL);
      let firstError: string | null = null;
      for (const itemId of plan.removeIds) {
        try {
          composer.removeAttachment({ sourceId: SOURCE_ID, itemId });
        } catch (cause) {
          firstError ??= cause instanceof Error ? cause.message : String(cause);
        }
      }
      for (const item of plan.addItems) {
        try {
          composer.addAttachment({ sourceId: SOURCE_ID, item });
        } catch (cause) {
          firstError ??= cause instanceof Error ? cause.message : String(cause);
        }
      }
      // `attachments` is a snapshot taken when the composer was looked up: look it up again.
      const after = composerOf(agentId);
      if (!after?.attachments.some((chip) => chip.sourceId === SOURCE_ID && chip.item.id === annotation.id)) {
        return firstError ?? client.i18n.t(messages, "errors.noComposer");
      }
      state.store.add(annotation);
      state.cache.put(annotation);
      return firstError;
    },
    pickerText(agentId, title) {
      const composer = composerOf(agentId);
      if (!composer) return null;
      const matches = composer.attachments.filter(
        (chip) => chip.sourceId === SOURCE_ID && !state.store.get(chip.item.id) && chip.item.title === title,
      );
      return matches.length === 1 ? (matches[0]!.item.text ?? null) : null;
    },
    ownAttachments(agentId) {
      const composer = composerOf(agentId);
      if (!composer) return null;
      return composer.attachments
        .filter((chip) => chip.sourceId === SOURCE_ID)
        .map((chip) => ({ identifier: chip.item.identifier, title: chip.item.title }));
    },
  };

  /** Matches the store to this host's composers. Composers are local state, so this is cheap. */
  const sync = () => {
    const agentIds = new Set([...state.store.agentIds(token), ...state.cache.agentIds(), ...visibleAgentIds()]);
    for (const agentId of agentIds) {
      const composer = composerOf(agentId);
      // Unknown here: another host's chat, or one still loading. Leave it alone.
      if (!composer) continue;
      const chips = composer.attachments.filter((chip) => chip.sourceId === SOURCE_ID).map((chip) => ({ id: chip.item.id }));
      const removed = state.store.reconcile(token, agentId, chips, (id) => state.cache.get(id));
      state.cache.delete(removed.map((item) => item.id));
      // Sent or removed with X: kept briefly so a sent message's cards can find theirs.
      state.sent?.record(removed);
    }
    bindSentMessages(state);
    state.tray?.update();
    reportFocus();
  };

  // The attachment picker ranks the chat on screen first. Only this host's chats count.
  let focused: string | null = null;
  const reportFocus = () => {
    const focusedId = focusedAgentId();
    const candidates = focusedId ? [focusedId, ...visibleAgentIds()] : visibleAgentIds();
    const agentId = candidates.find((id) => composerOf(id) !== null) ?? null;
    if (agentId === focused) return;
    focused = agentId;
    void client.rpc(reportFocusRpc, { agentId }).catch(() => {
      focused = null;
    });
  };

  // X on a chip and sending both clear chips on a click or Enter; check right after.
  let soon = 0;
  let later = 0;
  const syncSoon = () => {
    window.clearTimeout(soon);
    window.clearTimeout(later);
    soon = window.setTimeout(sync, 0);
    later = window.setTimeout(sync, 150);
  };
  const onPointerUp = () => syncSoon();
  const onKeyDown = (event: any) => {
    if (event.key === "Enter") syncSoon();
  };
  document.addEventListener("pointerup", onPointerUp, true);
  document.addEventListener("keydown", onKeyDown, true);
  const timer = window.setInterval(sync, SYNC_EVERY_MS);

  state.instances.set(token, instance);
  startUi(state);
  sync();

  return () => {
    window.clearInterval(timer);
    window.clearTimeout(soon);
    window.clearTimeout(later);
    document.removeEventListener("pointerup", onPointerUp, true);
    document.removeEventListener("keydown", onKeyDown, true);
    state.instances.delete(token);
    state.store.dropOwner(token);
    if (state.instances.size === 0) {
      stopUi(state);
      // A reloaded or upgraded bundle starts from fresh objects, not this bundle's.
      delete (globalThis as unknown as Record<string, unknown>)[GLOBAL_KEY];
    }
  };
}

function newId(): string {
  const crypto = (globalThis as { crypto?: { randomUUID?: () => string } }).crypto;
  if (crypto?.randomUUID) return crypto.randomUUID();
  return `a${Date.now().toString(36)}${Math.random().toString(36).slice(2, 10)}`;
}
