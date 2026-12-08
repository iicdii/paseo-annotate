import type { QuoteContext } from "../shared/format";
import type { Anchor } from "./anchor";

/**
 * Annotations made in this app window, across every host the plugin runs on.
 * No DOM here, so it runs under `node --test`.
 *
 * The composer's attachments are the source of truth. The store adds what the
 * composer cannot hold: the number, and where the text sits in the reply.
 */

export interface Annotation {
  /** Also the attachment item's id. */
  id: string;
  /** The plugin instance (host) that owns the chip. */
  owner: string;
  agentId: string;
  number: number;
  /** The chat row the text came from. */
  messageId: string;
  /** The row's position in the chat list when it was made, a hint for scrolling back to it. */
  rowIndex: number | null;
  quote: string;
  code: { language: string | null } | null;
  /** Disambiguation context sent to the agent when the quote repeats or is short. */
  context?: QuoteContext | null;
  comment: string;
  anchor: Anchor;
  /** `range.toString()` when it was made: a cheap check that a live range still holds. */
  rangeText: string;
  createdAt: number;
}

export interface LiveChip {
  id: string;
}

type Listener = () => void;

export class AnnotationStore {
  private readonly items = new Map<string, Annotation>();
  /** Last number used per agent. Back to 0 when the agent has no chips left. */
  private readonly counters = new Map<string, number>();
  private readonly listeners = new Set<Listener>();

  list(): Annotation[] {
    return [...this.items.values()].sort((a, b) => a.createdAt - b.createdAt);
  }

  forAgent(agentId: string): Annotation[] {
    return this.list().filter((item) => item.agentId === agentId);
  }

  get(id: string): Annotation | undefined {
    return this.items.get(id);
  }

  get size(): number {
    return this.items.size;
  }

  agentIds(owner?: string): string[] {
    const ids = new Set<string>();
    for (const item of this.items.values()) if (!owner || item.owner === owner) ids.add(item.agentId);
    return [...ids];
  }

  /** The number the next chip of this agent gets. */
  nextNumber(agentId: string): number {
    return (this.counters.get(agentId) ?? 0) + 1;
  }

  add(annotation: Annotation): void {
    this.items.set(annotation.id, annotation);
    const counter = this.counters.get(annotation.agentId) ?? 0;
    this.counters.set(annotation.agentId, Math.max(counter, annotation.number));
    this.emit();
  }

  update(id: string, patch: { comment: string }): Annotation | undefined {
    const existing = this.items.get(id);
    if (!existing) return undefined;
    const updated: Annotation = { ...existing, comment: patch.comment };
    this.items.set(id, updated);
    this.emit();
    return updated;
  }

  remove(id: string): Annotation | undefined {
    const item = this.items.get(id);
    if (!item) return undefined;
    this.items.delete(id);
    this.resetIfEmpty(item.agentId);
    this.emit();
    return item;
  }

  /**
   * Matches the store to one agent's chips. Annotations whose chip is gone are
   * removed; chips the store does not know are looked up with `restore`, which
   * covers a reload of the app. Returns the removed annotations.
   */
  reconcile(
    owner: string,
    agentId: string,
    chips: readonly LiveChip[],
    restore: (id: string) => Annotation | undefined,
  ): Annotation[] {
    const live = new Set(chips.map((chip) => chip.id));
    const removed: Annotation[] = [];
    let changed = false;
    for (const item of [...this.items.values()]) {
      if (item.owner !== owner || item.agentId !== agentId || live.has(item.id)) continue;
      this.items.delete(item.id);
      removed.push(item);
      changed = true;
    }
    for (const chip of chips) {
      if (this.items.has(chip.id)) continue;
      const cached = restore(chip.id);
      if (!cached || cached.agentId !== agentId) continue;
      const item = { ...cached, owner };
      this.items.set(item.id, item);
      const counter = this.counters.get(agentId) ?? 0;
      this.counters.set(agentId, Math.max(counter, item.number));
      changed = true;
    }
    if (chips.length === 0) this.counters.delete(agentId);
    else this.resetIfEmpty(agentId);
    if (changed) this.emit();
    return removed;
  }

  /** Drops everything an owner holds, when its plugin instance stops. */
  dropOwner(owner: string): void {
    let changed = false;
    for (const item of [...this.items.values()]) {
      if (item.owner !== owner) continue;
      this.items.delete(item.id);
      this.resetIfEmpty(item.agentId);
      changed = true;
    }
    if (changed) this.emit();
  }

  subscribe(listener: Listener): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  private resetIfEmpty(agentId: string): void {
    for (const item of this.items.values()) if (item.agentId === agentId) return;
    this.counters.delete(agentId);
  }

  private emit(): void {
    for (const listener of this.listeners) listener();
  }
}

