import type { RpcInput, RpcOutput } from "@getpaseo/plugin";
import type { PluginHandlerContext } from "@getpaseo/plugin/server";
import { CHIP_URL, type reportFocusRpc, type searchRpc } from "../shared/contracts";
import { chipTitle, formatForAgent, plainText } from "../shared/format";
import { asQuote, paragraphKey, splitParagraphs, withoutPaseoMarkup } from "../shared/paragraphs";

/*
 * The attachment picker: paragraphs of earlier replies, searched by text.
 *
 * Paseo sends only the query, so the daemon cannot tell which chat opened the
 * picker. Desktop and web clients report the agent on screen; that report only
 * ranks the same caller's results. Everything is read through the caller's own
 * `context.paseo`, so a reported agent the caller may not read yields nothing.
 * Every result names its chat in the subtitle.
 */

const FOCUS_TTL_MS = 5 * 60_000;
const MAX_FOCUS_ENTRIES = 256;
const MAX_AGENT_ID_LENGTH = 256;
const RECENT_AGENTS = 3;
const TIMELINE_LIMIT = 200;
/** Timeline pages read per agent. Runs of tool calls can fill whole pages. */
const MAX_PAGES = 3;
/** Enough recent entries to fill the picker when nothing is typed, on hosts without `pages()`. */
const RECENT_LIMIT = 60;
const MAX_RESULTS = 20;
/** Chips from the picker carry no number; this mark fills the subtitle slot. */
export const PICKER_IDENTIFIER = "¶";

/** The one caller of Paseo 0.22, whose handlers get no account. A symbol never equals a caller's key. */
const LEGACY_CALLER = Symbol("legacy caller");

/** The agent each caller has on screen, least recently reported first. */
const focusByCaller = new Map<string | typeof LEGACY_CALLER, { agentId: string; at: number }>();

/**
 * Whose focus this is: the account and its session. Null when the host names a
 * caller but not fully; such a caller gets no hint rather than a shared one.
 */
function callerKey(context: PluginHandlerContext): string | typeof LEGACY_CALLER | null {
  if (!context) return null;
  if (!("account" in context) && !("origin" in context)) return LEGACY_CALLER;
  const { account, origin } = context as Partial<PluginHandlerContext>;
  const ids: unknown[] = [account?.id, origin?.sessionId];
  return ids.every((id) => typeof id === "string" && id.trim()) ? JSON.stringify(ids) : null;
}

function dropExpiredFocus(): void {
  const now = Date.now();
  for (const [key, { at }] of focusByCaller) if (now - at >= FOCUS_TTL_MS) focusByCaller.delete(key);
}

export function reportFocus(
  { agentId }: RpcInput<typeof reportFocusRpc>,
  context: PluginHandlerContext,
): RpcOutput<typeof reportFocusRpc> {
  dropExpiredFocus();
  const key = callerKey(context);
  if (key === null) return { ok: true };
  // Deleting first moves a renewed caller to the end, away from eviction.
  focusByCaller.delete(key);
  if (!agentId?.trim() || agentId.length > MAX_AGENT_ID_LENGTH) return { ok: true };
  focusByCaller.set(key, { agentId, at: Date.now() });
  for (const oldest of focusByCaller.keys()) {
    if (focusByCaller.size <= MAX_FOCUS_ENTRIES) break;
    focusByCaller.delete(oldest);
  }
  return { ok: true };
}

function focusOf(context: PluginHandlerContext): string | null {
  dropExpiredFocus();
  const key = callerKey(context);
  return key === null ? null : (focusByCaller.get(key)?.agentId ?? null);
}

