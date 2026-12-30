import { after, before, mock, test } from "node:test";
import assert from "node:assert/strict";
import "./support/modules.ts";
import { FakeElement, installDom, pane, settle } from "./support/dom.ts";

const { installJump } = await import("../client/dom/jump.ts");

const VIEW = 500;
let dom: ReturnType<typeof installDom>;
before(() => {
  mock.timers.enable({ apis: ["setTimeout", "setInterval", "Date"], now: 1_000_000 });
  dom = installDom();
});
after(() => {
  dom.uninstall();
  mock.timers.reset();
});

/** A virtualized chat: only rows near the viewport are mounted, one frame after a scroll. */
class Chat extends FakeElement {
  readonly heights: number[];
  readonly clientHeight = VIEW;
  readonly tops: number[] = [];
  /** Moves to undo, as the app does while the chat is pinned to the bottom: how many, and to where. */
  pushBack: { when(top: number, from: number): boolean; left: number } = { when: () => false, left: 0 };
  private top = 0;

  constructor(rows: number) {
    super("div", { "data-testid": "agent-chat-scroll" });
    this.heights = Array.from({ length: rows }, (_, index) => 60 + ((index * 37) % 90));
    this.top = this.scrollHeight - VIEW;
    this.mount();
  }
  get scrollHeight() { return this.heights.reduce((sum, height) => sum + height, 0); }
  get scrollTop() { return this.top; }
  set scrollTop(value: number) {
    const next = Math.max(0, Math.min(value, this.scrollHeight - VIEW));
    this.tops.push(next);
    if (this.pushBack.left > 0 && this.pushBack.when(next, this.top)) {
      this.pushBack.left -= 1;
      return;
    }
    this.top = next;
    globalThis.setTimeout(() => this.mount(), 16);
  }
  scrollTo({ top }: { top: number }) { this.scrollTop = top; }
  topOf(row: number) { return this.heights.slice(0, row).reduce((sum, height) => sum + height, 0); }
  mount() {
    const rows: FakeElement[] = [];
    let top = 0;
    for (const [index, height] of this.heights.entries()) {
      if (top + height > this.top - 100 && top < this.top + VIEW + 100) {
        rows.push(new FakeElement("div", { "data-message-id": `m${index}`, "data-index": String(index) },
          [new FakeElement("div", { "data-testid": "assistant-message" })]));
      }
      top += height;
    }
    this.replaceChildren(...rows);
  }
}

/** Jumps from the bottom of a chat to `m<actual>`, whose saved position is `rowIndex`. */
async function jump(options: {
  rows: number; actual: number; rowIndex: number | null; start?: number;
  pushBack?: Chat["pushBack"]; during?(chat: Chat, tick: number): void;
}) {
  const chat = new Chat(options.rows);
  if (options.start !== undefined) {
    chat.scrollTop = options.start;
    chat.mount();
    chat.tops.length = 0;
  }
  if (options.pushBack) chat.pushBack = options.pushBack;
  dom.body.replaceChildren(pane("a", chat));
  const flashed: string[] = [];
  const target = `m${options.actual}`;
  const layer = installJump({
    sourceTitles: ["Annotation"],
    ownAttachments: () => null,
    find: () => undefined,
    highlights: {
      rangeFor: (annotation: any) => ({
        getBoundingClientRect: () => ({ top: chat.topOf(options.actual) - chat.scrollTop, height: 20 }),
        annotation,
      }),
      flash: (annotation: any) => flashed.push(annotation.messageId),
    } as never,
  });
  layer.show({ agentId: "a", messageId: target, rowIndex: options.rowIndex } as never);
  const running = () => dom.window.listenerCount("wheel") > 0;
  let ticks = 0;
  for (; running() && ticks < 20_000; ticks += 1) {
    options.during?.(chat, ticks);
    mock.timers.tick(16);
    await settle();
  }
  assert.equal(running(), false, "the jump ended and removed its input listeners");
  layer();
  assert.equal(dom.document.listenerCount("click"), 0);
  return { found: flashed.length === 1 && flashed[0] === target, tops: chat.tops, ticks, chat };
}

test("a good hint lands near the row", async () => {
  const { found, tops } = await jump({ rows: 400, actual: 40, rowIndex: 40 });
  assert.ok(found);
  assert.ok(tops.length < 12, `${tops.length} moves`);
});

test("a hint past the bottom is dropped there and the row is found upward", async () => {
  const { found } = await jump({ rows: 60, actual: 5, rowIndex: 80 });
  assert.ok(found);
});

test("a hint at the top is dropped there and the row is found downward", async () => {
  const { found } = await jump({ rows: 100, actual: 60, rowIndex: 0 });
  assert.ok(found);
});

test("a hint in the middle of the list is dropped once its row turns out to be another", async () => {
  for (const [actual, rowIndex] of [[5, 80], [95, 40], [60, 20]] as const) {
    const { found } = await jump({ rows: 120, actual, rowIndex });
    assert.ok(found, `row ${actual}, hint ${rowIndex}`);
  }
});

test("a push back after the turn does not bring the old estimate back", async () => {
  for (const [rows, actual, rowIndex, direction] of [[60, 5, 80, -1], [100, 60, 0, 1]] as const) {
    // Started away from the edge, so there is an estimate to go back to.
    const edge = direction === -1 ? "bottom" : "top";
    let turned = false;
    const { found, tops, chat } = await jump({
      rows, actual, rowIndex, start: 2_000,
      pushBack: {
        left: 3,
        when(top, from) {
          turned ||= direction === -1 ? top < from : top > from && from <= 1;
          return turned;
        },
      },
    });
    assert.ok(found, edge);
    assert.equal(chat.pushBack.left, 0, "the app did push back");
    const at = direction === -1 ? chat.scrollHeight - VIEW : 0;
    assert.equal(tops.filter((top) => Math.abs(top - at) < 1).length, 1, `the ${edge} is visited once: ${tops}`);
  }
});

test("a missing reply ends after both directions", async () => {
  for (const rowIndex of [null, 0, 30, 500]) {
    const { found, tops, chat } = await jump({ rows: 60, actual: 999, rowIndex });
    assert.equal(found, false);
    assert.ok(tops.some((top) => top === 0) && tops.some((top) => top === chat.scrollHeight - VIEW), `hint ${rowIndex}`);
    assert.ok(tops.length < 80);
  }
});

test("a chat too long to search stops after 80 steps", async () => {
  const { found, tops, chat } = await jump({ rows: 2_000, actual: 5, rowIndex: null });
  assert.equal(found, false);
  assert.equal(tops.length, 80);
  assert.ok(chat.scrollTop > 0);
});

test("real user input stops the jump at once; its own wheel events do not", async () => {
  for (const type of ["wheel", "pointerdown", "touchstart", "keydown"]) {
    let movesAtInput = -1;
    const { found, tops } = await jump({
      rows: 2_000, actual: 5, rowIndex: null,
      during(chat, tick) {
        if (tick < 100) dom.window.dispatchEvent({ type, isTrusted: false });
        if (tick !== 100) return;
        movesAtInput = chat.tops.length;
        dom.window.dispatchEvent({ type, isTrusted: true });
      },
    });
    assert.equal(found, false);
    assert.ok(movesAtInput > 5);
    assert.equal(tops.length, movesAtInput, type);
  }
});
