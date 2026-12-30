import { mock, test } from "node:test";
import assert from "node:assert/strict";
import "./support/modules.ts";
import { FakeElement, installDom, pane, settle } from "./support/dom.ts";
import { reportFocusRpc } from "../shared/contracts.ts";

const { default: contribute } = await import("../index.client.tsx");
const { installAnnotations } = await import("../client/runtime.ts");
const SHARED = "__paseoAnnotateShared_v1";

/** A host that records what is registered and what is still registered. */
function fakeClient(rpc: (contract: { name: string }, input: any) => Promise<unknown> = async () => ({ ok: true })) {
  const registered: string[] = [];
  const active: string[] = [];
  const calls: Array<{ name: string; agentId: string | null }> = [];
  const add = (label: string) => {
    registered.push(label);
    active.push(label);
    let removed = false;
    return () => {
      assert.equal(removed, false, `${label} removed twice`);
      removed = true;
      active.splice(active.indexOf(label), 1);
    };
  };
  const client = {
    i18n: { t: (_: unknown, key: string) => key },
    composers: ({ agentId }: { agentId: string }) =>
      [{ agentId, attachments: [], addAttachment() {}, removeAttachment() {} }],
    addAttachmentSource: (source: { id: string }) => add(`source ${source.id}`),
    addComposerPillItem: (item: { id: string }) => add(`pill ${item.id}`),
    addAction: (action: { id: string }) => add(`action ${action.id}`),
    addKeybinding: (binding: { action: string; combo: string }) => add(`key ${binding.action} ${binding.combo}`),
    rpc: (contract: { name: string }, input: { agentId: string | null }) => {
      calls.push({ name: contract.name, agentId: input.agentId });
      return rpc(contract, input);
    },
  };
  return { client: client as never, registered, active, calls };
}

test("without a DOM only the source and the pill are registered", async () => {
  assert.equal(typeof (globalThis as any).document, "undefined");
  const host = fakeClient();
  const cleanup = contribute(host.client) as () => void;
  await settle();
  assert.deepEqual(host.registered, ["source annotations", "pill annotations"]);
  assert.deepEqual(host.calls, []);
  cleanup();
  assert.deepEqual(host.active, []);
  assert.equal(SHARED in globalThis, false);
});

test("a window without a document body, as in a native desktop shell, counts as no DOM", async () => {
  const dom = installDom();
  (dom.document as any).body = null;
  try {
    const host = fakeClient();
    const cleanup = contribute(host.client) as () => void;
    await settle();
    assert.deepEqual(host.registered, ["source annotations", "pill annotations"]);
    assert.equal(dom.document.listenerCount() + dom.window.listenerCount(), 0);
    assert.deepEqual(host.calls, []);
    cleanup();
    assert.deepEqual(host.active, []);
  } finally {
    dom.uninstall();
  }
});

test("on the web both shortcuts are registered once and everything is released", async () => {
  const dom = installDom();
  dom.body.appendChild(pane("a"));
  const layers = dom.body.children.length;
  try {
    for (let load = 0; load < 2; load += 1) {
      const host = fakeClient();
      const cleanup = contribute(host.client) as () => void;
      await settle();
      assert.deepEqual(host.registered, [
        "source annotations", "pill annotations",
        "action quote.comment", "key quote.comment Mod+Shift+L",
        "action quote.quick", "key quote.quick Mod+Alt+L",
      ]);
      assert.deepEqual(host.calls, [{ name: reportFocusRpc.name, agentId: "a" }]);
      assert.ok(dom.document.listenerCount() > 0);
      cleanup();
      assert.deepEqual(host.active, []);
      assert.equal(dom.document.listenerCount() + dom.window.listenerCount(), 0, "listeners");
      assert.equal(dom.body.children.length, layers, "overlays");
      assert.equal(dom.document.head.children.length, 0, "styles");
      assert.equal(SHARED in globalThis, false);
    }
  } finally {
    dom.uninstall();
  }
});

test("a pill that syncs after unload reports nothing", async () => {
  const dom = installDom();
  dom.body.appendChild(pane("a"));
  try {
    const host = fakeClient();
    const runtime = installAnnotations(host.client);
    await settle();
    runtime.dispose();
    dom.body.replaceChildren(pane("b"));
    runtime.sync("b");
    await settle();
    assert.deepEqual(host.calls.map((call) => call.agentId), ["a"]);
  } finally {
    dom.uninstall();
  }
});

test("while the daemon refuses focus reports, sync, clicks, Enter and tab switches stay quiet for 60 seconds", async () => {
  mock.timers.enable({ apis: ["setTimeout", "setInterval", "Date"], now: 1_000_000 });
  const dom = installDom();
  const show = (agentId: string) => dom.body.children[0]!.replaceChildren(...pane(agentId).children);
  dom.body.appendChild(new FakeElement("div", {}, []));
  let refuse = true;
  const host = fakeClient(async () => {
    if (refuse) throw { code: "access_denied" };
    return { ok: true };
  });
  let cleanup = () => {};
  /** One second of use: a tab switch, a click and Enter, then the timers. */
  const second = async (agentId: string) => {
    show(agentId);
    dom.document.dispatchEvent({ type: "pointerup", target: dom.body });
    dom.document.dispatchEvent({ type: "keydown", key: "Enter", target: dom.body });
    for (let part = 0; part < 4; part += 1) {
      mock.timers.tick(250);
      await settle();
    }
  };
  try {
    show("a");
    cleanup = contribute(host.client) as () => void;
    await settle();
    assert.equal(host.calls.length, 1);
    for (let round = 1; round <= 2; round += 1) {
      for (let elapsed = 1; elapsed < 60; elapsed += 1) {
        await second(elapsed % 2 ? "b" : "a");
        assert.equal(host.calls.length, round, `round ${round}, ${elapsed}s`);
      }
      if (round === 2) refuse = false;
      await second("a");
      assert.equal(host.calls.length, round + 1, "one retry at 60 seconds");
    }
    // Allowed again: quiet for four minutes, then renewed.
    for (let elapsed = 1; elapsed < 240; elapsed += 1) await second("a");
    assert.equal(host.calls.length, 3);
    await second("a");
    assert.equal(host.calls.length, 4);
    await second("b");
    assert.equal(host.calls.at(-1)!.agentId, "b");
    const total = host.calls.length;
    cleanup();
    cleanup = () => {};
    for (let elapsed = 0; elapsed < 300; elapsed += 1) await second(elapsed % 2 ? "b" : "a");
    assert.equal(host.calls.length, total, "nothing after unload");
  } finally {
    cleanup();
    dom.uninstall();
    mock.timers.reset();
  }
});
