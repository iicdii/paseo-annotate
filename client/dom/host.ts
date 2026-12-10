/*
 * Everything this plugin assumes about Paseo's own DOM. Paseo has no plugin API
 * for chat text selection, so these selectors are the contract; when a Paseo
 * release renames one, this file is the place to fix.
 *
 * Checked against Paseo 0.18.2 (desktop, Electron 44).
 *
 * `hostMarkdown`, `nearestUnique` and the palette come from paseo-quote by
 * Chechulin Serhii (MIT), https://github.com/keefeere/paseo-quote.
 */

declare const document: any;
declare const window: any;
declare const DataTransfer: any;
declare const ClipboardEvent: any;

/** One chat transcript. Inactive tabs keep theirs mounted with `display: none`. */
export const CHAT_SCROLL = '[data-testid="agent-chat-scroll"]';
/** The React root the app renders into. */
const APP_ROOT = "#root";
/**
 * Layers drawn over the chat: popovers, menus and sheets portal into
 * `#overlay-root` (z-index 1); a modal is marked `aria-modal`.
 */
const OVERLAY_LAYER = '#overlay-root, [aria-modal="true"]';
/** A chat row, positioned by the virtualized list. Its id survives re-renders. */
export const MESSAGE_ROW = "[data-message-id]";
export const MESSAGE_ID_ATTRIBUTE = "data-message-id";
/** The rendered Markdown of an assistant reply, inside a row. */
export const ASSISTANT_MESSAGE = '[data-testid="assistant-message"]';
/** A split-view pane; its tab row names the agent whose chat it shows. */
const PANE = '[data-testid^="workspace-pane-"]';
const ACTIVE_AGENT_TAB = '[data-testid^="workspace-tab-agent_"][aria-selected="true"]';
const AGENT_TAB_PREFIX = "workspace-tab-agent_";
/** The open button of a plugin attachment chip above the message box. Its X is a sibling. */
export const PLUGIN_CHIP = '[data-testid="composer-plugin-resource-attachment-pill"]';
/** The row of attachment chips above the message box (a wrapping flex row, one child per chip). */
export const ATTACHMENT_TRAY = '[data-testid="composer-attachment-tray"]';
/** A sent user message, inside its chat row. Its attachments render as cards with a title and a subtitle. */
export const USER_MESSAGE = '[data-testid="user-message"]';
const BUTTON = 'button, [role="button"]';
/** The virtualized list's position of a row. */
export const ROW_INDEX_ATTRIBUTE = "data-index";
/** Markdown serialization hints on rendered assistant messages. */
const MARKDOWN_TAG_ATTRIBUTE = "data-paseo-markdown-tag";
const CODE_BLOCK = '[data-paseo-markdown-tag="pre"]';
const CODE_SPAN = '[data-paseo-markdown-tag="code"]';
const CODE_LANGUAGE_ATTRIBUTE = "data-paseo-markdown-language";
const BLOCK_TAGS = ["p", "pre", "li", "td", "th", "blockquote", "h1", "h2", "h3", "h4", "h5", "h6"] as const;
const BLOCK = [
  ...BLOCK_TAGS.flatMap((tag) => [tag, `[${MARKDOWN_TAG_ATTRIBUTE}="${tag}"]`]),
  '[role="math"][data-display="block"]',
].join(",");

const ELEMENT_NODE = 1;

export function isWeb(): boolean {
  return typeof document !== "undefined" && typeof window !== "undefined" && Boolean(document.body);
}

export function elementOf(node: any): any | null {
  if (!node) return null;
  return node.nodeType === ELEMENT_NODE ? node : node.parentElement;
}

/**
 * Whether `element` belongs to a layer over the chat: `#overlay-root`, a modal,
 * or a portal beside the app root (React Native Web mounts `<Modal>`, the
 * attachment lightbox among them, in a `body` child of its own).
 */
export function isOverlayLayer(element: any): boolean {
  if (!element?.closest) return false;
  if (element.closest(OVERLAY_LAYER)) return true;
  const app = document.querySelector(APP_ROOT);
  if (!app || element === document.body || element === document.documentElement) return false;
  return !app.contains(element) && document.body.contains(element);
}

export function isVisible(element: any): boolean {
  return Boolean(element) && element.getClientRects().length > 0;
}

