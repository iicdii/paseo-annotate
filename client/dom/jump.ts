import { identifierNumber } from "../preview-plan";
import {
  atEdge, chipSource, estimateTop, hintAfterMiss, isOwnChip, nextDirection, NO_HINT,
  type JumpHint, type OwnAttachment,
} from "../jump-plan";
import type { Annotation } from "../store";
import type { HighlightLayer } from "./highlights";
import {
  attachmentLabelOf, chatScrollFor, closeAttachmentList, composerAgentFor, elementOf, findReplies, indexedRows,
  isPluginChipRemove, isVisible, pluginChipBodyOf, pluginChipOf, pluginChipOpenLabel,
  rowIndexOf, scrollForAgent, type ListTracker,
} from "./host";

/*
 * Clicking a chip, or a quote card of a sent message, scrolls the chat to the
 * quoted passage and flashes it.
 *
 * The chip's own press opens its URL. Paseo 0.20.0 and later ask before
 * opening a custom scheme, so the URL is `about:blank`, which they block, and
 * this listener also stops the click of this plugin's chips before it reaches
 * the app (ADR-016). A chip counts as ours only when its composer holds an
 * attachment of this plugin with the same label; another plugin's chip still
 * opens. The X beside a chip is left alone. The chat list is
 * virtualized: when the reply is not mounted, the list is scrolled in steps
 * until it renders. The search goes one way to the end, then once the other
 * way, without the saved row position, which was wrong by then. Any input from
 * the user stops it.
 */

declare const document: any;
declare const window: any;

export interface JumpOptions {
  lists?: ListTracker;
  /** The source title in every app language, for chips attached before a language switch. */
  sourceTitles: readonly string[];
  /** This plugin's attachments in the agent's composer, or null when unknown. */
  ownAttachments(agentId: string): readonly OwnAttachment[] | null;
  find(agentId: string, number: number): Annotation | undefined;
  /** The annotation behind a sent message's quote card under `node`, with the card. */
  findSent?(node: any): { annotation: Annotation; card: any } | null;
  highlights: HighlightLayer;
}

const TAP_DISTANCE = 6;
const MAX_STEPS = 80;
const STEP_SHARE = 0.85;
const MIN_STEP_SHARE = 0.3;
const MAX_PUSH_BACKS = 4;
const RENDER_LIMIT_MS = 600;
const SETTLE_MS = 70;
const SMOOTH_SCROLL_LIMIT_MS = 900;
const USER_INPUT = ["wheel", "pointerdown", "touchstart", "keydown"] as const;

