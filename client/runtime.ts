import type { PluginClientContext } from "@getpaseo/plugin/client";
import { copyText } from "@getpaseo/plugin/client/ui";
import { reportFocusRpc } from "../shared/contracts";
import { chipTitle, formatForAgent } from "../shared/format";
import { installHighlights, type HighlightLayer } from "./dom/highlights";
import { focusedAgentId, isWeb, visibleAgentIds } from "./dom/host";
import { installJump } from "./dom/jump";
import { installSelection, type Capture, type SelectionLayer, type TextKey } from "./dom/selection";
import { planRewrite } from "./edit-plan";
import { messages } from "./i18n";
import { SOURCE_ID } from "./source";
import { AnnotationCache, AnnotationStore, type Annotation, type KeyValueStorage } from "./store";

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

interface Instance {
  token: string;
  owns(agentId: string): boolean;
  add(capture: Capture, comment: string): string | null;
  edit(id: string, comment: string): string | null;
  t(key: TextKey): string;
}

interface Shared {
  store: AnnotationStore;
  cache: AnnotationCache;
  instances: Map<string, Instance>;
  nextToken: number;
  highlights: HighlightLayer | null;
  selection: SelectionLayer | null;
  jump: (() => void) | null;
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
  let selection: SelectionLayer | null = null;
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
    copy: copyText,
    setDraft: (range) => highlights.setDraft(range),
    setActive: (id) => highlights.setActive(id),
    rangeFor: (annotation) => highlights.rangeFor(annotation),
    annotation: (id) => store.get(id),
    isBadgeEvent: (event) => event.target === highlights.element,
    subscribeStore: (listener) => store.subscribe(listener),
  });
  highlights.ignore(selection.element);
  state.highlights = highlights;
  state.selection = selection;
  state.jump = installJump({
    sourceTitle: () => anyInstance(state)?.t("source.title") ?? "",
    find: (agentId, number) => state.store.forAgent(agentId).find((item) => item.number === number),
    highlights,
  });
}

function stopUi(state: Shared): void {
  state.jump?.();
  state.jump = null;
  state.selection?.dispose();
  state.highlights?.dispose();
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
        createdAt: Date.now(),
      };
      try {
        composer.addAttachment({
          sourceId: SOURCE_ID,
          item: {
            id: annotation.id,
            identifier: String(annotation.number),
            title: chipTitle(capture.preview),
            url: `paseo-annotate://annotation/${annotation.id}`,
            text: formatForAgent(annotation),
            resourceType: "annotation",
          },
        });
      } catch (cause) {
        return cause instanceof Error ? cause.message : String(cause);
      }
      state.store.add(annotation);
      state.cache.put(annotation);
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
      const plan = planRewrite(ownItems, id, formatForAgent(updated));
      if (!plan) return client.i18n.t(messages, "errors.annotationGone");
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
    }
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