/** The reply a node belongs to: its row and the rendered Markdown inside it. */
export function replyOf(node: any): { row: any; root: any; messageId: string } | null {
  const element = elementOf(node);
  const row = element?.closest(MESSAGE_ROW);
  const root = element?.closest(ASSISTANT_MESSAGE);
  if (!row || !root || !row.contains(root)) return null;
  const messageId = row.getAttribute(MESSAGE_ID_ATTRIBUTE);
  return messageId ? { row, root, messageId } : null;
}

/** The visible rendered reply with this row id in this agent's chat, if it is mounted. */
export function findReply(messageId: string, agentId: string): { row: any; root: any } | null {
  const rows = document.querySelectorAll(`[${MESSAGE_ID_ATTRIBUTE}="${window.CSS.escape(messageId)}"]`);
  for (const row of Array.from(rows) as any[]) {
    if (!isVisible(row) || agentIdFor(row) !== agentId) continue;
    const root = row.querySelector(ASSISTANT_MESSAGE);
    if (root) return { row, root };
  }
  return null;
}

/** The row's list position, or null when the list does not expose one. */
export function rowIndexOf(row: any): number | null {
  const value = Number.parseInt(row?.getAttribute(ROW_INDEX_ATTRIBUTE) ?? "", 10);
  return Number.isInteger(value) ? value : null;
}

/** The visible chat transcript in the same pane as `element`. */
export function chatScrollFor(element: any): any | null {
  return nearestUnique(element, CHAT_SCROLL);
}

/** The agent of the pane holding keyboard focus, if it shows a chat. */
export function focusedAgentId(): string | null {
  const active = document.activeElement;
  return active && active !== document.body ? agentIdFor(active) : null;
}

/** The agent whose chat shows `element`, read from the pane's selected tab. */
export function agentIdFor(element: any): string | null {
  return agentIdOf(nearestUnique(element, ACTIVE_AGENT_TAB));
}

/** Agents whose chat is on screen, one per visible pane. */
export function visibleAgentIds(): string[] {
  const ids: string[] = [];
  for (const tab of Array.from(document.querySelectorAll(ACTIVE_AGENT_TAB)) as any[]) {
    const id = isVisible(tab) ? agentIdOf(tab) : null;
    if (id && !ids.includes(id)) ids.push(id);
  }
  return ids;
}

/**
 * The first visible match walking up from `from`, stopping at its pane. Two
 * visible matches at the same level mean two chats share it: no answer beats a
 * wrong one.
 */
function nearestUnique(from: any, selector: string): any | null {
  for (let node = from?.parentElement; node; node = node.parentElement) {
    const visible = (Array.from(node.querySelectorAll(selector)) as any[]).filter(isVisible);
    if (visible.length === 1) return visible[0];
    if (visible.length > 1 || node.matches(PANE)) return null;
  }
  return null;
}

function agentIdOf(tab: any | null): string | null {
  const testId: string | null | undefined = tab?.getAttribute("data-testid");
  return testId?.startsWith(AGENT_TAB_PREFIX) ? testId.slice(AGENT_TAB_PREFIX.length) || null : null;
}

// ---------------------------------------------------------------------------
// Attachment chips and the cards of sent messages.
//
// Both render Paseo's attachment label: an icon, then a column of two one-line
// texts, the title and the subtitle ("Annotation 3"). The subtitle is how a
// card of this plugin is told apart; it carries no id.

/** Title and subtitle texts of an attachment label. */
export interface AttachmentLabelText {
  title: string;
  subtitle: string;
}

/** A sent message's attachment card, matched by its subtitle. */
export interface SentAttachmentCard {
  card: any;
  title: string;
  subtitle: string;
}

/** The plugin chip under `node`, if any. Its X is not part of it. */
export function pluginChipOf(node: any): any | null {
  return elementOf(node)?.closest(PLUGIN_CHIP) ?? null;
}

/** True over a plugin chip's X button, a sibling of the chip in the same wrapper. */
export function isPluginChipRemove(node: any): boolean {
  const button = elementOf(node)?.closest(BUTTON);
  if (!button || button.matches(PLUGIN_CHIP)) return false;
  const wrapper = button.parentElement;
  return Boolean(wrapper && Array.from(wrapper.children).some((child: any) => child !== button && child.matches(PLUGIN_CHIP)));
}