export function installJump(options: JumpOptions) {
  let generation = 0;
  let wake: (() => void) | null = null;

  // At most one jump can be live. Release the pending frame and settle timer
  // even if the tab is hidden and animation frames have stopped.
  const frame = (delay = 0) => new Promise<void>((resolve) => {
    let timer = 0;
    const finish = () => {
      wake = null;
      resolve();
    };
    const id = window.requestAnimationFrame(() => {
      if (delay) timer = window.setTimeout(finish, delay);
      else finish();
    });
    wake = () => {
      window.cancelAnimationFrame(id);
      window.clearTimeout(timer);
      finish();
    };
  });

  const stop = () => {
    generation += 1;
    wake?.();
    for (const type of USER_INPUT) window.removeEventListener(type, cancel, true);
  };

  const cancel = (event: any) => {
    // Our own nudge below is not the user taking over.
    if (event.isTrusted) stop();
  };

  const onClick = (event: any) => {
    const target = elementOf(event.target);
    const chip = pluginChipOf(target);
    if (!chip) {
      onSentClick(target, event);
      return;
    }
    if (isPluginChipRemove(target) || !pluginChipBodyOf(chip)?.contains(target)) return;
    const agentId = composerAgentFor(chip, options.lists);
    const text = attachmentLabelOf(chip);
    if (!agentId || !text) return;
    const label = { ...text, openLabel: pluginChipOpenLabel(chip) };
    if (!isOwnChip(label, options.sourceTitles, options.ownAttachments(agentId))) return;
    event.stopPropagation();
    const number = identifierNumber(chipSource(label, options.sourceTitles)?.identifier ?? "");
    if (number === null) return;
    const annotation = options.find(agentId, number);
    if (annotation) jumpFrom(chip, annotation);
  };

  // Native disabled buttons still emit pointer events, but Chromium omits click.
  // Decide the entire gesture here, including drags that end back at the start.
  let press: { id: number; x: number; y: number; card: any; moved: boolean } | null = null;
  let handledCard: any = null;
  let clickTimer = 0;
  const forgetClick = () => {
    window.clearTimeout(clickTimer);
    handledCard = null;
  };
  const hasSelection = () => {
    const selection = window.getSelection?.();
    return Boolean(selection && !selection.isCollapsed && String(selection.toString()).trim());
  };
  const onDown = (event: any) => {
    if (!event.isPrimary || event.button !== 0) return;
    forgetClick();
    const sent = options.findSent?.(event.target);
    press = sent ? {
      id: event.pointerId, x: event.clientX, y: event.clientY, card: sent.card, moved: hasSelection(),
    } : null;
  };
  const onMove = (event: any) => {
    if (press && press.id === event.pointerId &&
        Math.hypot(event.clientX - press.x, event.clientY - press.y) > TAP_DISTANCE) press.moved = true;
  };
  const onCancel = (event: any) => {
    if (press && press.id === event.pointerId) press = null;
  };
  const onUp = (event: any) => {
    if (!press || press.id !== event.pointerId) return;
    onMove(event);
    const down = press;
    press = null;
    if (!event.isPrimary || event.button !== 0) return;
    // A row margin or enabled wrapper may also produce a compatibility click.
    handledCard = down.card;
    clickTimer = window.setTimeout(forgetClick, 500);
    if (down.moved || hasSelection()) return;
    const sent = options.findSent?.(event.target);
    if (sent && sent.card === down.card) jumpFrom(sent.card, sent.annotation);
  };
  const onSentClick = (target: any, event: any) => {
    if (!target || !options.findSent) return;
    if (event.detail !== 0 && handledCard?.contains(target)) {
      forgetClick();
      event.stopPropagation();
      return;
    }
    if (hasSelection()) return;
    const sent = options.findSent(target);
    if (!sent) return;
    event.stopPropagation();
    jumpFrom(sent.card, sent.annotation);
  };

  const jumpFrom = (target: any, annotation: Annotation) => {
    const scroller = chatScrollFor(target) ?? scrollForAgent(annotation.agentId);
    if (!scroller) return;
    const closed = closeAttachmentList(target);
    void run(annotation, scroller, closed);
  };

  const run = async (annotation: Annotation, scroller: any, waitForFocus = false) => {
    stop();
    const mine = generation;
    // This click's own pointerdown already passed; anything after it is the user taking over.
    for (const type of USER_INPUT) window.addEventListener(type, cancel, true);
    try {
      const live = () => mine === generation && scroller.isConnected && isVisible(scroller);
      // Paseo restores focus to the opener after dismissal, cancelling an earlier smooth scroll.
      if (waitForFocus) {
        await frame();
        if (!live()) return;
        await frame();
        if (!live()) return;
      }
      await jump(annotation, scroller, live);
    } finally {
      if (mine === generation) stop();
    }
  };

  const jump = async (annotation: Annotation, scroller: any, live: () => boolean) => {
    // A far row: land near it first instead of paging through the whole chat.
    let hint: JumpHint = {
      target: annotation.rowIndex,
      estimate: estimateTop(annotation.rowIndex, mountedRange(scroller), scroller.scrollHeight, scroller.clientHeight),
      misses: 0,
    };
    const land = async () => {
      if (hint.estimate === null) return;
      unpin(scroller);
      const before = mountedRange(scroller);
      scroller.scrollTop = hint.estimate;
      await rowsRendered(scroller, before, live, frame);
    };
    await land();
    let sweep: -1 | 1 = -1;
    let turned = false;
    let previous: -1 | 1 | null = null;
    let share = STEP_SHARE;
    let pushedBack = 0;
    // Without the hint this is a plain sweep, so it goes back to full steps.
    const dropHint = () => {
      hint = NO_HINT;
      previous = null;
      share = STEP_SHARE;
    };
    for (let step = 0; step < MAX_STEPS && live(); step += 1) {
      const range = findReplies(annotation.messageId, annotation.agentId).length > 0 ? options.highlights.rangeFor(annotation) : null;
      if (range) {
        centre(scroller, range);
        await scrollEnd(scroller, live, frame);
        if (live()) options.highlights.flash(annotation);
        return;
      }
      const mounted = mountedRange(scroller);
      const next = hintAfterMiss(hint, mounted);
      if (next !== hint && next === NO_HINT) dropHint();
      else hint = next;
      const direction = nextDirection(hint.target, mounted, sweep);
      // Overshot: close in with smaller steps rather than bouncing at full size.
      if (previous !== null && direction !== previous) share = Math.max(share / 2, MIN_STEP_SHARE);
      previous = direction;
      if (atEdge(scroller.scrollTop, scroller.scrollHeight, scroller.clientHeight, direction)) {
        if (turned) return; // searched both ways
        turned = true;
        sweep = direction === 1 ? -1 : 1;
        dropHint();
        continue;
      }
      const before = scroller.scrollTop;
      const rows = mountedRange(scroller);
      unpin(scroller);
      scroller.scrollTop = before + direction * scroller.clientHeight * share;
      await rowsRendered(scroller, rows, live, frame);
      if (!live()) return;
      // The app moved it back, e.g. to stay at the bottom while a reply streams. Land again a few times.
      if ((scroller.scrollTop - before) * direction < 1 && !atEdge(scroller.scrollTop, scroller.scrollHeight, scroller.clientHeight, direction)) {
        pushedBack += 1;
        if (pushedBack > MAX_PUSH_BACKS) return;
        await land();
      }
    }
  };

  const listeners = {
    click: onClick, pointerdown: onDown, pointermove: onMove, pointerup: onUp,
    pointercancel: onCancel,
  };
  for (const [type, listener] of Object.entries(listeners)) document.addEventListener(type, listener, true);
  return Object.assign(() => {
    stop();
    press = null;
    forgetClick();
    for (const [type, listener] of Object.entries(listeners)) document.removeEventListener(type, listener, true);
  }, {
    show(annotation: Annotation) {
      const chat = scrollForAgent(annotation.agentId);
      if (chat) void run(annotation, chat);
    },
  });
}

