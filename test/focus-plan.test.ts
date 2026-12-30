import { test } from "node:test";
import assert from "node:assert/strict";
import { createFocusReporter, REQUEST_LIMIT_MS, retryDelay } from "../client/focus-plan.ts";
import { settle } from "./support/dom.ts";

const SECOND = 1_000;
const denied = () => Object.assign(new Error("wording may change"), { code: "access_denied" });

/** A reporter on a virtual clock whose requests are answered by hand. */
function setup() {
  let time = 1_000_000;
  const calls: Array<{ agentId: string | null; at: number; ok(): void; fail(error: unknown): void }> = [];
  const reporter = createFocusReporter(
    (agentId) => new Promise((resolve, reject) => {
      calls.push({ agentId, at: time, ok: () => resolve({ ok: true }), fail: reject });
    }),
    () => time,
  );
  return {
    calls,
    reporter,
    advance: (ms: number) => { time += ms; },
    async answer(index: number, error?: unknown) {
      if (error === undefined) calls[index]!.ok();
      else calls[index]!.fail(error);
      await settle();
    },
  };
}

test("sends once per agent, renews after four minutes and clears once", async () => {
  const { calls, reporter, advance, answer } = setup();
  reporter.report(null);
  assert.equal(calls.length, 0, "nothing to clear yet");
  reporter.report("a");
  await answer(0);
  for (let second = 1; second < 240; second += 1) {
    advance(SECOND);
    reporter.report("a");
  }
  assert.equal(calls.length, 1, "unchanged for 239 seconds");
  advance(SECOND);
  reporter.report("a");
  assert.equal(calls.length, 2, "renewed at 240 seconds");
  await answer(1);
  reporter.report("b");
  assert.equal(calls[2]!.agentId, "b", "a switch is sent at once");
  await answer(2);
  reporter.report(null);
  await answer(3);
  reporter.report(null);
  assert.deepEqual(calls.map((call) => call.agentId), ["a", "a", "b", null]);
});

test("a refusal blocks every agent for 60 seconds, each time it is refused", async () => {
  const { calls, reporter, advance, answer } = setup();
  reporter.report("a");
  await answer(0, denied());
  for (let round = 1; round <= 3; round += 1) {
    for (let second = 0; second < 60; second += 1) {
      for (const agentId of ["a", "b", null, "a"]) reporter.report(agentId);
      assert.equal(calls.length, round, `round ${round}, second ${second}`);
      advance(SECOND);
    }
    reporter.report("a");
    reporter.report("b");
    assert.equal(calls.length, round + 1, "one retry");
    await answer(round, denied());
  }
});

test("after a refusal is lifted, renewal and switching work as before", async () => {
  const { calls, reporter, advance, answer } = setup();
  reporter.report("a");
  await answer(0, denied());
  advance(60 * SECOND);
  reporter.report("a");
  await answer(1);
  advance(239 * SECOND);
  reporter.report("a");
  assert.equal(calls.length, 2);
  advance(SECOND);
  reporter.report("a");
  assert.equal(calls.length, 3);
});

test("only the code marks a refusal", async () => {
  const { calls, reporter, advance, answer } = setup();
  reporter.report("a");
  await answer(0, { code: "access_denied" });
  advance(59_999);
  reporter.report("a");
  assert.equal(calls.length, 1, "a plain object counts");
  advance(1);
  reporter.report("a");
  await answer(1, new Error("access_denied"));
  advance(2 * SECOND);
  reporter.report("a");
  assert.equal(calls.length, 3, "a message does not");
  for (const odd of [null, undefined, "access_denied"]) {
    const other = setup();
    other.reporter.report("a");
    other.calls[0]!.fail(odd);
    await settle();
    other.advance(2 * SECOND);
    other.reporter.report("a");
    assert.equal(other.calls.length, 2, String(odd));
  }
});

test("other failures back off 2, 4, 8, 16, 30, 30 seconds and a success resets it", async () => {
  assert.deepEqual([1, 2, 3, 4, 5, 6, 50].map(retryDelay), [2, 4, 8, 16, 30, 30, 30].map((s) => s * SECOND));
  const { calls, reporter, advance, answer } = setup();
  reporter.report("a");
  let count = 1;
  for (const wait of [2, 4, 8, 16, 30, 30]) {
    await answer(count - 1, new Error("offline"));
    advance(wait * SECOND - 1);
    reporter.report("a");
    reporter.report("b");
    assert.equal(calls.length, count, `still waiting before ${wait}s`);
    advance(1);
    reporter.report("a");
    count += 1;
    assert.equal(calls.length, count, `retried at ${wait}s`);
  }
  await answer(count - 1);
  reporter.report("b");
  await answer(count, new Error("offline"));
  advance(2 * SECOND);
  reporter.report("b");
  assert.equal(calls.length, count + 2, "back to 2 seconds");
});

test("a failed report may have arrived, so leaving the chat still clears it", async () => {
  const { calls, reporter, advance, answer } = setup();
  reporter.report("a");
  await answer(0, new Error("timed out"));
  advance(2 * SECOND);
  reporter.report(null);
  await answer(1);
  reporter.report(null);
  assert.deepEqual(calls.map((call) => call.agentId), ["a", null]);
});

test("one request at a time; the latest agent goes out after the answer", async () => {
  const { calls, reporter, advance, answer } = setup();
  reporter.report("a");
  for (let second = 0; second < 30; second += 1) {
    advance(SECOND);
    reporter.report("a");
    reporter.report("b");
  }
  assert.equal(calls.length, 1);
  await answer(0);
  reporter.report("b");
  assert.deepEqual(calls.map((call) => call.agentId), ["a", "b"]);
});

test("a late answer to an abandoned request changes nothing", async () => {
  const { calls, reporter, advance, answer } = setup();
  reporter.report("a");
  advance(REQUEST_LIMIT_MS);
  reporter.report("b");
  assert.equal(calls.length, 1, "counts as a failure first");
  advance(2 * SECOND);
  reporter.report("b");
  await answer(1);
  await answer(0, denied());
  reporter.report("b");
  assert.equal(calls.length, 2, "b still counts as reported");
  reporter.report("c");
  assert.equal(calls.length, 3, "and no cooldown started");
});

test("nothing is sent after dispose, whatever the open request answers", async () => {
  for (const error of [undefined, denied(), new Error("offline")]) {
    const { calls, reporter, advance, answer } = setup();
    reporter.report("a");
    reporter.dispose();
    await answer(0, error);
    for (let second = 0; second < 300; second += 1) {
      advance(SECOND);
      reporter.report("a");
      reporter.report("b");
    }
    assert.equal(calls.length, 1);
  }
});

test("a send that throws at once is a failure like any other", async () => {
  let time = 0;
  let calls = 0;
  const reporter = createFocusReporter(() => { calls += 1; throw denied(); }, () => time);
  reporter.report("a");
  await settle();
  time = 59_999;
  reporter.report("a");
  assert.equal(calls, 1);
  time = 60_000;
  reporter.report("a");
  assert.equal(calls, 2);
});