/** The title and subtitle inside a chip or card, read as its last two leaf texts. */
export function attachmentLabelOf(container: any): AttachmentLabelText | null {
  const texts = leafTexts(container);
  if (texts.length < 2) return null;
  const subtitle = texts[texts.length - 1]!;
  const title = texts[texts.length - 2]!;
  return { title: title.textContent.trim(), subtitle: subtitle.textContent.trim() };
}

/** Chat rows of sent user messages that are on screen. */
export function sentMessageRows(): Array<{ row: any; messageId: string; index: number | null }> {
  const rows: Array<{ row: any; messageId: string; index: number | null }> = [];
  for (const message of Array.from(document.querySelectorAll(USER_MESSAGE)) as any[]) {
    const row = message.closest(MESSAGE_ROW);
    const messageId = row?.getAttribute(MESSAGE_ID_ATTRIBUTE);
    if (!row || !messageId || !isVisible(row)) continue;
    rows.push({ row, messageId, index: rowIndexOf(row) });
  }
  return rows;
}

/**
 * The attachment cards of a sent message whose subtitle `accepts`. A card is
 * the frame around the label: the subtitle's column, its label body, then the
 * bordered frame.
 */
export function sentAttachmentCards(row: any, accepts: (subtitle: string) => boolean): SentAttachmentCard[] {
  const message = row.matches?.(USER_MESSAGE) ? row : row.querySelector(USER_MESSAGE);
  if (!message) return [];
  const cards: SentAttachmentCard[] = [];
  for (const subtitle of leafTexts(message)) {
    const text = subtitle.textContent.trim();
    if (!accepts(text)) continue;
    const column = subtitle.parentElement;
    const title = subtitle.previousElementSibling;
    const card = column?.parentElement?.parentElement;
    if (!column || !title || !card || !message.contains(card) || card === message) continue;
    cards.push({ card, title: title.textContent.trim(), subtitle: text });
  }
  return cards;
}

/** The sent card under `node`, with its chat row. */
export function sentCardOf(
  node: any,
  accepts: (subtitle: string) => boolean,
): { card: SentAttachmentCard; row: any; messageId: string } | null {
  const element = elementOf(node);
  const message = element?.closest(USER_MESSAGE);
  const row = message?.closest(MESSAGE_ROW);
  const messageId = row?.getAttribute(MESSAGE_ID_ATTRIBUTE);
  if (!message || !row || !messageId) return null;
  const card = sentAttachmentCards(message, accepts).find((item) => item.card.contains(element));
  return card ? { card, row, messageId } : null;
}

/** Attachment trays on screen, each with its plugin chips. */
export function attachmentTrays(): Array<{ tray: any; chips: any[] }> {
  return (Array.from(document.querySelectorAll(ATTACHMENT_TRAY)) as any[])
    .filter(isVisible)
    .map((tray) => ({ tray, chips: Array.from(tray.querySelectorAll(PLUGIN_CHIP)) as any[] }));
}

/** Elements with text and no child elements, in document order. */
function leafTexts(container: any): any[] {
  const out: any[] = [];
  for (const element of Array.from(container.querySelectorAll("*")) as any[]) {
    if (element.childElementCount === 0 && element.textContent.trim()) out.push(element);
  }
  return out;
}

/** Set when the whole selection sits in one code block or code span. */
export function codeOf(range: any): { language: string | null } | null {
  const common = elementOf(range.commonAncestorContainer);
  const block = common?.closest(CODE_BLOCK) ?? null;
  if (!block && !common?.closest(CODE_SPAN)) return null;
  return { language: block?.getAttribute(CODE_LANGUAGE_ATTRIBUTE) ?? null };
}

/** Innermost block element holding `node` inside `root`, or null when none matches. */
export function blockOf(node: any, root: any): any | null {
  const block = elementOf(node)?.closest(BLOCK) ?? null;
  return block && block !== root && root.contains(block) ? block : null;
}

/** Markdown heading level (1..6) for a block element, or null for non-headings. */
export function headingLevelOf(element: any): number | null {
  const tag = markdownTagOf(element);
  const match = /^h([1-6])$/.exec(tag);
  return match ? Number(match[1]) : null;
}

/** True when a block element represents a fenced code block. */
export function isCodeBlock(element: any): boolean {
  return markdownTagOf(element) === "pre";
}