// ---------------------------------------------------------------------------
// Cache, so highlights come back after the app reloads with chips still in drafts.

export interface KeyValueStorage {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

export const CACHE_KEY = "paseo-annotate:v1";
const MAX_ENTRIES = 200;
const TTL_MS = 7 * 24 * 60 * 60_000;

/**
 * Read once, then kept in memory; storage is written only when an entry
 * changes. Another window's later writes are not seen, which is fine: each
 * window restores the chips it shows.
 */
export class AnnotationCache {
  private readonly storage: KeyValueStorage | null;
  private readonly now: () => number;
  private entries: Record<string, Annotation> | null = null;

  constructor(storage: KeyValueStorage | null, now: () => number = Date.now) {
    this.storage = storage;
    this.now = now;
  }

  get(id: string): Annotation | undefined {
    const item = this.read()[id];
    return item && this.fresh(item) ? item : undefined;
  }

  agentIds(): string[] {
    return [...new Set(Object.values(this.read()).filter((item) => this.fresh(item)).map((item) => item.agentId))];
  }

  put(annotation: Annotation): void {
    const entries = this.read();
    entries[annotation.id] = annotation;
    this.write(entries);
  }

  delete(ids: readonly string[]): void {
    if (ids.length === 0) return;
    const entries = this.read();
    let changed = false;
    for (const id of ids) {
      if (id in entries) {
        delete entries[id];
        changed = true;
      }
    }
    if (changed) this.write(entries);
  }

  private fresh(item: Annotation): boolean {
    return item.createdAt >= this.now() - TTL_MS;
  }

  private read(): Record<string, Annotation> {
    if (this.entries) return this.entries;
    const entries: Record<string, Annotation> = {};
    try {
      const raw = this.storage?.getItem(CACHE_KEY) ?? null;
      const parsed = raw ? (JSON.parse(raw) as unknown) : null;
      if (parsed && typeof parsed === "object") {
        for (const [id, value] of Object.entries(parsed as Record<string, unknown>)) {
          if (isAnnotation(value) && value.id === id && this.fresh(value)) {
            entries[id] = { ...value, rowIndex: value.rowIndex ?? null, context: value.context ?? null };
          }
        }
      }
    } catch {
      // Unreadable storage: start empty.
    }
    this.entries = entries;
    return entries;
  }

  private write(entries: Record<string, Annotation>): void {
    const kept = Object.values(entries)
      .filter((item) => this.fresh(item))
      .sort((a, b) => b.createdAt - a.createdAt)
      .slice(0, MAX_ENTRIES);
    this.entries = Object.fromEntries(kept.map((item) => [item.id, item]));
    if (!this.storage) return;
    try {
      this.storage.setItem(CACHE_KEY, JSON.stringify(Object.fromEntries(kept.map((item) => [item.id, item]))));
    } catch {
      // Storage full or unavailable: highlights just will not survive a reload.
    }
  }
}

function isAnnotation(value: unknown): value is Annotation {
  if (!value || typeof value !== "object") return false;
  const item = value as Partial<Annotation>;
  const anchor = item.anchor as Partial<Annotation["anchor"]> | null | undefined;
  const code = item.code as unknown;
  return (
    typeof item.id === "string" &&
    typeof item.owner === "string" &&
    typeof item.agentId === "string" &&
    typeof item.messageId === "string" &&
    (item.rowIndex === undefined || item.rowIndex === null || Number.isInteger(item.rowIndex)) &&
    Number.isInteger(item.number) &&
    (item.number as number) > 0 &&
    typeof item.quote === "string" &&
    typeof item.comment === "string" &&
    typeof item.rangeText === "string" &&
    Number.isFinite(item.createdAt) &&
    (code === null || (typeof code === "object" && code !== null)) &&
    (item.context === undefined || item.context === null || isQuoteContext(item.context)) &&
    Boolean(anchor) &&
    typeof anchor!.anchorText === "string" &&
    anchor!.anchorText.length > 0 &&
    typeof anchor!.prefix === "string" &&
    typeof anchor!.suffix === "string" &&
    Number.isInteger(anchor!.startOffset)
  );
}

function isQuoteContext(value: unknown): value is QuoteContext {
  if (!value || typeof value !== "object") return false;
  const ctx = value as Partial<QuoteContext>;
  const match = ctx.match as { index?: unknown; total?: unknown } | null | undefined;
  return (
    (ctx.section === null || typeof ctx.section === "string") &&
    typeof ctx.before === "string" &&
    typeof ctx.after === "string" &&
    (match === null ||
      (typeof match === "object" &&
        match !== null &&
        Number.isInteger(match.index) &&
        (match.index as number) > 0 &&
        Number.isInteger(match.total) &&
        (match.total as number) >= (match.index as number)))
  );
}