declare const WheelEvent: any;

/**
 * The chat stays pinned to the bottom while a reply streams, and only a user
 * scroll unpins it; setting `scrollTop` alone is pulled back. An upward wheel
 * event tells the list the reader scrolled away.
 */
function unpin(scroller: any): void {
  if (typeof WheelEvent !== "function") return;
  scroller.dispatchEvent(new WheelEvent("wheel", { deltaY: -120, bubbles: true, cancelable: true }));
}

function centre(scroller: any, range: any): void {
  const rect = range.getBoundingClientRect();
  const bounds = scroller.getBoundingClientRect();
  const offset = rect.top + rect.height / 2 - (bounds.top + bounds.height / 2);
  scroller.scrollTo({ top: scroller.scrollTop + offset, behavior: "smooth" });
}

/** Resolves when a smooth scroll has stopped moving, or after a limit. */
async function scrollEnd(scroller: any, live: () => boolean, frame: Frame): Promise<void> {
  const started = Date.now();
  let last = Number.NaN;
  let still = 0;
  while (live() && Date.now() - started < SMOOTH_SCROLL_LIMIT_MS) {
    await frame();
    const top = scroller.scrollTop;
    still = Math.abs(top - last) < 0.5 ? still + 1 : 0;
    last = top;
    if (still >= 3) return;
  }
}

function mountedRange(scroller: any): { min: number; max: number } | null {
  let min = Infinity;
  let max = -Infinity;
  for (const row of indexedRows(scroller)) {
    const index = rowIndexOf(row);
    if (index === null) continue;
    min = Math.min(min, index);
    max = Math.max(max, index);
  }
  return min <= max ? { min, max } : null;
}

/** Resolves once the virtualized list shows different rows than `before`, or after a limit. */
async function rowsRendered(scroller: any, before: MountedRangeLike, live: () => boolean, frame: Frame): Promise<void> {
  const started = Date.now();
  await frame(SETTLE_MS);
  while (live() && Date.now() - started < RENDER_LIMIT_MS) {
    const now = mountedRange(scroller);
    if (!sameRange(now, before)) {
      await frame();
      return;
    }
    await frame();
  }
}

type MountedRangeLike = { min: number; max: number } | null;

function sameRange(a: MountedRangeLike, b: MountedRangeLike): boolean {
  return a === b || (a !== null && b !== null && a.min === b.min && a.max === b.max);
}

type Frame = (delay?: number) => Promise<void>;
