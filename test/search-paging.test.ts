import { mock, test } from "node:test";
import assert from "node:assert/strict";
import "./support/modules.ts";

const { reportFocus, search } = await import("../server/search.ts");
type Context = Parameters<typeof search>[1];

const reply = (text: string) => ({ item: { type: "assistant_message", text } });
const tool = { item: { type: "tool_call", text: "tool output" } };
/** Entries of one page, oldest first, as the host sends them. */
type Page = Array<{ item: { type: string; text: string } }> | Error;

/**
 * A caller's API over chats given as pages, newest page first. `log` lists every
 * page asked for: "a#1" is chat a's newest page, "a:60" a `refetch` of 60 entries.
 */
function caller(chats: Record<string, Page[]>, options: { old?: boolean; list?: string[] | Error; identity?: object } = {}) {
  const log: string[] = [];
  const closed: string[] = [];
  const requests: unknown[] = [];
  const paseo = {
    agents: {
      async list() {
        const ids = options.list ?? Object.keys(chats);
        if (ids instanceof Error) throw ids;
        return { entries: ids.map((id) => ({ agent: { id, title: `Chat ${id}` } })) };
      },
      ref: (id: string) => ({
        timeline: {
          async refetch(request: { limit: number }) {
            log.push(`${id}:${request.limit}`);
            requests.push(request);
            const page = chats[id]?.[0] ?? new Error("access_denied");
            if (page instanceof Error) throw page;
            return { entries: page.slice(-request.limit) };
          },
          ...(options.old ? {} : {
            pages(request: unknown) {
              requests.push(request);
              let next = 0;
              return {
                [Symbol.asyncIterator]() { return this; },
                async next() {
                  next += 1;
                  log.push(`${id}#${next}`);
                  const page = chats[id] ? chats[id]![next - 1] : new Error("access_denied");
                  if (page instanceof Error) throw page;
                  return page ? { done: false, value: { entries: page } } : { done: true, value: undefined };
                },
                async return() { closed.push(id); return { done: true, value: undefined }; },
              };
            },
          }),
        },
      }),
    },
  };
  const context = { paseo, ...options.identity } as unknown as Context;
  return { context, log, closed, requests };
}
const titles = async (query: string, context: Context) => (await search({ query }, context)).items.map((item) => item.title);
const many = (prefix: string, count: number) => Array.from({ length: count }, (_, index) => reply(`${prefix} ${index}`));

test("replies behind a page of tool calls are found, newest first", async () => {
  const pages: Page[] = [[tool, tool], [reply("oldest word"), reply("older word\n\nnewer word")], [reply("ancient word")]];
  const blank = caller({ a: pages, b: [[reply("other")]] });
  assert.deepEqual(await titles("", blank.context), ["newer word", "older word", "oldest word"]);
  assert.deepEqual(blank.log, ["a#1", "a#2"], "an empty query stops at the first page with paragraphs");
  const keyword = caller({ a: pages });
  assert.deepEqual(await titles("WORD", keyword.context), ["newer word", "older word", "oldest word", "ancient word"]);
  assert.deepEqual(keyword.requests, [{ direction: "tail", limit: 200, projection: "projected" }]);
});

test("a chat is read three pages deep, never four", async () => {
  const deep = [1, 2, 3, 4, 5].map((page) => [reply(`word ${page}`)]);
  const { context, log, closed } = caller({ a: deep, b: [[reply("word b")]] });
  assert.deepEqual(await titles("word", context), ["word 1", "word 2", "word 3", "word b"]);
  assert.deepEqual(log, ["a#1", "a#2", "a#3", "b#1", "b#2"]);
  assert.ok(closed.includes("a"), "the walk is closed");
  const tools = caller({ a: [[tool], [tool], [tool], [reply("too deep")]], b: [[reply("next chat")]] });
  assert.deepEqual(await titles("", tools.context), ["next chat"]);
  assert.deepEqual(tools.log, ["a#1", "a#2", "a#3", "b#1"]);
});

test("twenty distinct matches end the search at once", async () => {
  const full = caller({ a: [many("word", 25), many("word more", 5)], b: [[reply("word b")]] });
  assert.equal((await titles("word", full.context)).length, 20);
  assert.deepEqual(full.log, ["a#1"]);
  // Repeats and other text do not count toward the twenty.
  const mixed = caller({
    a: [[...many("word", 19), ...many("word", 19), ...many("noise", 30)], [reply("word 3"), reply("word last"), reply("noise")], [reply("word unread")]],
    b: [[reply("word b")]],
  });
  const found = await titles("word", mixed.context);
  assert.equal(found.length, 20);
  assert.equal(found.at(-1), "word last");
  assert.deepEqual(mixed.log, ["a#1", "a#2"]);
});

