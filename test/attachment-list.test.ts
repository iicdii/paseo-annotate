import assert from "node:assert/strict";
import { mock, test } from "node:test";
import { composerAgentFor, sentCardOf, trackAttachmentLists } from "../client/dom/host.ts";
import "./support/modules.ts";
import { FakeElement, installDom, pane, settle } from "./support/dom.ts";

const view = (id: string, ...children: FakeElement[]) => new FakeElement("div", { "data-testid": id }, children);

test("a portal belongs only to its opener and expires on close, hide, row reuse or disposal", () => {
  const dom = installDom();
  let flush = () => {};
  Object.assign(dom.window, {
    MutationObserver: class {
      constructor(callback: () => void) { flush = callback; }
      observe() {}
      disconnect() {}
    },
  });
  const summary = view("attachment-summary");
  const row = new FakeElement("div", { "data-message-id": "first" }, [view("user-message", summary)]);
  const button = new FakeElement("button");
  const overlay = new FakeElement("div", { id: "overlay-root" });
  dom.body.replaceChildren(pane("a", row), pane("b", view("composer-attachment-tray", view("attachment-line", button))), overlay);
  const title = Object.assign(new FakeElement("span"), { textContent: "repeat" });
  const detail = Object.assign(new FakeElement("span"), { textContent: "인용 1" });
  const card = new FakeElement("div", {}, [new FakeElement("div", {}, [title, detail])]);
  const list = view("attachment-list", card);
  let closed = 0;
  const tracker = trackAttachmentLists(() => closed++);
  const sent = (target: FakeElement) => sentCardOf(target, value => value === "인용 1", tracker);
  const open = () => {
    dom.document.dispatchEvent({ type: "pointerdown", target: summary });
    overlay.appendChild(list);
    flush();
  };
  try {
    open();
    assert.equal(sent(title)?.messageId, "first");
    assert.equal(sent(card)?.card.card, card);
    assert.equal(sent(list), null);
    assert.equal(composerAgentFor(card, tracker), null);
    row.setAttribute("data-message-id", "second");
    flush();
    assert.equal(sent(card), null);
    list.remove();
    open();
    assert.equal(sent(detail)?.messageId, "second");
    summary.visible = false;
    flush();
    summary.visible = true;
    assert.equal(sent(card), null);
    list.remove();
    open();
    list.remove();
    flush();
    overlay.appendChild(list);
    assert.equal(sent(card), null);
    list.remove();
    dom.document.dispatchEvent({ type: "keydown", key: " ", target: button });
    const chip = view("composer-plugin-resource-attachment-pill");
    const composerList = view("attachment-list", chip);
    overlay.appendChild(composerList);
    flush();
    assert.equal(composerAgentFor(chip, tracker), "b");
    assert.equal(sent(chip), null);
    button.remove();
    flush();
    assert.equal(composerAgentFor(chip, tracker), null);
    assert.equal(closed, 4);
  } finally {
    tracker.dispose();
    dom.uninstall();
  }
  assert.equal(dom.document.listenerCount(), 0);
});

const { installJump } = await import("../client/dom/jump.ts");
const { installPreview } = await import("../client/dom/preview.ts");