export async function search(
  { query }: RpcInput<typeof searchRpc>,
  context: PluginHandlerContext,
): Promise<RpcOutput<typeof searchRpc>> {
  const { paseo } = context;
  const needle = query.trim().toLowerCase();
  const items: RpcOutput<typeof searchRpc>["items"] = [];
  const seen = new Set<string>();

  /** Adds the matches among one page's paragraphs until the picker is full. */
  const collect = (agent: Candidate, paragraphs: readonly string[]) => {
    for (const paragraph of paragraphs) {
      if (items.length >= MAX_RESULTS) return;
      const plain = plainText(paragraph);
      if (!plain.trim()) continue;
      // Match what the reader saw as well as the Markdown source.
      if (needle && !plain.toLowerCase().includes(needle) && !paragraph.toLowerCase().includes(needle)) continue;
      const id = `p-${agent.id}-${paragraphKey(paragraph)}`;
      if (seen.has(id)) continue;
      seen.add(id);
      items.push({
        id,
        identifier: PICKER_IDENTIFIER,
        title: chipTitle(plain, 60),
        ...(agent.title ? { subtitle: agent.title } : {}),
        url: CHIP_URL,
        text: formatForAgent({ number: null, ...asQuote(paragraph), comment: "" }),
        resourceType: "annotation",
      });
    }
  };
  // An empty query shows only the first chat that has replies.
  const done = () => items.length >= MAX_RESULTS || (!needle && items.length > 0);

  // One chat and one page at a time, so nothing is read once the picker is full.
  for (const [index, agent] of (await candidateAgents(paseo, focusOf(context))).entries()) {
    const before = items.length;
    try {
      for await (const page of timelinePages(paseo, agent.id, !needle, index === 0)) {
        collect(agent, replyParagraphs(page));
        if (done()) break;
      }
    } catch (error) {
      // Refused, perhaps since the first page: nothing of this chat may be shown.
      // Any other failure keeps what earlier pages gave. Either way, on to the next chat.
      if (isAccessDenied(error)) for (const item of items.splice(before)) seen.delete(item.id);
    }
    if (done()) break;
  }
  return { items };
}

/** The daemon's permission gate, by code: the class and the wording differ between releases. */
function isAccessDenied(error: unknown): boolean {
  return (error as { code?: unknown } | null | undefined)?.code === "access_denied";
}

type Paseo = PluginHandlerContext["paseo"];
type Timeline = ReturnType<Paseo["agents"]["ref"]>["timeline"];
type TimelinePage = Awaited<ReturnType<Timeline["refetch"]>>;
type Candidate = { id: string; title: string };

/** The chat on screen, then the most recent ones. */
async function candidateAgents(paseo: Paseo, hinted: string | null): Promise<Candidate[]> {
  let recent: Candidate[] = [];
  try {
    const list = await paseo.agents.list({
      sort: [{ key: "updated_at", direction: "desc" }],
      page: { limit: RECENT_AGENTS + 1 },
    });
    recent = list.entries.map((entry) => ({ id: entry.agent.id, title: entry.agent.title ?? "" }));
  } catch {
    // Listing failed; the chat on screen can still be searched.
  }
  if (!hinted) return recent.slice(0, RECENT_AGENTS);
  const own = recent.find((agent) => agent.id === hinted) ?? { id: hinted, title: "" };
  return [own, ...recent.filter((agent) => agent.id !== hinted)].slice(0, RECENT_AGENTS + 1);
}

/** Up to `MAX_PAGES` pages of the agent's timeline, newest page first. */
async function* timelinePages(
  paseo: Paseo,
  agentId: string,
  browsing: boolean,
  first: boolean,
): AsyncGenerator<TimelinePage, void, undefined> {
  const timeline: Omit<Timeline, "pages"> & Partial<Pick<Timeline, "pages">> = paseo.agents.ref(agentId).timeline;
  const window = { direction: "tail", projection: "projected" } as const;
  // Only a missing method means an older host. An error from `pages()` is an answer.
  if (typeof timeline.pages === "function") {
    let count = 0;
    for await (const page of timeline.pages({ ...window, limit: TIMELINE_LIMIT })) {
      yield page;
      count += 1;
      if (count >= MAX_PAGES) return;
    }
    return;
  }
  // Paseo 0.22 before `pages()`: one window from the end.
  if (!browsing) {
    yield await timeline.refetch({ ...window, limit: TIMELINE_LIMIT });
    return;
  }
  // The chat on screen comes first. A run of tool calls can push its replies past the
  // recent window, so look further back before moving on to another chat.
  try {
    yield await timeline.refetch({ ...window, limit: RECENT_LIMIT });
  } catch (error) {
    if (!first) throw error;
  }
  if (first) yield await timeline.refetch({ ...window, limit: TIMELINE_LIMIT });
}

/** Paragraphs of one page's replies, newest first. */
function replyParagraphs(page: TimelinePage): string[] {
  const replies: string[] = [];
  for (const entry of page.entries) {
    if (entry.item.type !== "assistant_message") continue;
    const text = withoutPaseoMarkup(entry.item.text);
    if (text.trim()) replies.push(text);
  }
  return replies.reverse().flatMap((reply) => splitParagraphs(reply).reverse());
}