const refused = () => Object.assign(new Error("no"), { code: "access_denied" });

test("an ordinary failure on a later page keeps what came before it", async () => {
  // The last one only mentions the code; it does not carry it.
  for (const message of ["Timeline changed while paging history", "offline", "access_denied"]) {
    const { context, log } = caller({ a: [[reply("word kept")], new Error(message), [reply("word lost")]], b: [[reply("word b")]] });
    assert.deepEqual(await titles("word", context), ["word kept", "word b"]);
    assert.deepEqual(log, ["a#1", "a#2", "b#1", "b#2"]);
  }
});

test("a refusal on a later page discards everything read from that chat", async () => {
  const secret = (id: string): Page[] => [[reply(`word secret ${id}`)], refused(), [reply("word lost")]];
  assert.deepEqual(await search({ query: "word" }, caller({ a: secret("a") }).context), { items: [] });
  const all = caller({ a: secret("a"), b: secret("b"), c: secret("c"), d: secret("d") }, { identity: who("u1", "s1") });
  report(who("u1", "s1"), "d"); // the focused chat plus three recent ones
  assert.deepEqual(await search({ query: "word" }, all.context), { items: [] });
  assert.deepEqual(all.log, ["d#1", "d#2", "a#1", "a#2", "b#1", "b#2", "c#1", "c#2"]);
  report(who("u1", "s1"), null);

  const { items } = await search({ query: "word" }, caller({ a: secret("a"), b: [[reply("word b")]] }).context);
  assert.deepEqual(items.map((item) => [item.title, item.subtitle]), [["word b", "Chat b"]]);
  assert.ok(!/secret|p-a-|Chat a/.test(JSON.stringify(items)), "no text, title or id of the refused chat");

  // Only the refused chat is dropped, and what it held no longer counts toward the twenty.
  const between = caller({ a: [[reply("word a")]], b: [many("word b", 15), refused()], c: [many("word c", 25)] });
  const found = await titles("word", between.context);
  assert.equal(found.length, 20);
  assert.equal(found[0], "word a");
  assert.ok(found.slice(1).every((title) => title.startsWith("word c")));
});

test("an empty query moves past a chat refused on its second page", async () => {
  const { context, log } = caller({ a: [[tool], refused()], b: [[reply("b")]] });
  assert.deepEqual(await titles("", context), ["b"]);
  assert.deepEqual(log, ["a#1", "a#2", "b#1"]);
});

test("a chat that fails on its first page is skipped, without a refetch", async () => {
  for (const failure of [refused(), new Error("offline")]) {
    const { context, log } = caller({ a: [failure], b: [[reply("word b")]] });
    for (const query of ["word", ""]) assert.deepEqual(await titles(query, context), ["word b"]);
    assert.ok(!log.some((entry) => entry.includes(":")), "an error is not a reason to refetch");
  }
});

test("hosts without pages() are read with refetch as before", async () => {
  const old = caller({ a: [[reply("first word"), reply("second word")]], b: [[reply("word b")]] }, { old: true });
  assert.deepEqual(await titles("word", old.context), ["second word", "first word", "word b"]);
  assert.deepEqual(old.log, ["a:200", "b:200"]);
  assert.deepEqual(old.requests[0], { direction: "tail", limit: 200, projection: "projected" });
  // Nothing typed: 60 entries, and 200 for the first chat when those are all tool calls.
  const page = [reply("far back"), ...Array.from({ length: 100 }, () => tool)];
  const browsing = caller({ a: [page], b: [[reply("b")]] }, { old: true });
  assert.deepEqual(await titles("", browsing.context), ["far back"]);
  assert.deepEqual(browsing.log, ["a:60", "a:200"]);
  const failing = caller({ a: [new Error("offline")], b: [[reply("b")]] }, { old: true });
  assert.deepEqual(await titles("", failing.context), ["b"]);
});

// ---------------------------------------------------------------------------
// Whose focus ranks whose results.

const chats = { recent: [[reply("word recent")]], x: [[reply("word x")]], y: [[reply("word y")]], z: [[reply("word z")]] };
const who = (id?: unknown, sessionId?: unknown) => ({ account: { id }, origin: { sessionId } });
/** The chat an empty search shows for this caller: the focused one, else "recent". */
async function shown(identity: object): Promise<string> {
  const { items } = await search({ query: "" }, caller(chats, { identity }).context);
  return items[0]!.subtitle!.slice("Chat ".length);
}
const report = (identity: object, agentId: string | null) =>
  assert.deepEqual(reportFocus({ agentId }, caller(chats, { identity }).context), { ok: true });