test("a held summary tracks a sheet inside root even with an existing overlay root", () => {
  mock.timers.enable({ apis: ["setTimeout"] });
  const dom = installDom();
  dom.window.innerWidth = 550;
  const button = view("attachment-summary");
  const app = new FakeElement("div", { id: "root" }, [pane("a", view("composer-attachment-tray", button))]);
  dom.body.replaceChildren(app, new FakeElement("div", { id: "overlay-root" }));
  let flush = () => {};
  let watched: FakeElement | null = null;
  Object.assign(dom.window, {
    MutationObserver: class {
      constructor(callback: () => void) { flush = callback; }
      observe(node: FakeElement, options: { subtree?: boolean }) { if (options.subtree) watched = node; }
      disconnect() { watched = null; }
    },
  });
  const tracker = trackAttachmentLists(() => {});
  try {
    for (const input of ["pointer", "key"]) {
      const event = input === "pointer" ? { pointerId: 7 } : { key: " " };
      dom.document.dispatchEvent({ type: input + "down", target: button, ...event });
      mock.timers.tick(1900);
      assert.equal(watched, dom.body);
      dom.document.dispatchEvent({ type: input + "up", target: button, ...event });
      mock.timers.tick(1499);
      const sheet = app.appendChild(view("attachment-list"));
      flush();
      assert.equal(tracker.resolve(sheet)?.agentId, "a");
      assert.equal(watched, null);
      sheet.remove();
      flush();
    }
    dom.document.dispatchEvent({ type: "pointerdown", target: button, pointerId: 8 });
    mock.timers.tick(30_000);
    assert.equal(watched, null);
    dom.document.dispatchEvent({ type: "pointerdown", target: button, pointerId: 9 });
    dom.document.dispatchEvent({ type: "pointerup", target: button, pointerId: 9 });
    mock.timers.tick(1500);
    assert.equal(watched, null);
  } finally {
    tracker.dispose();
    dom.uninstall();
    mock.timers.reset();
  }
  assert.equal(dom.document.listenerCount(), 0);
});

test("list X permits a 190ms crossing to the card, while presses and inline X close immediately", () => {
  mock.timers.enable({ apis: ["setTimeout", "Date"], now: 100_000 });
  const dom = installDom();
  const chip = view("composer-plugin-resource-attachment-pill");
  const remove = chip.appendChild(new FakeElement("button"));
  const list = view("attachment-list", chip);
  dom.body.appendChild(list);
  const preview = installPreview({
    resolve: node => node === chip ? { anchor: chip, data: { label: "1", quote: "quote", code: false, comment: "" } } : null,
    isRemoveButton: node => node === remove,
    blocked: () => false,
  });
  let display = "";
  preview.element.style.setProperty = (name: string, value: string) => { if (name === "display") display = value; };
  const hover = (target: FakeElement) => dom.document.dispatchEvent({ type: "pointerover", target });
  try {
    hover(chip);
    mock.timers.tick(380);
    assert.equal(display, "block");
    hover(remove);
    mock.timers.tick(189);
    assert.equal(display, "block");
    hover(preview.element);
    mock.timers.tick(300);
    assert.equal(display, "block");
    hover(remove);
    mock.timers.tick(190);
    assert.equal(display, "none");
    hover(chip);
    assert.equal(display, "block");
    hover(remove);
    dom.document.dispatchEvent({ type: "pointerdown", target: remove });
    assert.equal(display, "none");
    dom.body.appendChild(chip);
    hover(chip);
    assert.equal(display, "block");
    hover(remove);
    assert.equal(display, "none");
  } finally {
    preview.dispose();
    dom.uninstall();
    mock.timers.reset();
  }
});