function markdownTagOf(element: any): string {
  if (!element) return "";
  return String(element.getAttribute?.(MARKDOWN_TAG_ATTRIBUTE) || element.tagName || "").toLowerCase();
}

/**
 * The selection as Markdown, from the host's own copy handler. A synthetic copy
 * event with a private DataTransfer runs that handler without touching the
 * system clipboard. Selections the handler does not own come back null.
 */
export function hostMarkdown(target: any): string | null {
  if (typeof ClipboardEvent === "undefined" || typeof DataTransfer === "undefined") return null;
  try {
    const clipboardData = new DataTransfer();
    const event = new ClipboardEvent("copy", { bubbles: true, cancelable: true, clipboardData });
    target.dispatchEvent(event);
    if (!event.defaultPrevented) return null;
    const text: string = clipboardData.getData("text/plain");
    return text.trim() ? text : null;
  } catch {
    return null;
  }
}

// ---------------------------------------------------------------------------
// Colors, read from the chat itself so popups follow every theme.

type Rgba = [number, number, number, number];

function parseColor(value: string): Rgba | null {
  const match = /rgba?\(([^)]+)\)/.exec(value);
  if (!match) return null;
  const parts = match[1]!.split(/[\s,/]+/).filter(Boolean).map(Number);
  if (parts.length < 3 || parts.some((part) => Number.isNaN(part))) return null;
  return [parts[0]!, parts[1]!, parts[2]!, parts[3] ?? 1];
}

function css([r, g, b]: Rgba, alpha = 1): string {
  return `rgba(${Math.round(r)}, ${Math.round(g)}, ${Math.round(b)}, ${alpha})`;
}

function mix(a: Rgba, b: Rgba, amount: number): Rgba {
  return [a[0] + (b[0] - a[0]) * amount, a[1] + (b[1] - a[1]) * amount, a[2] + (b[2] - a[2]) * amount, 1];
}

function luminance([r, g, b]: Rgba): number {
  return (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255;
}

/**
 * The element popups over `node` take their colors from. Containers in the app
 * do not carry the theme's text color, only text does; and a code span or a
 * link tints its text. So: the enclosing prose block of a reply (any prose
 * block of it inside a code block), or the first text inside a chip or card.
 */
export function paletteAnchorOf(node: any): any {
  const element = elementOf(node);
  if (!element) return node;
  const reply = element.closest(ASSISTANT_MESSAGE);
  if (reply) {
    const block = blockOf(element, reply);
    if (block && !isCodeBlock(block) && !block.closest(CODE_BLOCK)) return block;
    const prose = (Array.from(reply.querySelectorAll(BLOCK)) as any[]).find((candidate) => !isCodeBlock(candidate) && !candidate.closest(CODE_BLOCK));
    return prose ?? element;
  }
  return leafTexts(element)[0] ?? element;
}

/** CSS custom properties for popups placed over `anchor`. */
export function paletteFor(anchor: any): Array<[string, string]> {
  const style = window.getComputedStyle(anchor);
  const foreground = parseColor(style.color) ?? [220, 220, 220, 1];
  let background: Rgba | null = null;
  for (let node = anchor; node && !background; node = node.parentElement) {
    const color = parseColor(window.getComputedStyle(node).backgroundColor);
    if (color && color[3] > 0.95) background = color;
  }
  background ??= luminance(foreground) > 0.5 ? [24, 24, 27, 1] : [250, 250, 250, 1];
  const dark = luminance(background) < 0.5;
  const surface = mix(background, foreground, dark ? 0.07 : 0.025);
  return [
    ["--pa-fg", css(foreground)],
    ["--pa-muted", css(foreground, 0.62)],
    ["--pa-faint", css(foreground, 0.42)],
    ["--pa-border", css(foreground, dark ? 0.16 : 0.14)],
    ["--pa-hover", css(foreground, 0.09)],
    ["--pa-bg", css(surface)],
    ["--pa-field", css(background)],
    ["--pa-primary-fg", css(background)],
    ["--pa-danger", dark ? "#f87171" : "#dc2626"],
    ["--pa-shadow", dark ? "0 12px 32px rgba(0, 0, 0, 0.5)" : "0 12px 32px rgba(0, 0, 0, 0.16)"],
    ["--pa-font", style.fontFamily || "system-ui, sans-serif"],
    ["--pa-dir", style.direction === "rtl" ? "rtl" : "ltr"],
  ];
}
