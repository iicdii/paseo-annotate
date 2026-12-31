import { plainText } from "../shared/format.ts";

/**
 * Pure helpers for the hover preview of quote chips and sent quote cards, so
 * they run under `node --test`.
 */

/** What the preview card shows. */
export interface PreviewData {
  /** "Annotation 3" as on the chip. */
  label: string;
  quote: string;
  code: boolean;
  comment: string;
}

export interface PreviewSource {
  quote: string;
  code: { language: string | null } | null;
  comment: string;
  /**
   * The selection's plain text (`selection.toString().trim()`), exactly as the
   * comment card shows it, with line breaks between blocks. Missing in older caches.
   */
  preview?: string;
}

/**
 * Prose shows as plain text, the same words as the comment card and the chip
 * title; code keeps its monospace source. The agent still gets the Markdown.
 */
export function previewFromAnnotation(annotation: PreviewSource, label: string): PreviewData {
  const code = annotation.code !== null;
  return {
    label,
    quote: code ? displayQuote(annotation.quote, true) : proseQuote(annotation),
    code,
    comment: annotation.comment.trim(),
  };
}

/**
 * A picker chip has no annotation, only the text sent to the agent
 * (`formatForAgent` with no number and no comment). This reads the quote back.
 */
export function previewFromAgentText(text: string, label: string): PreviewData | null {
  const lines = text.replace(/\r\n?/g, "\n").split("\n");
  if (!/^\[Annotation(?: \d+)?\]$/.test(lines[0] ?? "")) return null;
  const body = lines.slice(1);
  const fence = /^(`{3,})[^`]*$/.exec(body[0] ?? "");
  if (fence) {
    const end = body.lastIndexOf(fence[1]!);
    if (end > 0) {
      return { label, quote: body.slice(1, end).join("\n"), code: true, comment: "" };
    }
  }
  const quoted: string[] = [];
  for (const line of body) {
    if (line === ">") quoted.push("");
    else if (line.startsWith("> ")) quoted.push(line.slice(2));
    else break;
  }
  if (quoted.length === 0) return null;
  const quote = quoted.join("\n").trim();
  const span = /^(`+) ?([\s\S]*?) ?\1$/.exec(quote);
  return span && quoted.length === 1
    ? { label, quote: span[2]!, code: true, comment: "" }
    : { label, quote: plainText(quote).trim(), code: false, comment: "" };
}

/**
 * The comment card's preview when there is one. Older entries fall back to the
 * Markdown quote stripped to plain text, which keeps its block line breaks;
 * `rangeText` would run blocks together ("TitleFirst item").
 */
function proseQuote(annotation: PreviewSource): string {
  const rendered = annotation.preview ? displayQuote(annotation.preview, false) : "";
  return rendered || plainText(annotation.quote).trim();
}

/** The quote as shown: a fenced code quote loses its fence lines. */
export function displayQuote(quote: string, code: boolean): string {
  const text = quote.replace(/\r\n?/g, "\n");
  if (code) {
    const fence = /^\s*(`{3,}|~{3,})[^\n]*\n([\s\S]*?)\n\s*\1\s*$/.exec(text);
    if (fence) return fence[2]!;
    return text.replace(/^\n+|\s+$/g, "");
  }
  return text.trim();
}

/**
 * Splits a chip or card subtitle ("Annotation 3", "인용 ¶") into the source
 * title and identifier. Any of `titles` is accepted, so cards sent before the
 * app language changed still match. Null for another source's attachment.
 */
export function parseSubtitle(subtitle: string, titles: readonly string[]): { title: string; identifier: string } | null {
  const text = subtitle.replace(/\s+/g, " ").trim();
  let best: { title: string; identifier: string } | null = null;
  for (const raw of titles) {
    const title = raw.trim();
    if (!title || !text.startsWith(`${title} `)) continue;
    const identifier = text.slice(title.length + 1);
    if (!identifier || /\s/.test(identifier)) continue;
    if (!best || title.length > best.title.length) best = { title, identifier };
  }
  return best;
}

/** The annotation number in an identifier, or null for a picker chip ("¶"). */
export function identifierNumber(identifier: string): number | null {
  if (!/^\d+$/.test(identifier)) return null;
  const value = Number(identifier);
  return Number.isSafeInteger(value) && value > 0 ? value : null;
}

/** The action verb may precede or follow the localized source and identifier. */
export function parseOpenLabel(label: string, titles: readonly string[]) {
  // In Paseo's Japanese locale the verb directly follows the identifier.
  const normalized = label.replace(/\s+/g, " ").trim();
  const text = normalized.replace(/(?:\u3092\u958b\u304f| 열기)$/, "");
  const match = /(?:^|\s)(¶|\d+)$/.exec(text);
  if (!match) return null;
  const prefix = text.slice(0, match.index);
  // A trailing verb already accounts for the action. Keep the entire source name.
  const space = prefix.indexOf(" ");
  const title = titles.find(value => value.trim() &&
    (prefix === value || (text === normalized && space > 0 && prefix.slice(space + 1) === value)));
  if (title) return { title, identifier: match[1]! };
  return null;
}

/** Compare complete host-generated names, preserving punctuation in the quote. */
export function matchesDisplayedTitle(original: string, displayed: string, details: readonly string[]): boolean {
  const clean = (value: string) => value.replace(/\s+/g, " ").trim();
  const title = clean(original);
  const name = clean(displayed);
  return !!title && (name === title || details.some((detail) =>
    name === (detail.includes(title) ? detail : title + " · " + detail)));
}

/** Compact sent cards show only the number. Expanded rows include the source. */
export function sentNumber(subtitle: string, titles: readonly string[]): number | null {
  return identifierNumber(parseSubtitle(subtitle, titles)?.identifier ?? subtitle);
}

interface Size { width: number; height: number }
interface Bounds { left: number; right: number; top: number; bottom: number }

/** Keep the full list clear when possible, aligned with the hovered row. */
export function previewPosition(
  anchor: Bounds, list: Bounds | undefined, card: Size, viewport: Size, rtl: boolean,
) {
  const gap = 12;
  const edge = 8;
  const clamp = (value: number, max: number) => Math.max(edge, Math.min(value, max - edge));
  const maxTop = viewport.height - card.height;
  const maxLeft = viewport.width - card.width;
  if (list) {
    const top = clamp(anchor.top, maxTop);
    const right = list.right + gap;
    const left = list.left - gap - card.width;
    if (right <= maxLeft - edge) return { left: right, top };
    if (left >= edge) return { left, top };
  }
  const left = clamp(rtl ? anchor.right - card.width : anchor.left, maxLeft);
  const above = anchor.top - card.height - gap;
  const below = anchor.bottom + gap;
  return { left, top: clamp(above >= edge || below > maxTop - edge ? above : below, maxTop) };
}