test("disabled inline and expanded sent buttons jump once, after list focus restoration", async () => {
  mock.timers.enable({ apis: ["setTimeout", "Date"], now: 100_000 });
  const dom = installDom();
  const actions: string[] = [];
  const reply = new FakeElement("div", { "data-message-id": "reply" }, [view("assistant-message")]);
  const chat = Object.assign(view("agent-chat-scroll", reply), {
    scrollTop: 100, scrollTo() { actions.push("scroll"); },
  });
  const button = new FakeElement("button", { disabled: "", "aria-disabled": "true" }, [
    Object.assign(new FakeElement("span"), { textContent: "Title" }),
    Object.assign(new FakeElement("span"), { textContent: "1" }),
  ]);
  const card = new FakeElement("div", {}, [button]);
  const line = view("attachment-line", card);
  const row = new FakeElement("div", { "data-message-id": "sent" }, [view("user-message", line)]);
  chat.appendChild(row);
  dom.body.appendChild(pane("a", chat));
  const list = view("attachment-list");
  const tracker = {
    resolve: (node: FakeElement) => node === list
      ? { kind: "sent" as const, agentId: "a", row, messageId: "sent", trigger: line } : null,
    dispose() {},
  };
  Object.assign(dom.window, {
    KeyboardEvent: class { type = "keydown"; key = "Escape"; },
  });
  list.addEventListener("keydown", event => {
    assert.equal(event.key, "Escape");
    actions.push("close");
    list.remove();
    queueMicrotask(() => actions.push("focus"));
  });
  const dispose = installJump({
    sourceTitles: ["Annotation"], ownAttachments: () => null, find: () => undefined,
    findSent: node => {
      const match = sentCardOf(node, subtitle => subtitle === "1", tracker);
      return match && { card: match.card.card, annotation: { agentId: "a", messageId: "reply", rowIndex: null } as never };
    },
    highlights: {
      rangeFor: () => ({ getBoundingClientRect: () => ({ top: 0, height: 10 }) }),
      flash: () => actions.push("flash"),
    } as never,
  });
  const pointer = (type: string, x = 0, target = button) => dom.document.dispatchEvent({
    type: "pointer" + type, target, isPrimary: true, button: 0, pointerId: 1, clientX: x, clientY: 0,
  });
  const click = (detail: number) => dom.document.dispatchEvent({ type: "click", target: card, detail, stopPropagation() {} });
  const frames = async (n: number) => {
    await settle();
    for (let i = 0; i < n; i++) { mock.timers.tick(16); await settle(); }
  };
  try {
    pointer("down"); pointer("up", 6); click(1);
    await frames(5);
    assert.deepEqual(actions.splice(0), ["scroll", "flash"]);
    pointer("down"); pointer("up", 7); click(1);
    pointer("down"); pointer("move", 10); pointer("up");
    pointer("down"); pointer("cancel"); pointer("up");
    pointer("down"); pointer("up", 0, line);
    Object.assign(dom.window, { getSelection: () => ({ isCollapsed: false, toString: () => "text" }) });
    pointer("down"); pointer("up");
    Object.assign(dom.window, { getSelection: () => null });
    await frames(5);
    assert.deepEqual(actions, []);
    // Streaming auto-scroll or whitespace-only selection must not swallow a sent-card tap.
    pointer("down"); dom.document.dispatchEvent({ type: "scroll" }); pointer("up");
    await frames(5);
    assert.deepEqual(actions.splice(0), ["scroll", "flash"]);
    Object.assign(dom.window, { getSelection: () => ({ isCollapsed: false, toString: () => "   " }) });
    pointer("down"); pointer("up");
    Object.assign(dom.window, { getSelection: () => null });
    await frames(5);
    assert.deepEqual(actions.splice(0), ["scroll", "flash"]);
    click(0);
    await frames(5);
    assert.deepEqual(actions.splice(0), ["scroll", "flash"]);
    list.appendChild(card);
    const openAndTap = () => {
      dom.body.appendChild(list);
      pointer("down"); pointer("up");
    };
    openAndTap();
    await frames(1);
    assert.deepEqual(actions, ["close", "focus"]);
    await frames(5);
    assert.deepEqual(actions.splice(0), ["close", "focus", "scroll", "flash"]);
    openAndTap();
    await frames(1);
    dom.window.dispatchEvent({ type: "wheel", isTrusted: true });
    await frames(6);
    assert.deepEqual(actions.splice(0), ["close", "focus"]);
    openAndTap();
    await frames(1);
    openAndTap();
    await frames(6);
    assert.deepEqual(actions.splice(0), ["close", "focus", "close", "focus", "scroll", "flash"]);
    openAndTap();
    dispose();
    await frames(6);
    assert.deepEqual(actions, ["close", "focus"]);
    assert.equal(dom.document.listenerCount() + dom.window.listenerCount(), 0);
  } finally {
    dispose();
    dom.uninstall();
    mock.timers.reset();
  }
});