test("focus stays with the account and session that reported it", async () => {
  const [a, b, a2] = [who("u1", "s1"), who("u2", "s2"), who("u1", "s2")];
  report(a, "x");
  assert.deepEqual([await shown(a), await shown(b), await shown(a2)], ["x", "recent", "recent"]);
  report(b, "y");
  report(a2, "z");
  assert.deepEqual([await shown(a), await shown(b), await shown(a2)], ["x", "y", "z"]);
  // Ids that would collide if they were simply joined.
  report(who('u","s', "t"), "x");
  assert.equal(await shown(who("u", 's","t')), "recent");
  report(a, null);
  assert.deepEqual([await shown(a), await shown(b), await shown(a2)], ["recent", "y", "z"]);
  for (const bad of ["", "   ", "x".repeat(257)]) {
    report(b, "y");
    report(b, bad);
    assert.deepEqual([await shown(b), await shown(a2)], ["recent", "z"], JSON.stringify(bad.slice(0, 5)));
  }
  report(a2, null);
});

test("a caller the host names only in part gets no hint and shares none", async () => {
  const partial: object[] = [
    { account: { id: "u1" } }, { origin: { sessionId: "s1" } }, { account: { id: "u1" }, origin: {} },
    who("", "s1"), who("u1", ""), who("u1", "  "), who(1, "s1"), { account: undefined, origin: undefined }, { account: null, origin: null },
  ];
  report({}, "z");
  for (const identity of partial) {
    report(identity, "x");
    for (const reader of partial) assert.equal(await shown(reader), "recent", JSON.stringify([identity, reader]));
    assert.equal(await shown({}), "z", "the 0.22 caller is untouched");
  }
  report({}, null);
});

test("Paseo 0.22 callers, who have no account, keep one focus of their own", async () => {
  report({}, "x");
  assert.equal(await shown({}), "x");
  for (const identity of [who("legacy caller", "legacy caller"), who("u1", "s1")]) {
    assert.equal(await shown(identity), "recent");
    report(identity, "y");
    assert.equal(await shown({}), "x");
    report(identity, null);
  }
  report({}, null);
  assert.equal(await shown({}), "recent");
});

test("a focused chat the caller cannot read leaves no trace", async () => {
  const identity = who("u1", "s1");
  report(identity, "secret-agent");
  // Listed chats are readable; the reported one is refused.
  const refused = caller({ ok: [[reply("word ok")]] }, { identity });
  for (const query of ["", "word"]) {
    const { items } = await search({ query }, refused.context);
    assert.deepEqual(items.map((item) => item.title), ["word ok"]);
    assert.ok(!JSON.stringify(items).includes("secret"));
  }
  assert.equal(refused.log[0], "secret-agent#1", "it was tried as this caller");
  // Listing fails and the timeline is refused, on new and old hosts.
  for (const old of [false, true]) {
    const nothing = caller({}, { identity, old, list: new Error("access_denied") });
    for (const query of ["", "word"]) assert.deepEqual(await search({ query }, nothing.context), { items: [] });
  }
  // Allowed when reported, no longer when searched.
  report(identity, "x");
  assert.equal(await shown(identity), "x");
  const { x: _, ...rest } = chats;
  const { items } = await search({ query: "word" }, caller(rest, { identity }).context);
  assert.deepEqual(items.map((item) => item.title), ["word recent", "word y", "word z"]);
  report(identity, null);
});

test("focus expires after five minutes", async () => {
  mock.timers.enable({ apis: ["Date"], now: 1_000_000 });
  try {
    report(who("u1", "s1"), "x");
    mock.timers.tick(5 * 60_000 - 1);
    assert.equal(await shown(who("u1", "s1")), "x");
    mock.timers.tick(1);
    assert.equal(await shown(who("u1", "s1")), "recent");
  } finally {
    mock.timers.reset();
  }
});

test("at most 256 callers are remembered; the least recently active goes first", async () => {
  const user = (index: number) => who(`user${index}`, "s");
  for (let index = 0; index < 256; index += 1) report(user(index), "x");
  report({ account: { id: "u1" }, origin: {} }, "x"); // not stored, so it pushes nobody out
  assert.equal(await shown(user(0)), "x");
  report(user(0), "y"); // active again, so no longer the oldest
  report(user(256), "x");
  assert.deepEqual([await shown(user(0)), await shown(user(1)), await shown(user(2)), await shown(user(256))],
    ["y", "recent", "x", "x"]);
  for (let index = 0; index <= 256; index += 1) report(user(index), null);
});
